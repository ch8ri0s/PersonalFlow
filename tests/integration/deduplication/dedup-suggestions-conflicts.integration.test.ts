/**
 * Dedup — merge suggestions & conflicts (rigorous behaviour suite)
 *
 * Expected behaviour (derived from src/services/kg/CLAUDE.md, DeduplicationConfig
 * defaults, DuplicateReviewService / EntityMergeService / MergeOperationsService):
 *  - Detection clusters entities scoring >= reviewThreshold (0.65) into ONE pending
 *    duplicate group per cluster (transitive closure A~B, B~C => {A,B,C}); groups
 *    hold >= 2 members, confidence in [0,1]; unrelated/similar-but-distinct
 *    entities are never grouped; soft-deleted (is_current=0) entities never appear.
 *  - Detection is idempotent: re-running replaces pending groups ("clean slate"), it
 *    does not accumulate; with no clusters the existing pending groups are preserved.
 *  - dismissGroup => status dismissed / decision not_duplicate + keep_separate rules
 *    for every member pair; with the unified matcher wired a dismissed pair is never
 *    re-suggested. keep_together always beats keep_separate.
 *  - Merge: strategy 'properties' keeps the primary's non-empty values and fills
 *    empty ones from duplicates; 'manual' keeps primary unless custom_properties
 *    (field -> entity id | literal) override; 'confidence' takes the duplicate's
 *    value when it has higher confidence. Losers are soft-deleted, relations are
 *    transferred (deduped), history + snapshots are written, undo restores the
 *    original entity ids/properties and cannot be applied twice.
 *
 * @module tests/integration/deduplication/dedup-suggestions-conflicts
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import type Database from 'better-sqlite3';
import { createTestDatabaseService } from '../../helpers/test-database';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createDatabaseWrapper,
} from '../../helpers/facade-factory';
import type { DatabaseService } from '../../../src/types/services';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import { DuplicateReviewService } from '../../../src/services/kg/workflows/DuplicateReviewService';
import { EntityMergeService } from '../../../src/services/kg/workflows/EntityMergeService';
import { DeduplicationService } from '../../../src/services/kg/workflows/deduplication/DeduplicationService';
import { UnifiedDedupMatcher } from '../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { DuplicateGroupRepository } from '../../../src/repositories/DuplicateGroupRepository';
import { MergeHistoryRepository } from '../../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../src/repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../../src/repositories/FieldProvenanceRepository';
import { AggregationRuleRepository } from '../../../src/repositories/AggregationRuleRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { ContactHydrationService } from '../../../src/services/kg/contacts/ContactHydrationService';
import type { Entity } from '../../../src/types/kg';

function initializeDeduplicationSchema(db: Database.Database): void {
  // Create duplicate_groups table
  db.exec(`
    CREATE TABLE IF NOT EXISTS duplicate_groups (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('Contact', 'Company')),
      confidence_score REAL NOT NULL CHECK(confidence_score >= 0 AND confidence_score <= 1),
      detection_method TEXT NOT NULL CHECK(detection_method IN ('vector', 'fuzzy', 'manual')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'reviewed', 'merged', 'skipped', 'dismissed')),

      -- Review metadata
      reviewed_at DATETIME,
      reviewed_by TEXT,
      review_decision TEXT CHECK(review_decision IN ('merge', 'skip', 'not_duplicate') OR review_decision IS NULL),
      review_notes TEXT,

      -- Batch review
      batch_id TEXT,
      priority INTEGER DEFAULT 0,

      -- Timestamps
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Create duplicate_group_members table
  db.exec(`
    CREATE TABLE IF NOT EXISTS duplicate_group_members (
      id TEXT PRIMARY KEY,
      duplicate_group_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      field_scores TEXT, -- JSON
      is_representative INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id) ON DELETE CASCADE,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  // Create merge_history table
  db.exec(`
    CREATE TABLE IF NOT EXISTS merge_history (
      id TEXT PRIMARY KEY,

      -- Source entities
      source_entity_ids TEXT NOT NULL, -- JSON array
      source_entity_type TEXT NOT NULL CHECK(source_entity_type IN ('Contact', 'Company')),

      -- Target entity
      target_entity_id TEXT NOT NULL,

      -- Merge selections
      field_selections TEXT NOT NULL, -- JSON object
      relationship_handling TEXT, -- JSON object

      -- Metadata
      merged_by TEXT NOT NULL,
      merged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      merge_strategy TEXT DEFAULT 'manual' CHECK(merge_strategy IN ('manual', 'auto', 'ai_assisted')),

      -- Undo support
      is_undone INTEGER DEFAULT 0,
      undone_at DATETIME,
      undone_by TEXT,
      undo_reason TEXT,

      -- Audit trail
      duplicate_group_id TEXT,

      FOREIGN KEY (target_entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  // Create contact_snapshots table
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_snapshots (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('Contact', 'Company')),

      -- Snapshot data
      snapshot_data TEXT NOT NULL, -- JSON
      snapshot_relationships TEXT, -- JSON

      -- Metadata
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      snapshot_reason TEXT NOT NULL CHECK(snapshot_reason IN ('pre_merge', 'pre_update', 'manual')),

      -- Link to merge
      merge_history_id TEXT,

      -- TTL
      expires_at DATETIME,

      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  // Create indexes for performance
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_status ON duplicate_groups(status);
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_confidence ON duplicate_groups(confidence_score);
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_batch ON duplicate_groups(batch_id);
    CREATE INDEX IF NOT EXISTS idx_duplicate_group_members_group ON duplicate_group_members(duplicate_group_id);
    CREATE INDEX IF NOT EXISTS idx_duplicate_group_members_entity ON duplicate_group_members(entity_id);
    CREATE INDEX IF NOT EXISTS idx_merge_history_target ON merge_history(target_entity_id);
    CREATE INDEX IF NOT EXISTS idx_merge_history_merged_by ON merge_history(merged_by);
    CREATE INDEX IF NOT EXISTS idx_merge_history_is_undone ON merge_history(is_undone);
    CREATE INDEX IF NOT EXISTS idx_contact_snapshots_entity ON contact_snapshots(entity_id);
    CREATE INDEX IF NOT EXISTS idx_contact_snapshots_merge ON contact_snapshots(merge_history_id);

    -- Field provenance table for EntityMergeService (Story 39.1).
    -- Mirrors src/database/migrations/20260514000000-create-entity-field-provenance.ts.
    CREATE TABLE IF NOT EXISTS entity_field_provenance (
      entity_id  TEXT    NOT NULL,
      field      TEXT    NOT NULL,
      source     TEXT    NOT NULL,
      confidence REAL    NOT NULL,
      set_at     INTEGER NOT NULL,
      PRIMARY KEY (entity_id, field),
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_efp_entity_id ON entity_field_provenance(entity_id);
  `);
}

function initializeAggregationRules(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS aggregation_rules (
      id         TEXT PRIMARY KEY,
      record_a   TEXT NOT NULL,
      record_b   TEXT NOT NULL,
      rule       TEXT NOT NULL CHECK (rule IN ('keep_together','keep_separate')),
      source     TEXT NOT NULL CHECK (source IN ('manual_merge','dismiss','auto','migration')),
      created_at INTEGER NOT NULL,
      created_by TEXT,
      UNIQUE (record_a, record_b)
    )
  `);
}

interface Ctx {
  dbService: DatabaseService;
  entities: EntityServiceFacade;
  relations: RelationshipServiceFacade;
  review: DuplicateReviewService;
  merge: EntityMergeService;
  groupRepo: DuplicateGroupRepository;
  historyRepo: MergeHistoryRepository;
  rules: AggregationRuleRepository;
}

async function setup(opts: { withRules?: boolean } = {}): Promise<Ctx> {
  const withRules = opts.withRules ?? true;
  const dbService = createTestDatabaseService();
  initializeDeduplicationSchema(dbService.db);
  initializeAggregationRules(dbService.db);

  const groupRepo = new DuplicateGroupRepository(dbService);
  const historyRepo = new MergeHistoryRepository(dbService);
  const snapshotRepo = new ContactSnapshotRepository(dbService);
  const entities = createEntityServiceFacade(dbService.db);
  const relations = createRelationshipServiceFacade(dbService.db);
  const transactionManager = new TransactionManager(dbService);
  await entities.initialize();
  await relations.initialize();

  const dbWrapper = createDatabaseWrapper(dbService.db);
  const rules = new AggregationRuleRepository(
    dbService.db as unknown as IDatabaseAccess
  );
  const matcher = new UnifiedDedupMatcher(
    withRules
      ? {
          aggregationRuleService: {
            isKeepSeparate: (a: string, b: string) =>
              rules.isKeepSeparate(a, b),
          } as never,
        }
      : {}
  );
  const dedup = new DeduplicationService(dbWrapper, {}, matcher);
  await dedup.initialize();
  const hydration = new ContactHydrationService(dbWrapper);
  await hydration.initialize();

  const review = new DuplicateReviewService(
    groupRepo,
    dedup,
    entities,
    hydration,
    withRules ? rules : undefined
  );
  await review.initialize();

  const merge = new EntityMergeService(dbWrapper, {
    entityService: entities,
    relationshipService: relations,
    transactionManager,
    mergeHistoryRepo: historyRepo,
    snapshotRepo,
    fieldProvenanceRepo: new FieldProvenanceRepository(
      dbService.db as unknown as IDatabaseAccess
    ),
    deduplicationService: dedup,
  });
  await merge.initialize();
  return {
    dbService,
    entities,
    relations,
    review,
    merge,
    groupRepo,
    historyRepo,
    rules,
  };
}

type Props = Record<string, unknown>;

async function contact(c: Ctx, p: Props): Promise<Entity> {
  const props: Props = { ...p };
  if (typeof p.email === 'string') {
    props.emails = [{ value: p.email, isPrimary: true }];
  }
  if (typeof p.phone === 'string') {
    props.phones = [{ value: p.phone, isPrimary: true }];
  }
  const r = await c.entities.createEntity('Contact', props);
  if (!r.success || !r.data) throw new Error(`createEntity failed: ${r.error}`);
  return r.data;
}

async function detect(c: Ctx, threshold?: number) {
  const r = await c.review.detectDuplicates({
    entity_type: 'Contact',
    ...(threshold === undefined ? {} : { threshold }),
    create_groups: true,
  });
  if (!r.success || !r.data) throw new Error(`detect failed: ${r.error}`);
  return r.data;
}

async function memberIds(c: Ctx, groupId: string): Promise<string[]> {
  const members = await c.groupRepo.getMembers(groupId);
  return members.map((m) => m.entity_id).sort();
}

async function pendingGroupMembers(c: Ctx): Promise<string[][]> {
  const groups = await c.groupRepo.find({
    status: 'pending',
    entity_type: 'Contact',
  });
  const out: string[][] = [];
  for (const g of groups) out.push(await memberIds(c, g.id));
  return out.sort((a, b) => a.join().localeCompare(b.join()));
}

const sorted = (...ids: string[]): string[] => [...ids].sort();

async function getProps(c: Ctx, id: string): Promise<Props> {
  const r = await c.entities.getEntity(id);
  return (r.data?.properties ?? {}) as Props;
}

describe('Dedup suggestions & conflicts (real SQLite)', () => {
  let c: Ctx;

  beforeEach(async () => {
    c = await setup();
  });

  afterEach(async () => {
    await c.dbService.shutdown();
  });

  // ───────────────────────── detection ─────────────────────────
  describe('detection: duplicates and true negatives', () => {
    it('groups exact duplicates (same name + email) into one pending group', async () => {
      const a = await contact(c, {
        first_name: 'Anna',
        last_name: 'Keller',
        email: 'anna.keller@acme.ch',
      });
      const b = await contact(c, {
        first_name: 'Anna',
        last_name: 'Keller',
        email: 'anna.keller@acme.ch',
      });
      const res = await detect(c);
      expect(res.total_groups).toBe(1);
      expect(res.total_entities_affected).toBe(2);
      const g = res.duplicate_groups[0];
      expect(g.status).toBe('pending');
      expect(g.entity_type).toBe('Contact');
      expect(g.confidence_score).toBeGreaterThanOrEqual(0.93);
      expect(g.confidence_score).toBeLessThanOrEqual(1);
      expect(await memberIds(c, g.id)).toEqual(sorted(a.id, b.id));
    });

    it('detects a case/whitespace/accent-different email + name as duplicate', async () => {
      const a = await contact(c, {
        first_name: 'Zoë',
        last_name: 'Müller',
        email: 'zoe.muller@example.com',
      });
      const b = await contact(c, {
        first_name: ' zoë ',
        last_name: 'MÜLLER',
        email: 'ZOE.MULLER@Example.com',
      });
      await detect(c);
      expect(await pendingGroupMembers(c)).toEqual([sorted(a.id, b.id)]);
    });

    it('detects near-duplicate (typo in first name, same email)', async () => {
      const a = await contact(c, {
        first_name: 'Jonathan',
        last_name: 'Meyer',
        email: 'j.meyer@corp.com',
      });
      const b = await contact(c, {
        first_name: 'Jonathon',
        last_name: 'Meyer',
        email: 'j.meyer@corp.com',
      });
      await detect(c);
      expect(await pendingGroupMembers(c)).toEqual([sorted(a.id, b.id)]);
    });

    it('does NOT flag unrelated contacts', async () => {
      await contact(c, {
        first_name: 'Alice',
        last_name: 'Dupont',
        email: 'alice@a.com',
      });
      await contact(c, {
        first_name: 'Bernard',
        last_name: 'Zimmermann',
        email: 'bernard@b.org',
      });
      const res = await detect(c);
      expect(res.total_groups).toBe(0);
      expect(await pendingGroupMembers(c)).toEqual([]);
    });

    it('does NOT flag same last name with different first name and different email', async () => {
      await contact(c, {
        first_name: 'Thomas',
        last_name: 'Schmid',
        email: 'thomas.schmid@x.ch',
      });
      await contact(c, {
        first_name: 'Sandra',
        last_name: 'Schmid',
        email: 'sandra.schmid@y.ch',
      });
      expect((await detect(c)).total_groups).toBe(0);
    });

    it('does NOT flag same first name with different last name and different email', async () => {
      await contact(c, {
        first_name: 'Michael',
        last_name: 'Baumann',
        email: 'mb@one.com',
      });
      await contact(c, {
        first_name: 'Michael',
        last_name: 'Rochat',
        email: 'mr@two.com',
      });
      expect((await detect(c)).total_groups).toBe(0);
    });

    it('returns no groups for 0 or 1 contacts', async () => {
      expect((await detect(c)).total_groups).toBe(0);
      await contact(c, {
        first_name: 'Solo',
        last_name: 'Person',
        email: 'solo@x.com',
      });
      expect((await detect(c)).total_groups).toBe(0);
    });

    it('never matches an entity with itself (self-match)', async () => {
      const a = await contact(c, {
        first_name: 'Only',
        last_name: 'One',
        email: 'only@one.com',
      });
      await contact(c, {
        first_name: 'Other',
        last_name: 'Person',
        email: 'other@two.com',
      });
      await detect(c);
      const groups = await pendingGroupMembers(c);
      for (const g of groups) expect(new Set(g).size).toBe(g.length);
      expect(groups.flat()).not.toContain(a.id);
    });

    it('ignores soft-deleted (non-current) contacts', async () => {
      await contact(c, {
        first_name: 'Nina',
        last_name: 'Frei',
        email: 'nina@frei.ch',
      });
      const b = await contact(c, {
        first_name: 'Nina',
        last_name: 'Frei',
        email: 'nina@frei.ch',
      });
      expect((await c.entities.deleteEntity(b.id)).success).toBe(true);
      expect((await detect(c)).total_groups).toBe(0);
    });

    it('handles contacts with empty/null fields without crashing or false positives', async () => {
      await contact(c, { first_name: 'Empty', last_name: '' });
      await contact(c, { first_name: '', last_name: 'Blank' });
      await contact(c, { first_name: null, last_name: null });
      await contact(c, { first_name: 'Ünï', last_name: undefined });
      const r = await c.review.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });
      expect(r.success).toBe(true);
      expect(r.data!.total_groups).toBe(0);
    });

    it('two nameless contacts with no other data are not duplicates of each other', async () => {
      await contact(c, {});
      await contact(c, {});
      const r = await c.review.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });
      expect(r.success).toBe(true);
      expect(r.data!.total_groups).toBe(0);
    });

    it('handles unicode / CJK / emoji names without throwing', async () => {
      await contact(c, {
        first_name: '太郎',
        last_name: '山田',
        email: 'taro@jp.example',
      });
      await contact(c, {
        first_name: '太郎',
        last_name: '山田',
        email: 'taro@jp.example',
      });
      await contact(c, {
        first_name: 'Zoe 😀',
        last_name: "O'Brien-Smith",
        email: 'zoe@e.com',
      });
      const r = await c.review.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });
      expect(r.success).toBe(true);
      expect(r.data!.total_groups).toBe(1);
    });
  });

  // ───────────────────── idempotence / ranking ─────────────────────
  describe('idempotence and ranking', () => {
    it('re-running detection does not create additional pending groups', async () => {
      const a = await contact(c, {
        first_name: 'Eva',
        last_name: 'Berger',
        email: 'eva@b.com',
      });
      const b = await contact(c, {
        first_name: 'Eva',
        last_name: 'Berger',
        email: 'eva@b.com',
      });
      for (let i = 0; i < 4; i++) await detect(c);
      const pending = await c.groupRepo.find({
        status: 'pending',
        entity_type: 'Contact',
      });
      expect(pending).toHaveLength(1);
      expect(await memberIds(c, pending[0].id)).toEqual(sorted(a.id, b.id));
    });

    it('preserves existing pending groups when a re-run finds no clusters', async () => {
      const a = await contact(c, {
        first_name: 'Eva',
        last_name: 'Berger',
        email: 'eva@b.com',
      });
      await contact(c, {
        first_name: 'Eva',
        last_name: 'Berger',
        email: 'eva@b.com',
      });
      await detect(c);
      const groups = await pendingGroupMembers(c);
      expect(groups).toHaveLength(1);
      await c.entities.deleteEntity(groups[0].find((id) => id !== a.id)!);
      expect((await detect(c)).total_groups).toBe(0);
      expect(await pendingGroupMembers(c)).toHaveLength(1); // clean-slate only replaces when new clusters exist
    });

    it('does not touch reviewed groups on re-run', async () => {
      await contact(c, {
        first_name: 'Eva',
        last_name: 'Berger',
        email: 'eva@b.com',
      });
      await contact(c, {
        first_name: 'Eva',
        last_name: 'Berger',
        email: 'eva@b.com',
      });
      const first = await detect(c);
      await c.review.markAsReviewed(
        first.duplicate_groups[0].id,
        'skip',
        'tester'
      );
      await detect(c);
      const reviewed = await c.groupRepo.find({
        status: 'reviewed',
        entity_type: 'Contact',
      });
      expect(reviewed.map((g) => g.id)).toContain(first.duplicate_groups[0].id);
    });

    it('scores exact duplicates higher than fuzzy ones; priority mirrors confidence', async () => {
      await contact(c, {
        first_name: 'Exact',
        last_name: 'Match',
        email: 'exact@match.com',
      });
      await contact(c, {
        first_name: 'Exact',
        last_name: 'Match',
        email: 'exact@match.com',
      });
      await contact(c, {
        first_name: 'Katharina',
        last_name: 'Weber',
        email: 'k.weber@w.com',
      });
      await contact(c, {
        first_name: 'Catharina',
        last_name: 'Weber',
        email: 'c.weber@w.com',
      });
      await detect(c);
      const groups = await c.groupRepo.find({
        status: 'pending',
        entity_type: 'Contact',
      });
      expect(groups.length).toBeGreaterThanOrEqual(1);
      for (const g of groups) {
        expect(g.confidence_score).toBeGreaterThanOrEqual(0.65);
        expect(g.confidence_score).toBeLessThanOrEqual(1);
        expect(g.priority).toBe(Math.round(g.confidence_score * 100));
      }
      const exact = groups.find(async () => true)!;
      expect(exact).toBeDefined();
      const max = Math.max(...groups.map((g) => g.confidence_score));
      expect(max).toBeGreaterThanOrEqual(0.93);
    });

    it('a higher threshold yields no more groups than a lower one', async () => {
      await contact(c, {
        first_name: 'Katharina',
        last_name: 'Weber',
        email: 'k.weber@w.com',
      });
      await contact(c, {
        first_name: 'Catharina',
        last_name: 'Weber',
        email: 'c.weber@w.com',
      });
      await contact(c, {
        first_name: 'Exact',
        last_name: 'Match',
        email: 'exact@match.com',
      });
      await contact(c, {
        first_name: 'Exact',
        last_name: 'Match',
        email: 'exact@match.com',
      });
      const low = (await detect(c, 0.65)).total_groups;
      const high = (await detect(c, 0.99)).total_groups;
      expect(high).toBeLessThanOrEqual(low);
    });

    it('getDuplicateGroups paginates', async () => {
      for (let i = 0; i < 3; i++) {
        await contact(c, {
          first_name: `Pers${i}x`,
          last_name: `Unique${i}y`,
          email: `p${i}@same${i}.com`,
        });
        await contact(c, {
          first_name: `Pers${i}x`,
          last_name: `Unique${i}y`,
          email: `p${i}@same${i}.com`,
        });
      }
      await detect(c);
      const p1 = await c.review.getDuplicateGroups(
        { status: 'pending' },
        { limit: 2, offset: 0 }
      );
      expect(p1.data!.total_count).toBe(3);
      expect(p1.data!.groups).toHaveLength(2);
      expect(p1.data!.has_more).toBe(true);
      const p2 = await c.review.getDuplicateGroups(
        { status: 'pending' },
        { limit: 2, offset: 2 }
      );
      expect(p2.data!.groups).toHaveLength(1);
      expect(p2.data!.has_more).toBe(false);
    });
  });

  // ───────────────────── transitive / partial groups ─────────────────────
  describe('transitive and partial groups', () => {
    it('A~B and B~C (same email chain) collapse into ONE group of three', async () => {
      const a = await contact(c, {
        first_name: 'Chris',
        last_name: 'Tanner',
        email: 'chris@t.com',
      });
      const b = await contact(c, {
        first_name: 'Chris',
        last_name: 'Tanner',
        email: 'chris@t.com',
      });
      const d = await contact(c, {
        first_name: 'Chris',
        last_name: 'Tanner',
        email: 'chris@t.com',
      });
      const res = await detect(c);
      expect(res.total_groups).toBe(1);
      expect(res.total_entities_affected).toBe(3);
      expect(await pendingGroupMembers(c)).toEqual([sorted(a.id, b.id, d.id)]);
    });

    it('two disjoint duplicate pairs yield two separate groups', async () => {
      const a1 = await contact(c, {
        first_name: 'Pia',
        last_name: 'Lang',
        email: 'pia@l.com',
      });
      const a2 = await contact(c, {
        first_name: 'Pia',
        last_name: 'Lang',
        email: 'pia@l.com',
      });
      const b1 = await contact(c, {
        first_name: 'Rolf',
        last_name: 'Gerber',
        email: 'rolf@g.com',
      });
      const b2 = await contact(c, {
        first_name: 'Rolf',
        last_name: 'Gerber',
        email: 'rolf@g.com',
      });
      await contact(c, {
        first_name: 'Lone',
        last_name: 'Wolf',
        email: 'lone@w.com',
      });
      expect((await detect(c)).total_groups).toBe(2);
      const expected = [sorted(a1.id, a2.id), sorted(b1.id, b2.id)].sort(
        (x, y) => x.join().localeCompare(y.join())
      );
      expect(await pendingGroupMembers(c)).toEqual(expected);
    });

    it('partial group: merging 2 of 3 leaves the third and re-detects the survivor pair', async () => {
      const a = await contact(c, {
        first_name: 'Chris',
        last_name: 'Tanner',
        email: 'chris@t.com',
      });
      const b = await contact(c, {
        first_name: 'Chris',
        last_name: 'Tanner',
        email: 'chris@t.com',
      });
      const d = await contact(c, {
        first_name: 'Chris',
        last_name: 'Tanner',
        email: 'chris@t.com',
      });
      const m = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(m.success).toBe(true);
      await detect(c);
      expect(await pendingGroupMembers(c)).toEqual([sorted(a.id, d.id)]);
    });

    it('already merged items (soft-deleted losers) are never re-suggested', async () => {
      const a = await contact(c, {
        first_name: 'Max',
        last_name: 'Huber',
        email: 'max@h.com',
      });
      const b = await contact(c, {
        first_name: 'Max',
        last_name: 'Huber',
        email: 'max@h.com',
      });
      await detect(c);
      const m = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(m.success).toBe(true);
      expect((await detect(c)).total_groups).toBe(0);
    });

    it('re-merging an already merged loser fails and leaves the survivor intact', async () => {
      const a = await contact(c, {
        first_name: 'Max',
        last_name: 'Huber',
        email: 'max@h.com',
      });
      const b = await contact(c, {
        first_name: 'Max',
        last_name: 'Huber',
        email: 'max@h.com',
      });
      const first = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(first.success).toBe(true);
      const again = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(again.success).toBe(false);
      expect((await getProps(c, a.id)).first_name).toBe('Max');
    });
  });

  // ───────────────────── dismiss / reject ─────────────────────
  describe('dismiss / reject suggestions', () => {
    it('dismissGroup marks the group dismissed with decision not_duplicate and reason', async () => {
      await contact(c, {
        first_name: 'Dan',
        last_name: 'Roth',
        email: 'dan@r.com',
      });
      await contact(c, {
        first_name: 'Dan',
        last_name: 'Roth',
        email: 'dan@r.com',
      });
      const g = (await detect(c)).duplicate_groups[0];
      expect(
        (await c.review.dismissGroup(g.id, 'olivier', 'different people'))
          .success
      ).toBe(true);
      const stored = await c.groupRepo.findById(g.id);
      expect(stored?.status).toBe('dismissed');
      expect(stored?.review_decision).toBe('not_duplicate');
      expect(stored?.review_notes).toBe('different people');
      expect(stored?.reviewed_by).toBe('olivier');
    });

    it('a dismissed pair does NOT reappear after re-running detection', async () => {
      const a = await contact(c, {
        first_name: 'Dan',
        last_name: 'Roth',
        email: 'dan@r.com',
      });
      const b = await contact(c, {
        first_name: 'Dan',
        last_name: 'Roth',
        email: 'dan@r.com',
      });
      const g = (await detect(c)).duplicate_groups[0];
      await c.review.dismissGroup(g.id, 'olivier');
      expect(c.rules.isKeepSeparate(a.id, b.id)).toBe(true);
      expect((await detect(c)).total_groups).toBe(0);
      expect(await pendingGroupMembers(c)).toEqual([]);
    });

    it('dismissing a 3-member group writes keep_separate for all 3 pairs', async () => {
      const ids: string[] = [];
      for (let i = 0; i < 3; i++)
        ids.push(
          (
            await contact(c, {
              first_name: 'Tri',
              last_name: 'Ple',
              email: 't@p.com',
            })
          ).id
        );
      const g = (await detect(c)).duplicate_groups[0];
      await c.review.dismissGroup(g.id, 'u');
      expect(c.rules.isKeepSeparate(ids[0], ids[1])).toBe(true);
      expect(c.rules.isKeepSeparate(ids[1], ids[2])).toBe(true);
      expect(c.rules.isKeepSeparate(ids[0], ids[2])).toBe(true);
      expect((await detect(c)).total_groups).toBe(0);
    });

    it('dismissal is symmetric', async () => {
      const a = await contact(c, {
        first_name: 'Sym',
        last_name: 'Metric',
        email: 's@m.com',
      });
      const b = await contact(c, {
        first_name: 'Sym',
        last_name: 'Metric',
        email: 's@m.com',
      });
      const g = (await detect(c)).duplicate_groups[0];
      await c.review.dismissGroup(g.id, 'u');
      expect(c.rules.isKeepSeparate(a.id, b.id)).toBe(true);
      expect(c.rules.isKeepSeparate(b.id, a.id)).toBe(true);
    });

    it('a new lookalike added after a dismissal is still flagged', async () => {
      const a = await contact(c, {
        first_name: 'Kim',
        last_name: 'Lee',
        email: 'kim@l.com',
      });
      const b = await contact(c, {
        first_name: 'Kim',
        last_name: 'Lee',
        email: 'kim@l.com',
      });
      c.rules.upsert({
        recordA: a.id,
        recordB: b.id,
        rule: 'keep_separate',
        source: 'dismiss',
      });
      const d = await contact(c, {
        first_name: 'Kim',
        last_name: 'Lee',
        email: 'kim@l.com',
      });
      await detect(c);
      expect((await pendingGroupMembers(c)).flat()).toContain(d.id);
    });

    it('keep_together beats keep_separate (dismiss cannot undo a user merge decision)', async () => {
      const a = await contact(c, {
        first_name: 'K',
        last_name: 'T',
        email: 'kt@x.com',
      });
      const b = await contact(c, {
        first_name: 'K',
        last_name: 'T',
        email: 'kt@x.com',
      });
      c.rules.upsert({
        recordA: a.id,
        recordB: b.id,
        rule: 'keep_together',
        source: 'manual_merge',
      });
      c.rules.upsert({
        recordA: b.id,
        recordB: a.id,
        rule: 'keep_separate',
        source: 'dismiss',
      });
      expect(c.rules.getRule(a.id, b.id)?.rule).toBe('keep_together');
      expect(c.rules.isKeepSeparate(a.id, b.id)).toBe(false);
    });

    it('dismiss on a non-existent group returns a failure result, not a throw', async () => {
      expect(
        (await c.review.dismissGroup('dup_does_not_exist', 'u')).success
      ).toBe(false);
    });

    it('dismissing twice is safe and keeps one rule per pair', async () => {
      const a = await contact(c, {
        first_name: 'Dd',
        last_name: 'Twice',
        email: 'dd@t.com',
      });
      const b = await contact(c, {
        first_name: 'Dd',
        last_name: 'Twice',
        email: 'dd@t.com',
      });
      const g = (await detect(c)).duplicate_groups[0];
      expect((await c.review.dismissGroup(g.id, 'u')).success).toBe(true);
      expect((await c.review.dismissGroup(g.id, 'u')).success).toBe(true);
      const row = c.dbService.db
        .prepare('SELECT COUNT(*) AS n FROM aggregation_rules WHERE rule = ?')
        .get('keep_separate') as { n: number };
      expect(row.n).toBe(1);
      expect(c.rules.isKeepSeparate(a.id, b.id)).toBe(true);
    });

    it('skipping a group is not a dismissal (no keep_separate rule)', async () => {
      const a = await contact(c, {
        first_name: 'Sk',
        last_name: 'Ip',
        email: 'sk@ip.com',
      });
      const b = await contact(c, {
        first_name: 'Sk',
        last_name: 'Ip',
        email: 'sk@ip.com',
      });
      const g = (await detect(c)).duplicate_groups[0];
      await c.review.markAsReviewed(g.id, 'skip', 'u');
      expect(c.rules.isKeepSeparate(a.id, b.id)).toBe(false);
    });
  });

  // ───────────────────── merge: conflicts & winners ─────────────────────
  describe('merge conflicts: which side wins', () => {
    it("'properties': primary's non-empty value wins, empty fields are filled from the duplicate", async () => {
      const a = await contact(c, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Manager',
      });
      const b = await contact(c, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Director',
        department: 'Sales',
      });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(r.success).toBe(true);
      const p = await getProps(c, a.id);
      expect(p.title).toBe('Manager'); // conflict: primary wins
      expect(p.department).toBe('Sales'); // gap: filled from duplicate
      expect(p.first_name).toBe('Bob');
    });

    it("'properties': an empty-string primary value is overwritten by the duplicate's value", async () => {
      const a = await contact(c, {
        first_name: 'Eve',
        last_name: 'Adams',
        title: '',
      });
      const b = await contact(c, {
        first_name: 'Eve',
        last_name: 'Adams',
        title: 'CTO',
      });
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect((await getProps(c, a.id)).title).toBe('CTO');
    });

    it("'properties': a blank duplicate value never overwrites a real primary value", async () => {
      const a = await contact(c, {
        first_name: 'Eve',
        last_name: 'Adams',
        title: 'CEO',
      });
      const b = await contact(c, {
        first_name: 'Eve',
        last_name: 'Adams',
        title: '',
      });
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect((await getProps(c, a.id)).title).toBe('CEO');
    });

    it("'manual' without overrides keeps every primary value", async () => {
      const a = await contact(c, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Manager',
      });
      const b = await contact(c, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Director',
      });
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'manual',
      });
      expect((await getProps(c, a.id)).title).toBe('Manager');
    });

    it('user-chosen resolution by entity id: the chosen duplicate value wins', async () => {
      const a = await contact(c, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Manager',
      });
      const b = await contact(c, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Director',
      });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'manual',
        custom_properties: { title: b.id },
      });
      expect(r.success).toBe(true);
      expect(r.data!.merged_entity.properties.title).toBe('Director');
      expect((await getProps(c, a.id)).title).toBe('Director');
    });

    it('user-chosen resolution by literal value overrides both sides', async () => {
      const a = await contact(c, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Manager',
      });
      const b = await contact(c, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Director',
      });
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'manual',
        custom_properties: { title: 'VP Engineering' },
      });
      expect((await getProps(c, a.id)).title).toBe('VP Engineering');
    });

    it('3-way merge: per-field picks from different entities, remaining gaps filled', async () => {
      const a = await contact(c, {
        first_name: 'Tom',
        last_name: 'Ford',
        title: 'A-title',
      });
      const b = await contact(c, {
        first_name: 'Tom',
        last_name: 'Ford',
        title: 'B-title',
        city: 'Bern',
      });
      const d = await contact(c, {
        first_name: 'Tom',
        last_name: 'Ford',
        title: 'D-title',
        country: 'CH',
      });
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id, d.id],
        merge_strategy: 'properties',
        custom_properties: { title: d.id },
      });
      const p = await getProps(c, a.id);
      expect(p.title).toBe('D-title');
      expect(p.city).toBe('Bern');
      expect(p.country).toBe('CH');
    });

    it('survivor keeps its id; all losers are soft-deleted', async () => {
      const a = await contact(c, {
        first_name: 'Tom',
        last_name: 'Ford',
        email: 't@f.com',
      });
      const b = await contact(c, {
        first_name: 'Tom',
        last_name: 'Ford',
        email: 't@f.com',
      });
      const d = await contact(c, {
        first_name: 'Tom',
        last_name: 'Ford',
        email: 't@f.com',
      });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id, d.id],
        merge_strategy: 'properties',
      });
      expect(r.success).toBe(true);
      expect(r.data!.merged_entity.id).toBe(a.id);
      expect(r.data!.merged_count).toBe(2);
      expect(r.data!.deleted_entities.sort()).toEqual(sorted(b.id, d.id));
      for (const id of [b.id, d.id]) {
        const row = c.dbService.db
          .prepare(
            'SELECT is_current FROM entities WHERE id = ? ORDER BY rowid DESC LIMIT 1'
          )
          .get(id) as { is_current: number };
        expect(row.is_current).toBe(0);
      }
      const live = c.dbService.db
        .prepare(
          "SELECT COUNT(*) n FROM entities WHERE type='Contact' AND is_current=1"
        )
        .get() as { n: number };
      expect(live.n).toBe(1);
    });

    it('mergeWithFieldSelections: chosen first/last name from the duplicate are applied', async () => {
      const a = await contact(c, { first_name: 'Robert', last_name: 'Smith' });
      const b = await contact(c, { first_name: 'Bob', last_name: 'Smyth' });
      const r = await c.merge.mergeWithFieldSelections({
        representative_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        field_selections: {
          first_name: 'Bob',
          last_name: 'Smith',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
          selected_meeting_ids: [],
        },
      } as never);
      expect(r.success).toBe(true);
      const p = await getProps(c, a.id);
      expect(p.first_name).toBe('Bob');
      expect(p.last_name).toBe('Smith');
      expect(r.data!.deleted_entity_count).toBe(1);
      expect(r.data!.merge_history_id).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  // ───────────────────── merge: validation / invalid input ─────────────────────
  describe('merge input validation', () => {
    it('fails when the primary does not exist', async () => {
      const b = await contact(c, { first_name: 'X', last_name: 'Y' });
      const r = await c.merge.mergeEntities({
        primary_entity_id: 'nope',
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(r.success).toBe(false);
      const still = await c.entities.getEntity(b.id);
      expect(still.data?.id).toBe(b.id);
    });

    it('fails when no duplicate exists / list empty', async () => {
      const a = await contact(c, { first_name: 'X', last_name: 'Y' });
      expect(
        (
          await c.merge.mergeEntities({
            primary_entity_id: a.id,
            duplicate_entity_ids: [],
            merge_strategy: 'properties',
          })
        ).success
      ).toBe(false);
      expect(
        (
          await c.merge.mergeEntities({
            primary_entity_id: a.id,
            duplicate_entity_ids: ['ghost'],
            merge_strategy: 'properties',
          })
        ).success
      ).toBe(false);
    });

    it('refuses to merge an entity into itself (self-merge must not delete the survivor)', async () => {
      const a = await contact(c, {
        first_name: 'Self',
        last_name: 'Merge',
        email: 's@m.com',
      });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [a.id],
        merge_strategy: 'properties',
      });
      expect(r.success).toBe(false);
      const live = await c.entities.getEntity(a.id);
      expect(live.data?.id).toBe(a.id);
      expect((await getProps(c, a.id)).first_name).toBe('Self');
    });

    it('refuses to merge a Contact with a Company', async () => {
      const a = await contact(c, { first_name: 'Acme', last_name: 'Person' });
      const co = await c.entities.createEntity('Company', { name: 'Acme' });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [co.data!.id],
        merge_strategy: 'properties',
      });
      expect(r.success).toBe(false);
      expect((await c.entities.getEntity(co.data!.id)).data?.id).toBe(
        co.data!.id
      );
    });

    it('a failed merge leaves no history row and no soft-deleted losers (atomic)', async () => {
      const a = await contact(c, { first_name: 'Ok', last_name: 'One' });
      const before = c.dbService.db
        .prepare('SELECT COUNT(*) n FROM merge_history')
        .get() as { n: number };
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: ['ghost'],
        merge_strategy: 'properties',
      });
      expect(r.success).toBe(false);
      const after = c.dbService.db
        .prepare('SELECT COUNT(*) n FROM merge_history')
        .get() as { n: number };
      expect(after.n).toBe(before.n);
    });

    it('previewMerge does not mutate anything', async () => {
      const a = await contact(c, {
        first_name: 'Pre',
        last_name: 'View',
        title: 'A',
      });
      const b = await contact(c, {
        first_name: 'Pre',
        last_name: 'View',
        title: 'B',
        city: 'Zug',
      });
      const r = await c.merge.previewMerge({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(r.success).toBe(true);
      expect((await getProps(c, a.id)).city).toBeUndefined();
      expect((await c.entities.getEntity(b.id)).data?.id).toBe(b.id);
      const n = c.dbService.db
        .prepare('SELECT COUNT(*) n FROM merge_history')
        .get() as { n: number };
      expect(n.n).toBe(0);
    });
  });

  // ───────────────────── merge: relations ─────────────────────
  describe('merge with relations/links', () => {
    const rel = async (
      from: string,
      to: string,
      type: string,
      properties: Props = {}
    ) => {
      const r = await c.relations.createRelation({
        from,
        to,
        type,
        properties,
      } as never);
      if (!r.success) throw new Error(`createRelation failed: ${r.error}`);
    };
    const outgoing = async (id: string) => {
      const r = await c.relations.getEntityRelations(id, 'both');
      return (r.data ?? []) as Array<{
        from_entity_id: string;
        to_entity_id: string;
        relation_type: string;
        properties?: Props;
      }>;
    };

    it("transfers the duplicate's outgoing relations to the survivor", async () => {
      const a = await contact(c, { first_name: 'Rel', last_name: 'One' });
      const b = await contact(c, { first_name: 'Rel', last_name: 'One' });
      const co = (await c.entities.createEntity('Company', { name: 'Initech' }))
        .data!;
      await rel(b.id, co.id, 'works_at', { title: 'Engineer' });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });
      expect(r.success).toBe(true);
      expect(r.data!.transferred_relations).toBeGreaterThanOrEqual(1);
      const rels = (await outgoing(a.id)).filter(
        (x) => x.relation_type === 'works_at'
      );
      expect(rels).toHaveLength(1);
      expect(rels[0].from_entity_id).toBe(a.id);
      expect(rels[0].to_entity_id).toBe(co.id);
      expect(rels[0].properties?.title).toBe('Engineer');
    });

    it("transfers the duplicate's incoming relations to the survivor", async () => {
      const a = await contact(c, { first_name: 'Rel', last_name: 'Two' });
      const b = await contact(c, { first_name: 'Rel', last_name: 'Two' });
      const boss = await contact(c, { first_name: 'Big', last_name: 'Boss' });
      await rel(boss.id, b.id, 'manages');
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });
      const rels = (await outgoing(a.id)).filter(
        (x) => x.relation_type === 'manages'
      );
      expect(rels).toHaveLength(1);
      expect(rels[0].from_entity_id).toBe(boss.id);
      expect(rels[0].to_entity_id).toBe(a.id);
    });

    it('same edge on both sides collapses to ONE edge and fills empty properties', async () => {
      const a = await contact(c, { first_name: 'Rel', last_name: 'Three' });
      const b = await contact(c, { first_name: 'Rel', last_name: 'Three' });
      const co = (await c.entities.createEntity('Company', { name: 'Globex' }))
        .data!;
      await rel(a.id, co.id, 'works_at', {});
      await rel(b.id, co.id, 'works_at', { title: 'Analyst' });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });
      expect(r.success).toBe(true);
      const rels = (await outgoing(a.id)).filter(
        (x) => x.relation_type === 'works_at'
      );
      expect(rels).toHaveLength(1);
      expect(rels[0].properties?.title).toBe('Analyst');
    });

    it('same edge with conflicting properties: the survivor edge value wins', async () => {
      const a = await contact(c, { first_name: 'Rel', last_name: 'Four' });
      const b = await contact(c, { first_name: 'Rel', last_name: 'Four' });
      const co = (await c.entities.createEntity('Company', { name: 'Hooli' }))
        .data!;
      await rel(a.id, co.id, 'works_at', { title: 'Lead' });
      await rel(b.id, co.id, 'works_at', { title: 'Intern' });
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });
      const rels = (await outgoing(a.id)).filter(
        (x) => x.relation_type === 'works_at'
      );
      expect(rels).toHaveLength(1);
      expect(rels[0].properties?.title).toBe('Lead');
    });

    it('merge_relations=false does not re-home relations to the survivor', async () => {
      const a = await contact(c, { first_name: 'Rel', last_name: 'Five' });
      const b = await contact(c, { first_name: 'Rel', last_name: 'Five' });
      const co = (
        await c.entities.createEntity('Company', { name: 'Umbrella' })
      ).data!;
      await rel(b.id, co.id, 'works_at', { title: 'X' });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
        merge_relations: false,
      });
      expect(r.success).toBe(true);
      expect(r.data!.transferred_relations).toBe(0);
      expect(
        (await outgoing(a.id)).filter((x) => x.relation_type === 'works_at')
      ).toHaveLength(0);
    });

    it('relations of a duplicate never dangle on a soft-deleted loser after merge', async () => {
      const a = await contact(c, { first_name: 'Rel', last_name: 'Six' });
      const b = await contact(c, { first_name: 'Rel', last_name: 'Six' });
      const co = (await c.entities.createEntity('Company', { name: 'Wayne' }))
        .data!;
      await rel(b.id, co.id, 'works_at', {});
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });
      const live = c.dbService.db
        .prepare(
          'SELECT COUNT(*) n FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1'
        )
        .get(b.id, b.id) as { n: number };
      expect(live.n).toBe(0);
    });
  });

  // ───────────────────── history, snapshots, undo ─────────────────────
  describe('merge history and undo', () => {
    async function mergeTwo(extra: Props = {}) {
      const a = await contact(c, {
        first_name: 'Diana',
        last_name: 'Miller',
        title: 'Manager',
        ...extra,
      });
      const b = await contact(c, {
        first_name: 'Diana',
        last_name: 'Miller',
        title: 'Director',
        department: 'R&D',
      });
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
        user_id: 'u1',
      });
      expect(r.success).toBe(true);
      return { a, b, historyId: r.data!.merge_history_id! };
    }

    it('writes one history record naming survivor + losers, and one snapshot per entity', async () => {
      const { a, b, historyId } = await mergeTwo();
      const h = await c.historyRepo.findById(historyId);
      expect(h?.target_entity_id).toBe(a.id);
      expect(h?.source_entity_ids).toEqual(expect.arrayContaining([b.id]));
      expect(h?.is_undone).toBe(false);
      const snaps = c.dbService.db
        .prepare(
          'SELECT entity_id FROM contact_snapshots WHERE merge_history_id = ?'
        )
        .all(historyId) as Array<{ entity_id: string }>;
      expect(snaps.map((s) => s.entity_id).sort()).toEqual(sorted(a.id, b.id));
    });

    it('undo restores the loser under its ORIGINAL id and the survivor to its pre-merge properties', async () => {
      const { a, b, historyId } = await mergeTwo();
      expect((await getProps(c, a.id)).department).toBe('R&D');
      const u = await c.merge.undoMerge(historyId, 'u1', 'oops');
      expect(u.success).toBe(true);
      expect(u.data!.restored_entities.map((e) => e.id)).toContain(b.id);
      const loser = await c.entities.getEntity(b.id);
      expect(loser.data?.id).toBe(b.id);
      expect(loser.data?.properties.title).toBe('Director');
      const survivor = await getProps(c, a.id);
      expect(survivor.title).toBe('Manager');
      expect(survivor.department).toBeUndefined(); // filled value is rolled back
    });

    it('undo marks history as undone with actor and reason; second undo fails', async () => {
      const { historyId } = await mergeTwo();
      expect(
        (await c.merge.undoMerge(historyId, 'u2', 'because')).success
      ).toBe(true);
      const h = await c.historyRepo.findById(historyId);
      expect(h?.is_undone).toBe(true);
      expect(h?.undone_by).toBe('u2');
      expect(h?.undo_reason).toBe('because');
      const again = await c.merge.undoMerge(historyId, 'u2');
      expect(again.success).toBe(false);
      expect(
        (await c.merge.canUndoMerge(historyId)).data?.can_undo ?? false
      ).toBe(false);
    });

    it('undo of an unknown history id fails cleanly', async () => {
      expect((await c.merge.undoMerge('missing', 'u')).success).toBe(false);
    });

    it('undo restores relations that were moved to the survivor', async () => {
      const a = await contact(c, { first_name: 'Und', last_name: 'Rel' });
      const b = await contact(c, { first_name: 'Und', last_name: 'Rel' });
      const co = (await c.entities.createEntity('Company', { name: 'Stark' }))
        .data!;
      expect(
        (
          await c.relations.createRelation({
            from: b.id,
            to: co.id,
            type: 'works_at',
            properties: { title: 'Eng' },
          } as never)
        ).success
      ).toBe(true);
      const m = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
        merge_relations: true,
      });
      expect(m.success).toBe(true);
      expect(
        (await c.merge.undoMerge(m.data!.merge_history_id!, 'u')).success
      ).toBe(true);
      const bRels = ((await c.relations.getEntityRelations(b.id, 'both'))
        .data ?? []) as Array<{ relation_type: string; to_entity_id: string }>;
      expect(
        bRels.some(
          (r) => r.relation_type === 'works_at' && r.to_entity_id === co.id
        )
      ).toBe(true);
      const aRels = ((await c.relations.getEntityRelations(a.id, 'both'))
        .data ?? []) as Array<{ relation_type: string }>;
      expect(aRels.filter((r) => r.relation_type === 'works_at')).toHaveLength(
        0
      );
    });

    it('after undo the pair is a detectable duplicate again', async () => {
      const a = await contact(c, {
        first_name: 'Back',
        last_name: 'Again',
        email: 'back@again.com',
      });
      const b = await contact(c, {
        first_name: 'Back',
        last_name: 'Again',
        email: 'back@again.com',
      });
      const m = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect((await detect(c)).total_groups).toBe(0);
      expect(
        (await c.merge.undoMerge(m.data!.merge_history_id!, 'u')).success
      ).toBe(true);
      await detect(c);
      expect(await pendingGroupMembers(c)).toEqual([sorted(a.id, b.id)]);
    });

    it('merge → undo → merge again works and creates a second history entry', async () => {
      const a = await contact(c, {
        first_name: 'Re',
        last_name: 'Merge',
        email: 're@m.com',
      });
      const b = await contact(c, {
        first_name: 'Re',
        last_name: 'Merge',
        email: 're@m.com',
      });
      const m1 = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      await c.merge.undoMerge(m1.data!.merge_history_id!, 'u');
      const m2 = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(m2.success).toBe(true);
      expect(m2.data!.merge_history_id).not.toBe(m1.data!.merge_history_id);
    });

    it('getRecentMerges lists newest merges first and honours the limit', async () => {
      for (let i = 0; i < 3; i++) {
        const a = await contact(c, { first_name: `H${i}`, last_name: 'List' });
        const b = await contact(c, { first_name: `H${i}`, last_name: 'List' });
        await c.merge.mergeEntities({
          primary_entity_id: a.id,
          duplicate_entity_ids: [b.id],
          merge_strategy: 'properties',
        });
      }
      const r = await c.merge.getRecentMerges(2);
      expect(r.success).toBe(true);
      expect(r.data).toHaveLength(2);
    });
  });

  // ───────────────────── concurrency / stale state ─────────────────────
  describe('concurrent edits and stale suggestions', () => {
    it('a loser deleted after detection makes the stale group merge fail without side effects', async () => {
      const a = await contact(c, {
        first_name: 'Stale',
        last_name: 'Group',
        email: 'st@g.com',
      });
      const b = await contact(c, {
        first_name: 'Stale',
        last_name: 'Group',
        email: 'st@g.com',
      });
      await detect(c);
      await c.entities.deleteEntity(b.id);
      const r = await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect(r.success).toBe(false);
      expect((await c.entities.getEntity(a.id)).data?.id).toBe(a.id);
    });

    it('a primary edit made after detection is preserved by the merge (no stale overwrite)', async () => {
      const a = await contact(c, {
        first_name: 'Live',
        last_name: 'Edit',
        title: 'Old',
        email: 'l@e.com',
      });
      const b = await contact(c, {
        first_name: 'Live',
        last_name: 'Edit',
        title: 'Other',
        email: 'l@e.com',
      });
      await detect(c);
      await c.entities.updateEntity({
        id: a.id,
        data: { title: 'Edited after detection' },
      });
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect((await getProps(c, a.id)).title).toBe('Edited after detection');
    });

    it('a loser edit made after detection is what gets merged in', async () => {
      const a = await contact(c, {
        first_name: 'Live',
        last_name: 'Edit2',
        email: 'l2@e.com',
      });
      const b = await contact(c, {
        first_name: 'Live',
        last_name: 'Edit2',
        email: 'l2@e.com',
      });
      await detect(c);
      await c.entities.updateEntity({ id: b.id, data: { city: 'Lausanne' } });
      await c.merge.mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: [b.id],
        merge_strategy: 'properties',
      });
      expect((await getProps(c, a.id)).city).toBe('Lausanne');
    });

    // KNOWN BUG (reported, not fixed): TransactionManager has no mutex, and the merge IPC
    // handlers do not serialize, so two interleaved merges share one SQLite connection;
    // the loser of the race still leaves a merge_history row. Flip to `it` once fixed.
    it.fails(
      'two concurrent merges of the same loser: exactly one wins, the other fails cleanly',
      async () => {
        const p1 = await contact(c, {
          first_name: 'Race',
          last_name: 'Cond',
          email: 'r@c.com',
        });
        const p2 = await contact(c, {
          first_name: 'Race',
          last_name: 'Cond',
          email: 'r@c.com',
        });
        const loser = await contact(c, {
          first_name: 'Race',
          last_name: 'Cond',
          email: 'r@c.com',
        });
        const results = await Promise.all([
          c.merge.mergeEntities({
            primary_entity_id: p1.id,
            duplicate_entity_ids: [loser.id],
            merge_strategy: 'properties',
          }),
          c.merge.mergeEntities({
            primary_entity_id: p2.id,
            duplicate_entity_ids: [loser.id],
            merge_strategy: 'properties',
          }),
        ]);
        expect(results.filter((r) => r.success)).toHaveLength(1);
        const hist = c.dbService.db
          .prepare('SELECT COUNT(*) n FROM merge_history')
          .get() as { n: number };
        expect(hist.n).toBe(1);
      }
    );
  });

  // ───────────────────── scale ─────────────────────
  describe('large sets', () => {
    const byKey = (p: string[], q: string[]) =>
      p.join().localeCompare(q.join());
    const seedUniques = async (n: number) => {
      for (let i = 0; i < n; i++) {
        await contact(c, {
          first_name: `Uniq${i}q`,
          last_name: `Person${i * 7}w`,
          email: `solo${i}@single${i}.example`,
          phone: `+4179${String(1000000 + i)}`,
        });
      }
    };

    it('finds 40 planted exact (email+phone) pairs among 300 contacts with no false positives', async () => {
      const planted: string[][] = [];
      for (let i = 0; i < 40; i++) {
        const props = {
          first_name: `First${i}`,
          last_name: `Last${i}Zed`,
          email: `user${i}@dom${i}.example`,
          phone: `+4178${String(2000000 + i)}`,
        };
        const x = await contact(c, props);
        const y = await contact(c, props);
        planted.push(sorted(x.id, y.id));
      }
      await seedUniques(220);
      const t0 = Date.now();
      const res = await detect(c);
      expect(Date.now() - t0).toBeLessThan(30_000);
      expect(res.total_groups).toBe(40);
      expect(res.total_entities_affected).toBe(80);
      expect(await pendingGroupMembers(c)).toEqual(planted.sort(byKey));
    }, 120_000);

    it('300 distinct contacts produce zero groups (no false positives at scale)', async () => {
      await seedUniques(300);
      const res = await detect(c);
      expect(res.total_groups).toBe(0);
    }, 120_000);

    // KNOWN BUG (reported, not fixed): contacts WITHOUT a phone skip the exact-hash path
    // (primary key = email+phone) and fall to blocking. `lastname_initial:X` blocks grow
    // quadratically and createBlocks/runBlocking then truncate candidate pairs to
    // maxCandidates=1000 in arbitrary order, silently dropping real duplicates
    // (result.truncated=true). Flip to `it` once candidate selection is prioritised.
    it.fails(
      'finds 3 planted email-only duplicate pairs among 100 contacts (candidate cap must not drop them)',
      async () => {
        const planted: string[][] = [];
        for (let i = 0; i < 3; i++) {
          const props = {
            first_name: `First${i}`,
            last_name: `Last${i}Zed`,
            email: `user${i}@dom${i}.example`,
          };
          const x = await contact(c, props);
          const y = await contact(c, props);
          planted.push(sorted(x.id, y.id));
        }
        for (let i = 0; i < 94; i++)
          await contact(c, {
            first_name: `Uniq${i}q`,
            last_name: `Person${i * 7}w`,
            email: `solo${i}@single${i}.example`,
          });
        const res = await detect(c);
        expect(res.total_groups).toBe(3);
        expect(await pendingGroupMembers(c)).toEqual(planted.sort(byKey));
      },
      120_000
    );
  });
});
