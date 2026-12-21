/**
 * Corpus Migration + Historical Dedup Sweep Integration Test (Story 52.7,
 * finale — the AC5 gate)
 *
 * Data-safety-critical: proves the one-time backfill migration
 * (`20260711000000-backfill-source-records`, Phase A) plus the batched,
 * resumable `HistoricalDedupSweep` (Phase B) run losslessly over a real
 * SQLite database built from the actual migration files (not a hand-rolled
 * schema), against a corpus seeded with a mix of connector sources and
 * planted duplicate pairs that exercise every sweep decision branch:
 *
 *  - same-source (LinkedIn x LinkedIn) high-score pair -> REVIEW, never
 *    auto-merged (AC3)
 *  - disjoint-source (manual x gmail) high-score pair -> AUTO-MERGED,
 *    reversibly (a `keep_together` aggregation rule survives)
 *  - same-source ('unknown' x 'unknown', i.e. neither contact has any
 *    inferable connector) high-score pair -> REVIEW, never auto-merged
 *    (Phase A's "unknown never outranks/auto-merges with itself" guarantee)
 *
 * Corpus size: 5006 contacts (5000 unique filler contacts spread across
 * linkedin/gmail/apple_contacts/manual/unset-source, + 3 planted duplicate
 * pairs = 6 contacts) — the AC5 5k-fixture gate (Story 52.7 review). The
 * filler contacts are each fully unique on every blocking-key field
 * (email/phone) so blocking never accidentally pairs them, keeping the
 * sweep's actual work O(planted pairs) rather than O(n^2) while still
 * exercising the migration/backfill/scan over a realistic corpus size.
 */
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../../helpers/facade-factory';
import {
  createTestDatabaseService,
  seedEntities,
} from '../../helpers/test-database';
import type { DatabaseService } from '../../../src/types/services';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { EntityMergeService } from '../../../src/services/kg/workflows/EntityMergeService';
import { DeduplicationService } from '../../../src/services/kg/workflows/deduplication/DeduplicationService';
import { UnifiedDedupMatcher } from '../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { AggregationRuleService } from '../../../src/services/kg/workflows/deduplication/AggregationRuleService';
import { AggregateRecomputeService } from '../../../src/services/kg/workflows/deduplication/AggregateRecomputeService';
import { createStoredStateBlockingKeyService } from '../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { HistoricalDedupSweep } from '../../../src/services/kg/workflows/deduplication/HistoricalDedupSweep';

import { MergeHistoryRepository } from '../../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../src/repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../../src/repositories/FieldProvenanceRepository';
import { DuplicateGroupRepository } from '../../../src/repositories/DuplicateGroupRepository';
import { AggregationRuleRepository } from '../../../src/repositories/AggregationRuleRepository';
import { ContactSourceRecordRepository } from '../../../src/repositories/ContactSourceRecordRepository';

import { up as upDedupMergeTables } from '../../../src/database/migrations/20251117000000-add-dedup-merge-tables';
import { up as upFieldProvenance } from '../../../src/database/migrations/20260514000000-create-entity-field-provenance';
import { up as upAggregationRules } from '../../../src/database/migrations/20260708000000-add-aggregation-rules';
import { up as upContactSourceRecords } from '../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upContactBlockingKeys } from '../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import {
  up as upBackfill,
  down as downBackfill,
} from '../../../src/database/migrations/20260711000000-backfill-source-records';

const FILLER_COUNT = 5000;
const LOSER_ONLY_LINKEDIN_URL = 'https://linkedin.com/in/mark-jones';

interface PlantedPair {
  aId: string;
  bId: string;
  aSource: string | undefined;
  bSource: string | undefined;
  fields: {
    email: string;
    phone: string;
    first_name: string;
    last_name: string;
    company: string;
  };
}

// Entity ids MUST be real UUIDs — EntityServiceFacade's update/delete paths
// (which `EntityMergeService.mergeEntities` calls internally) validate the
// id shape and reject anything else with "Invalid entity id".
const SAME_SOURCE_LINKEDIN: PlantedPair = {
  aId: randomUUID(),
  bId: randomUUID(),
  aSource: 'linkedin',
  bSource: 'linkedin',
  fields: {
    email: 'lisa.meli@example.com',
    phone: '+41791110001',
    first_name: 'Lisa',
    last_name: 'Meli',
    company: 'Acme Corp',
  },
};

const DISJOINT_SOURCE: PlantedPair = {
  aId: randomUUID(),
  bId: randomUUID(),
  aSource: 'manual',
  bSource: 'gmail',
  fields: {
    email: 'mark.jones@example.com',
    phone: '+41792220002',
    first_name: 'Mark',
    last_name: 'Jones',
    company: 'Beta LLC',
  },
};

const SAME_SOURCE_UNKNOWN: PlantedPair = {
  aId: randomUUID(),
  bId: randomUUID(),
  aSource: undefined,
  bSource: undefined,
  fields: {
    email: 'nora.connor@example.com',
    phone: '+41793330003',
    first_name: 'Nora',
    last_name: 'Connor',
    company: 'Gamma Inc',
  },
};

const PLANTED_PAIRS = [
  SAME_SOURCE_LINKEDIN,
  DISJOINT_SOURCE,
  SAME_SOURCE_UNKNOWN,
];

/** Cycles through the four real connectors, plus "unset" (-> 'unknown'). */
const FILLER_SOURCES = [
  'linkedin',
  'gmail',
  'apple_contacts',
  'manual',
  undefined,
];

describe('Corpus migration + historical dedup sweep (Story 52.7, AC5 gate)', () => {
  let dbService: DatabaseService;
  let db: Database.Database;
  let dbWrapper: IDatabaseAccess;
  let entityMergeService: EntityMergeService;
  let historicalDedupSweep: HistoricalDedupSweep;
  let duplicateGroupRepo: DuplicateGroupRepository;
  let aggregationRuleRepo: AggregationRuleRepository;
  let contactSourceRecordRepo: ContactSourceRecordRepository;
  let allSeededIds: string[];

  beforeAll(async () => {
    dbService = createTestDatabaseService();
    db = dbService.db as unknown as Database.Database;

    // Additive real-migration schema on top of the base entities/relations/
    // observations table createTestDatabaseService() already built.
    await upDedupMergeTables(db as any);
    await upFieldProvenance(db as any);
    await upAggregationRules(db as any);
    await upContactSourceRecords(db as any);
    await upContactBlockingKeys(db as any);
    upContactBlockingKeyValues(db as any);

    dbWrapper = createDatabaseWrapper(db) as unknown as IDatabaseAccess;

    const entityService = createEntityServiceFacade(db);
    const relationshipService = createRelationshipServiceFacade(db);
    await entityService.initialize();
    await relationshipService.initialize();

    const transactionManager = new TransactionManager(dbWrapper);
    const mergeHistoryRepo = new MergeHistoryRepository(dbWrapper);
    const snapshotRepo = new ContactSnapshotRepository(dbWrapper);
    const fieldProvenanceRepo = new FieldProvenanceRepository(dbWrapper);

    aggregationRuleRepo = new AggregationRuleRepository(dbWrapper);
    contactSourceRecordRepo = new ContactSourceRecordRepository(dbWrapper);

    const aggregateRecomputeService = new AggregateRecomputeService({
      ruleRepo: aggregationRuleRepo,
      sourceRecordRepo: contactSourceRecordRepo,
    });
    const aggregationRuleService = new AggregationRuleService({
      ruleRepo: aggregationRuleRepo,
      recomputeService: aggregateRecomputeService,
    });
    const unifiedDedupMatcher = new UnifiedDedupMatcher({
      sourceRecordRepo: contactSourceRecordRepo,
      aggregationRuleService,
    });
    // DW-300 gate: the full stored-state key service production wires
    // (Email/Phone relations + live source records), not a properties-only
    // one — the sweep blocks and scores on what this service reads.
    const blockingKeyService = createStoredStateBlockingKeyService(
      dbWrapper,
      contactSourceRecordRepo
    );

    const deduplicationService = new DeduplicationService(
      dbWrapper,
      {},
      unifiedDedupMatcher
    );
    await deduplicationService.initialize();

    entityMergeService = new EntityMergeService(dbWrapper, {
      entityService,
      relationshipService,
      transactionManager,
      mergeHistoryRepo,
      snapshotRepo,
      fieldProvenanceRepo,
      deduplicationService,
      // DW-301: production wires the same key service into the merge
      // service, so sweep auto-merges re-key their survivor.
      blockingKeyService,
    });
    await entityMergeService.initialize();

    duplicateGroupRepo = new DuplicateGroupRepository(dbWrapper);

    historicalDedupSweep = new HistoricalDedupSweep({
      db: dbWrapper,
      matcher: unifiedDedupMatcher,
      blockingKeyService,
      duplicateGroupRepo,
      entityMergeService,
      sourceRecordRepo: contactSourceRecordRepo,
    });

    // --- Seed the corpus -----------------------------------------------
    const fillers = Array.from({ length: FILLER_COUNT }, (_, i) => {
      const source = FILLER_SOURCES[i % FILLER_SOURCES.length];
      return {
        id: randomUUID(),
        type: 'Contact' as const,
        name: `Filler Contact ${i}`,
        properties: {
          ...(source ? { source } : {}),
          email: `filler${i}@example.com`,
          phone: `+4179${String(i).padStart(7, '0')}`,
        },
      };
    });

    const planted = PLANTED_PAIRS.flatMap((pair) => [
      {
        id: pair.aId,
        type: 'Contact' as const,
        name: `${pair.fields.first_name} ${pair.fields.last_name}`,
        properties: {
          ...(pair.aSource ? { source: pair.aSource } : {}),
          ...pair.fields,
          ...(pair === DISJOINT_SOURCE && pair.aId > pair.bId
            ? { linkedin_url: LOSER_ONLY_LINKEDIN_URL }
            : {}),
        },
      },
      {
        id: pair.bId,
        type: 'Contact' as const,
        name: `${pair.fields.first_name} ${pair.fields.last_name}`,
        properties: {
          ...(pair.bSource ? { source: pair.bSource } : {}),
          ...pair.fields,
          ...(pair === DISJOINT_SOURCE && pair.bId > pair.aId
            ? { linkedin_url: LOSER_ONLY_LINKEDIN_URL }
            : {}),
        },
      },
    ]);

    const seeded = await seedEntities(db, [...fillers, ...planted]);
    allSeededIds = seeded.map((e) => e.id);
    expect(allSeededIds).toHaveLength(FILLER_COUNT + PLANTED_PAIRS.length * 2);
  });

  afterAll(async () => {
    // In-memory database — no need to clean rows before closing (and several
    // migration-created tables reference `entities` without ON DELETE
    // CASCADE, e.g. `merge_history`/`contact_snapshots`, so a direct
    // `DELETE FROM entities` would violate FK constraints). Just drop the
    // whole instance.
    db.close();
  });

  function contactCount(): { total: number; current: number } {
    const total = (
      db
        .prepare(`SELECT COUNT(*) as c FROM entities WHERE type = 'Contact'`)
        .get() as { c: number }
    ).c;
    const current = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM entities WHERE type = 'Contact' AND is_current = 1`
        )
        .get() as { c: number }
    ).c;
    return { total, current };
  }

  function isCurrent(id: string): boolean {
    const row = db
      .prepare(`SELECT is_current FROM entities WHERE id = ?`)
      .get(id) as { is_current: number } | undefined;
    return row?.is_current === 1;
  }

  it('applies the Phase A backfill migration losslessly (one contact_source_records row per contact)', async () => {
    const before = contactCount();
    expect(before.total).toBe(FILLER_COUNT + PLANTED_PAIRS.length * 2);
    expect(before.current).toBe(before.total);

    await upBackfill(db as any);
    // Story 54.0: the source-scoping migration runs after the (already
    // shipped, immutable) backfill migration in real deployments -- mirror
    // that ordering so later reads in this suite see the `source` column.
    await upSourceOnContactSourceRecords(db as any);

    const backfilledCount = (
      db.prepare(`SELECT COUNT(*) as c FROM contact_source_records`).get() as {
        c: number;
      }
    ).c;
    expect(backfilledCount).toBe(before.total);

    // Spot-check connector inference for the planted pairs.
    const linkedinRecords = contactSourceRecordRepo.getByEntity(
      SAME_SOURCE_LINKEDIN.aId
    );
    expect(linkedinRecords[0]?.connector).toBe('linkedin');

    const unknownRecords = contactSourceRecordRepo.getByEntity(
      SAME_SOURCE_UNKNOWN.aId
    );
    expect(unknownRecords[0]?.connector).toBe('unknown');
  });

  it('runs the sweep once: auto-merges only the safe (disjoint-source) band, queues the rest, loses no data', async () => {
    const before = contactCount();

    const startedAt = performance.now();
    const result = await historicalDedupSweep.run({ batchSize: 1000 });
    // Reported for the DW-300 before/after comparison (not asserted).
    console.log(
      `[corpus-sweep] scanned=${result.scanned} autoMerged=${result.autoMerged} ` +
        `queued=${result.queued} truncatedCandidates=${result.truncatedCandidates} ` +
        `skippedKeepSeparate=${result.skippedKeepSeparate} ` +
        `durationMs=${Math.round(performance.now() - startedAt)}`
    );

    // --- Decision-logic assertions --------------------------------------
    // scanned counts each still-current contact fetched. A loser auto-merged
    // mid-sweep that lands in a later (not-yet-fetched) batch is soft-deleted
    // before its page loads, so scanned can be up to `autoMerged` short of the
    // pre-sweep total — both outcomes are correct (depends on UUID ordering vs
    // batch boundaries at the 5k fixture size).
    expect(result.scanned).toBeGreaterThanOrEqual(
      before.current - result.autoMerged
    );
    expect(result.scanned).toBeLessThanOrEqual(before.current);
    expect(result.autoMerged).toBe(1); // only DISJOINT_SOURCE
    expect(result.queued).toBeGreaterThanOrEqual(2); // both same-source pairs
    // Every filler is unique on its strong keys: the fan-out cap drops nothing.
    expect(result.truncatedCandidates).toBe(0);

    // Disjoint pair: auto-merged. The sweep always keeps the lexically
    // smaller id as primary (it visits contacts in ascending id order), so
    // — since these ids are random UUIDs — the survivor isn't necessarily
    // `.aId`; whichever sorts first survives, the other is soft-deleted
    // (never hard-deleted — undo/history is preserved).
    const [survivorId, loserId] =
      DISJOINT_SOURCE.aId < DISJOINT_SOURCE.bId
        ? [DISJOINT_SOURCE.aId, DISJOINT_SOURCE.bId]
        : [DISJOINT_SOURCE.bId, DISJOINT_SOURCE.aId];
    expect(isCurrent(survivorId)).toBe(true);
    expect(isCurrent(loserId)).toBe(false);

    const survivorRow = db
      .prepare(`SELECT properties FROM entities WHERE id = ?`)
      .get(survivorId) as { properties: string } | undefined;
    const survivorProperties = JSON.parse(
      survivorRow?.properties ?? '{}'
    ) as Record<string, unknown>;
    expect(survivorProperties.linkedin_url).toBe(LOSER_ONLY_LINKEDIN_URL);

    const keepTogetherRule = aggregationRuleRepo.getRule(
      DISJOINT_SOURCE.aId,
      DISJOINT_SOURCE.bId
    );
    expect(keepTogetherRule?.rule).toBe('keep_together');

    // Same-source LinkedIn pair: queued for review, NOT merged (AC3).
    expect(isCurrent(SAME_SOURCE_LINKEDIN.aId)).toBe(true);
    expect(isCurrent(SAME_SOURCE_LINKEDIN.bId)).toBe(true);
    const linkedinGroup = await duplicateGroupRepo.findPendingGroupByEntityIds(
      [SAME_SOURCE_LINKEDIN.aId, SAME_SOURCE_LINKEDIN.bId],
      'Contact'
    );
    expect(linkedinGroup).not.toBeNull();

    // Same-source 'unknown' pair: queued for review, NOT merged — Phase
    // A's "unknown never auto-merges with itself" guarantee, exercised
    // end-to-end.
    expect(isCurrent(SAME_SOURCE_UNKNOWN.aId)).toBe(true);
    expect(isCurrent(SAME_SOURCE_UNKNOWN.bId)).toBe(true);
    const unknownGroup = await duplicateGroupRepo.findPendingGroupByEntityIds(
      [SAME_SOURCE_UNKNOWN.aId, SAME_SOURCE_UNKNOWN.bId],
      'Contact'
    );
    expect(unknownGroup).not.toBeNull();

    // --- Losslessness: no hard deletes, counts reconcile -----------------
    const after = contactCount();
    expect(after.total).toBe(before.total); // never hard-deleted
    expect(after.current).toBe(before.current - result.autoMerged);

    // Every originally-seeded contact is still a readable row (soft-deleted
    // rows included) — proves the sweep never drops a row outright.
    const placeholders = allSeededIds.map(() => '?').join(',');
    const readableCount = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM entities WHERE id IN (${placeholders})`
        )
        .get(...allSeededIds) as { c: number }
    ).c;
    expect(readableCount).toBe(allSeededIds.length);
  });

  it('is idempotent: re-running the sweep creates no new groups and re-merges nothing', async () => {
    const groupsBefore = await duplicateGroupRepo.find({
      status: 'pending',
      entity_type: 'Contact',
    });
    const currentBefore = contactCount().current;

    const result = await historicalDedupSweep.run({ batchSize: 1000 });

    expect(result.autoMerged).toBe(0);
    expect(result.queued).toBe(0);

    const groupsAfter = await duplicateGroupRepo.find({
      status: 'pending',
      entity_type: 'Contact',
    });
    expect(groupsAfter).toHaveLength(groupsBefore.length);
    expect(contactCount().current).toBe(currentBefore);
  });

  it('migration down() removes only the backfilled contact_source_records rows (reversibility, AC4)', async () => {
    const beforeCount = (
      db.prepare(`SELECT COUNT(*) as c FROM contact_source_records`).get() as {
        c: number;
      }
    ).c;
    expect(beforeCount).toBeGreaterThan(0);

    await downBackfill(db as any);

    const afterCount = (
      db.prepare(`SELECT COUNT(*) as c FROM contact_source_records`).get() as {
        c: number;
      }
    ).c;
    expect(afterCount).toBe(0); // every row in this test came from the backfill

    // Entities themselves are untouched by the migration's down() — still
    // fully readable, proving down() only unwinds the additive backfill.
    const contactRows = contactCount();
    expect(contactRows.total).toBe(FILLER_COUNT + PLANTED_PAIRS.length * 2);
  });
});
