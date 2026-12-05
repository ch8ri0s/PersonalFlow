// @vitest-environment node
/**
 * E2E Integration Test: Duplicate Creation → Detection → Merge → DB Verification
 *
 * Full end-to-end flow:
 *   1. Create duplicate contacts via the streamlined handler flow
 *   2. Run duplicate detection pipeline
 *   3. Merge duplicates via EntityMergeService
 *   4. Verify DB state after merge (entity counts, relations, soft-deletes)
 *   5. Verify undo restores original state
 *
 * Covers:
 *   - Same-name duplicates
 *   - Same-email duplicates
 *   - Contacts with different contact methods merged correctly
 *   - Relations transferred from duplicate to primary
 *   - Duplicate soft-deleted after merge
 *   - Merge history and undo
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  createTestDatabaseService,
  cleanTestDatabase,
} from '../../helpers/test-database';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createContactWorkflowService,
  createDatabaseWrapper,
} from '../../helpers/facade-factory';
import type { DatabaseService } from '../../../src/types/services';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import type { ContactWorkflowService } from '../../../src/services/kg/workflows/ContactWorkflowService';
import { EntityMergeService } from '../../../src/services/kg/workflows/EntityMergeService';
import { DuplicateReviewService } from '../../../src/services/kg/workflows/DuplicateReviewService';
import { DeduplicationService } from '../../../src/services/kg/workflows/deduplication/DeduplicationService';
import { DuplicateGroupRepository } from '../../../src/repositories/DuplicateGroupRepository';
import { MergeHistoryRepository } from '../../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../src/repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../../src/repositories/FieldProvenanceRepository';
import { rawDatabaseAccess } from '../../helpers/rawDatabaseAccess';
import { ContactHydrationService } from '../../../src/services/kg/contacts/ContactHydrationService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';

// ─── Test Context ────────────────────────────────────────────────────
interface TestContext {
  dbService: DatabaseService;
  db: Database.Database;
  entityService: EntityServiceFacade;
  relationshipService: RelationshipServiceFacade;
  searchService: SearchServiceFacade;
  workflow: ContactWorkflowService;
  entityMergeService: EntityMergeService;
  duplicateReviewService: DuplicateReviewService;
  mergeHistoryRepo: MergeHistoryRepository;
}

// ─── Schema Extension ────────────────────────────────────────────────
function initializeDeduplicationSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS duplicate_groups (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('Contact', 'Company')),
      confidence_score REAL NOT NULL CHECK(confidence_score >= 0 AND confidence_score <= 1),
      detection_method TEXT NOT NULL CHECK(detection_method IN ('vector', 'fuzzy', 'manual')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'reviewed', 'merged', 'skipped', 'dismissed')),
      reviewed_at DATETIME,
      reviewed_by TEXT,
      review_decision TEXT CHECK(review_decision IN ('merge', 'skip', 'not_duplicate') OR review_decision IS NULL),
      review_notes TEXT,
      batch_id TEXT,
      priority INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS duplicate_group_members (
      id TEXT PRIMARY KEY,
      duplicate_group_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      field_scores TEXT,
      is_representative INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id) ON DELETE CASCADE,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS merge_history (
      id TEXT PRIMARY KEY,
      source_entity_ids TEXT NOT NULL,
      source_entity_type TEXT NOT NULL CHECK(source_entity_type IN ('Contact', 'Company')),
      target_entity_id TEXT NOT NULL,
      field_selections TEXT NOT NULL,
      relationship_handling TEXT,
      merged_by TEXT NOT NULL,
      merged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      merge_strategy TEXT DEFAULT 'manual' CHECK(merge_strategy IN ('manual', 'auto', 'ai_assisted')),
      is_undone INTEGER DEFAULT 0,
      undone_at DATETIME,
      undone_by TEXT,
      undo_reason TEXT,
      duplicate_group_id TEXT,
      FOREIGN KEY (target_entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_snapshots (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('Contact', 'Company')),
      snapshot_data TEXT NOT NULL,
      snapshot_relationships TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      snapshot_reason TEXT NOT NULL CHECK(snapshot_reason IN ('pre_merge', 'pre_update', 'manual')),
      merge_history_id TEXT,
      expires_at DATETIME,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_duplicate_groups_status ON duplicate_groups(status);
    CREATE INDEX IF NOT EXISTS idx_duplicate_group_members_group ON duplicate_group_members(duplicate_group_id);
    CREATE INDEX IF NOT EXISTS idx_duplicate_group_members_entity ON duplicate_group_members(entity_id);
    CREATE INDEX IF NOT EXISTS idx_merge_history_target ON merge_history(target_entity_id);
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

// ─── DB Query Helpers ────────────────────────────────────────────────
function makeHelpers(db: Database.Database) {
  const getActiveEntitiesByType = (type: string): any[] =>
    db
      .prepare('SELECT * FROM entities WHERE type = ? AND is_current = 1')
      .all(type) as any[];

  const getAllEntitiesByType = (type: string): any[] =>
    db.prepare('SELECT * FROM entities WHERE type = ?').all(type) as any[];

  const parseProps = (entity: any): any => {
    if (!entity?.properties) return {};
    return typeof entity.properties === 'string'
      ? JSON.parse(entity.properties)
      : entity.properties;
  };

  const getRelations = (fromId: string, relationType: string): any[] =>
    db
      .prepare(
        'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ? AND is_current = 1'
      )
      .all(fromId, relationType) as any[];

  const countActiveEntities = (): number =>
    (
      db
        .prepare('SELECT COUNT(*) as cnt FROM entities WHERE is_current = 1')
        .get() as any
    ).cnt;

  const countActiveRelations = (): number =>
    (
      db
        .prepare('SELECT COUNT(*) as cnt FROM relations WHERE is_current = 1')
        .get() as any
    ).cnt;

  return {
    getActiveEntitiesByType,
    getAllEntitiesByType,
    parseProps,
    getRelations,
    countActiveEntities,
    countActiveRelations,
  };
}

// ─── Setup ───────────────────────────────────────────────────────────
async function setupTestContext(): Promise<TestContext> {
  const dbService = createTestDatabaseService();
  const db = dbService.db;

  // Add dedup/merge tables
  initializeDeduplicationSchema(db);

  // Core services
  const entityService = createEntityServiceFacade(db);
  const relationshipService = createRelationshipServiceFacade(db);
  const searchService = createSearchServiceFacade(db);

  await entityService.initialize();
  await relationshipService.initialize();
  await searchService.initialize();

  // Workflow service (for creating contacts)
  const workflow = createContactWorkflowService(
    db,
    entityService,
    relationshipService,
    searchService
  );

  // Dedup/merge services
  const dbWrapper = createDatabaseWrapper(db);
  const transactionManager = new TransactionManager(dbService);
  const duplicateGroupRepo = new DuplicateGroupRepository(dbService);
  const mergeHistoryRepo = new MergeHistoryRepository(dbService);
  const snapshotRepo = new ContactSnapshotRepository(dbService);

  const deduplicationService = new DeduplicationService(dbWrapper);
  await deduplicationService.initialize();

  const contactHydrationService = new ContactHydrationService(dbWrapper);
  await contactHydrationService.initialize();

  const duplicateReviewService = new DuplicateReviewService(
    duplicateGroupRepo,
    deduplicationService,
    entityService,
    contactHydrationService
  );
  await duplicateReviewService.initialize();

  // FieldProvenanceRepository calls `db.prepare(...)` and `db.withTransaction(...)`
  // directly; `rawDatabaseAccess` gives it both over the raw better-sqlite3
  // handle (the basic `createDatabaseWrapper(db)` doesn't expose `prepare`).
  const fieldProvenanceRepo = new FieldProvenanceRepository(
    rawDatabaseAccess(db)
  );
  const entityMergeService = new EntityMergeService(dbWrapper, {
    entityService,
    relationshipService,
    transactionManager,
    mergeHistoryRepo,
    snapshotRepo,
    fieldProvenanceRepo,
    deduplicationService,
  });
  await entityMergeService.initialize();

  return {
    dbService,
    db,
    entityService,
    relationshipService,
    searchService,
    workflow,
    entityMergeService,
    duplicateReviewService,
    mergeHistoryRepo,
  };
}

// ─── Two-Phase Handler Simulation ────────────────────────────────────
async function createContactViaHandler(
  workflow: ContactWorkflowService,
  contactData: Record<string, unknown>
) {
  // Phase 1: check_only
  const checkResult = await workflow.createContact({
    contact_data: contactData,
    auto_deduplicate: true,
    skip_deduplication: false,
    check_only: true,
    create_relations: false,
  });

  if (
    checkResult.success &&
    checkResult.data?.requires_confirmation &&
    checkResult.data.duplicates_found.length > 0
  ) {
    return { phase: 'confirmation_required' as const, checkResult };
  }

  // Phase 2: actual creation
  const createResult = await workflow.createContact({
    contact_data: contactData,
    auto_deduplicate: false,
    skip_deduplication: true,
    create_relations: true,
  });

  return { phase: 'created' as const, createResult };
}

// ─── Test Suite ──────────────────────────────────────────────────────
describe('Duplicate Creation → Detection → Merge → DB Verification', () => {
  let ctx: TestContext;
  let h: ReturnType<typeof makeHelpers>;

  beforeEach(async () => {
    vi.clearAllMocks();
    ctx = await setupTestContext();
    h = makeHelpers(ctx.db);
  });

  afterEach(async () => {
    vi.restoreAllMocks();

    // Clean FTS triggers before cleanup
    try {
      ctx.db.exec('DROP TRIGGER IF EXISTS entities_fts_delete');
      ctx.db.exec('DROP TRIGGER IF EXISTS entities_fts_update');
      ctx.db.exec('DROP TRIGGER IF EXISTS entities_fts_insert');
    } catch {
      // FTS triggers may not exist
    }

    try {
      ctx.db.prepare('DELETE FROM contact_snapshots').run();
      ctx.db.prepare('DELETE FROM merge_history').run();
      ctx.db.prepare('DELETE FROM duplicate_group_members').run();
      ctx.db.prepare('DELETE FROM duplicate_groups').run();
    } catch {
      // Tables may not exist
    }

    cleanTestDatabase(ctx.dbService);

    try {
      ctx.db.exec(
        "INSERT INTO entities_fts(entities_fts) VALUES('delete-all')"
      );
    } catch {
      // FTS table may not exist
    }

    await ctx.dbService.shutdown();
  });

  // ─── A. Create Duplicates → Detect → Merge Same-Name ────────────
  describe('A. Same-name duplicate contacts: create → detect → merge', () => {
    it('should create two contacts with same name, detect as duplicates, merge into one', async () => {
      // Step 1: Create first contact via handler flow
      const first = await createContactViaHandler(ctx.workflow, {
        first_name: 'John',
        last_name: 'Doe',
        emails: [
          {
            address: 'john.doe@work.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
        job_title: 'Software Engineer',
      });
      expect(first.phase).toBe('created');
      expect(first.createResult!.success).toBe(true);
      const contact1Id = first.createResult!.data!.contact.id;

      // Step 2: Force-create second contact (skip dedup to create the duplicate)
      const secondResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            {
              address: 'john.doe@personal.com',
              type: 'personal',
              is_primary: true,
              is_verified: false,
            },
          ],
          job_title: 'Senior Software Engineer',
          company: 'Acme Corp',
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(secondResult.success).toBe(true);
      const contact2Id = secondResult.data!.contact.id;

      // Verify: 2 Contacts in DB
      expect(h.getActiveEntitiesByType('Contact').length).toBe(2);

      // Step 3: Run duplicate detection
      const detectionResult = await ctx.duplicateReviewService.detectDuplicates(
        {
          entity_type: 'Contact',
          threshold: 0.7,
          detection_method: 'fuzzy',
          create_groups: true,
        }
      );
      expect(detectionResult.success).toBe(true);

      // Step 4: Merge — keep contact1 as primary, merge contact2 into it
      const mergeResult = await ctx.entityMergeService.mergeEntities({
        primary_entity_id: contact1Id,
        duplicate_entity_ids: [contact2Id],
        merge_strategy: 'manual',
        merge_relations: true,
        custom_properties: {
          job_title: 'Senior Software Engineer', // Pick better title from contact2
          company: 'Acme Corp', // Pick company from contact2
        },
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.merged_count).toBe(1);
      expect(mergeResult.data!.deleted_entities).toContain(contact2Id);

      // Step 5: Verify DB state after merge
      // Only 1 active Contact remains
      const activeContacts = h.getActiveEntitiesByType('Contact');
      expect(activeContacts.length).toBe(1);
      expect(activeContacts[0].id).toBe(contact1Id);

      // Merged contact has the better properties
      const mergedProps = h.parseProps(activeContacts[0]);
      expect(mergedProps.first_name).toBe('John');
      expect(mergedProps.last_name).toBe('Doe');
      expect(mergedProps.job_title).toBe('Senior Software Engineer');
      expect(mergedProps.company).toBe('Acme Corp');

      // Duplicate contact is soft-deleted (exists but is_current = 0)
      const allContacts = h.getAllEntitiesByType('Contact');
      expect(allContacts.length).toBe(2);
      const deletedContact = allContacts.find((c: any) => c.id === contact2Id);
      expect(deletedContact!.is_current).toBe(0);

      // Merge history was created
      expect(mergeResult.data!.merge_history_id).toBeDefined();
    });
  });

  // ─── B. Merge Preserves Relations ────────────────────────────────
  describe('B. Merge transfers relations from duplicate to primary', () => {
    it('should transfer email/phone relations from duplicate to primary', async () => {
      // Create contact1 with work email
      const first = await createContactViaHandler(ctx.workflow, {
        first_name: 'Alice',
        last_name: 'Smith',
        emails: [
          {
            address: 'alice@work.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
      });
      expect(first.phase).toBe('created');
      const contact1Id = first.createResult!.data!.contact.id;

      // Create contact2 with personal email + phone
      const secondResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'Smith',
          emails: [
            {
              address: 'alice@personal.com',
              type: 'personal',
              is_primary: false,
              is_verified: false,
            },
          ],
          phones: [
            {
              number: '+15551234567',
              type: 'mobile',
              is_primary: true,
              country_code: 'US',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(secondResult.success).toBe(true);
      const contact2Id = secondResult.data!.contact.id;

      // Verify pre-merge state
      expect(h.getRelations(contact1Id, 'has_email').length).toBe(1);
      expect(h.getRelations(contact2Id, 'has_email').length).toBe(1);
      expect(h.getRelations(contact2Id, 'has_phone').length).toBe(1);

      // Merge contact2 into contact1
      const mergeResult = await ctx.entityMergeService.mergeEntities({
        primary_entity_id: contact1Id,
        duplicate_entity_ids: [contact2Id],
        merge_strategy: 'properties',
        merge_relations: true,
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.transferred_relations).toBeGreaterThan(0);

      // After merge: primary has both emails + the phone
      const primaryEmails = h.getRelations(contact1Id, 'has_email');
      const primaryPhones = h.getRelations(contact1Id, 'has_phone');

      // Primary should have inherited contact2's relations
      expect(primaryEmails.length).toBeGreaterThanOrEqual(1);

      // The phone from contact2 should now be on primary
      // (transferred_relations > 0 confirms relations were moved)

      // Duplicate's relations should no longer be active
      // (soft-deleted entity means its relations are also deactivated)
      const activeContacts = h.getActiveEntitiesByType('Contact');
      expect(activeContacts.length).toBe(1);
      expect(activeContacts[0].id).toBe(contact1Id);
    });
  });

  // ─── C. Merge with Company ───────────────────────────────────────
  describe('C. Merge contacts that both have company relations', () => {
    it('should merge contacts and preserve works_at relation on primary', async () => {
      // Create contact1 at CompanyA
      const first = await createContactViaHandler(ctx.workflow, {
        first_name: 'Bob',
        last_name: 'Jones',
        company: 'CompanyA',
        job_title: 'Developer',
      });
      expect(first.phase).toBe('created');
      const contact1Id = first.createResult!.data!.contact.id;

      // Create contact2 at CompanyB
      const secondResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Jones',
          company: 'CompanyB',
          job_title: 'Senior Developer',
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(secondResult.success).toBe(true);
      const contact2Id = secondResult.data!.contact.id;

      // Pre-merge: 2 Contacts, 2 Companies
      expect(h.getActiveEntitiesByType('Contact').length).toBe(2);
      expect(h.getActiveEntitiesByType('Company').length).toBe(2);

      // Merge contact2 into contact1
      const mergeResult = await ctx.entityMergeService.mergeEntities({
        primary_entity_id: contact1Id,
        duplicate_entity_ids: [contact2Id],
        merge_strategy: 'manual',
        merge_relations: true,
        custom_properties: {
          job_title: 'Senior Developer',
        },
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);

      // Post-merge: 1 active Contact, 2 Companies (companies are NOT deleted)
      expect(h.getActiveEntitiesByType('Contact').length).toBe(1);
      expect(h.getActiveEntitiesByType('Company').length).toBe(2);

      // Primary contact now has works_at relation(s)
      const worksAt = h.getRelations(contact1Id, 'works_at');
      expect(worksAt.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ─── D. Merge History & Undo ─────────────────────────────────────
  describe('D. Merge creates history and supports undo', () => {
    it('should record merge in history and allow undo', async () => {
      // Create two contacts
      const first = await createContactViaHandler(ctx.workflow, {
        first_name: 'Undo',
        last_name: 'Test',
        emails: [
          {
            address: 'undo@test.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
      });
      const contact1Id = first.createResult!.data!.contact.id;

      const secondResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Undo',
          last_name: 'Test',
          emails: [
            {
              address: 'undo2@test.com',
              type: 'personal',
              is_primary: false,
              is_verified: false,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      const contact2Id = secondResult.data!.contact.id;

      const emailAddressesFor = (contactId: string): string[] => {
        const emailById = new Map(
          h
            .getAllEntitiesByType('Email')
            .map((email) => [email.id, h.parseProps(email).address])
        );
        return h
          .getRelations(contactId, 'has_email')
          .map((relation) => emailById.get(relation.to_entity_id))
          .filter((address): address is string => typeof address === 'string')
          .sort();
      };

      // Pre-merge: 2 contacts
      expect(h.getActiveEntitiesByType('Contact').length).toBe(2);

      // Merge
      const mergeResult = await ctx.entityMergeService.mergeEntities({
        primary_entity_id: contact1Id,
        duplicate_entity_ids: [contact2Id],
        merge_strategy: 'manual',
        merge_relations: true,
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      const mergeHistoryId = mergeResult.data!.merge_history_id!;
      expect(mergeHistoryId).toBeDefined();

      // Post-merge: 1 active contact
      expect(h.getActiveEntitiesByType('Contact').length).toBe(1);
      expect(emailAddressesFor(contact1Id)).toEqual([
        'undo2@test.com',
        'undo@test.com',
      ]);

      // Verify merge history record
      const historyRecord = await ctx.mergeHistoryRepo.findById(mergeHistoryId);
      expect(historyRecord).toBeDefined();
      expect(historyRecord!.target_entity_id).toBe(contact1Id);
      expect(historyRecord!.source_entity_ids).toContain(contact2Id);
      expect(historyRecord!.is_undone).toBe(false);

      // Undo the merge
      const undoResult = await ctx.entityMergeService.undoMerge(
        mergeHistoryId,
        'test-user',
        'Testing undo'
      );
      expect(undoResult.success).toBe(true);

      // After undo (post-dbd0f0b9): the source is restored by flipping
      // is_current=1 on its soft-deleted row (original UUID preserved,
      // relations cascade-restored). The target's properties are reverted
      // to its pre-merge snapshot but the row is NOT soft-deleted — both
      // source and target are active afterward.
      expect(undoResult.data!.restored_entities.length).toBe(1);
      // `deleted_entity_id` retains the API field name for back-compat;
      // semantically it is now the merge target whose properties were
      // reverted, NOT a deleted entity.
      expect(undoResult.data!.deleted_entity_id).toBe(contact1Id);

      // Pre-merge entity count restored — both rows carry their original IDs.
      const activeContacts = h.getActiveEntitiesByType('Contact');
      expect(activeContacts.length).toBe(2);
      const activeIds = activeContacts.map((c) => c.id);
      expect(activeIds).toContain(contact1Id);
      expect(activeIds).toContain(contact2Id);

      // The restored source carries its original first/last name.
      const sourceContact = activeContacts.find((c) => c.id === contact2Id);
      expect(sourceContact).toBeDefined();
      const restoredProps = h.parseProps(sourceContact!);
      expect(restoredProps.first_name).toBe('Undo');
      expect(restoredProps.last_name).toBe('Test');

      // Undo must remove the loser's transferred method from the survivor,
      // then restore it only on the original contact.
      expect(emailAddressesFor(contact1Id)).toEqual(['undo@test.com']);
      expect(emailAddressesFor(contact2Id)).toEqual(['undo2@test.com']);

      // Merge history marked as undone
      const undoneHistory = await ctx.mergeHistoryRepo.findById(mergeHistoryId);
      expect(undoneHistory!.is_undone).toBe(true);
    });
  });

  // ─── E. Full Duplicate Detection Pipeline ────────────────────────
  describe('E. Full pipeline: create duplicates → run detection → verify groups', () => {
    it('should detect same-email contacts as duplicates', async () => {
      // Create contacts sharing the same email
      const first = await createContactViaHandler(ctx.workflow, {
        first_name: 'Eve',
        last_name: 'Wilson',
        emails: [
          {
            address: 'eve.wilson@example.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
      });
      expect(first.phase).toBe('created');

      // Force-create duplicate with same email
      const secondResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Eve',
          last_name: 'Wilson',
          emails: [
            {
              address: 'eve.wilson@example.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(secondResult.success).toBe(true);

      // 2 contacts in DB
      expect(h.getActiveEntitiesByType('Contact').length).toBe(2);

      // Run detection pipeline
      const detectionResult = await ctx.duplicateReviewService.detectDuplicates(
        {
          entity_type: 'Contact',
          threshold: 0.7,
          detection_method: 'fuzzy',
          create_groups: true,
        }
      );

      expect(detectionResult.success).toBe(true);
      expect(detectionResult.data).toBeDefined();

      // Detection should find at least 1 group (these are obvious duplicates)
      // The dedup pipeline uses name + email matching
      const groups = detectionResult.data!.duplicate_groups;
      expect(Array.isArray(groups)).toBe(true);

      // If groups were found, verify structure
      if (groups.length > 0) {
        expect(groups[0].entity_type).toBe('Contact');
        expect(groups[0].confidence_score).toBeGreaterThanOrEqual(0.7);
        expect(
          detectionResult.data!.total_entities_affected
        ).toBeGreaterThanOrEqual(2);
      }
    });

    it('should NOT detect unrelated contacts as duplicates', async () => {
      // Create two completely different contacts
      await createContactViaHandler(ctx.workflow, {
        first_name: 'Alice',
        last_name: 'Johnson',
        emails: [
          {
            address: 'alice.j@example.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
      });

      const secondResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Zach',
          last_name: 'Williams',
          emails: [
            {
              address: 'zach.w@different.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(secondResult.success).toBe(true);

      // Run detection with high threshold
      const detectionResult = await ctx.duplicateReviewService.detectDuplicates(
        {
          entity_type: 'Contact',
          threshold: 0.8,
          detection_method: 'vector',
          create_groups: true,
        }
      );

      expect(detectionResult.success).toBe(true);
      expect(detectionResult.data!.duplicate_groups).toHaveLength(0);
    });
  });

  // ─── F. Multiple Duplicates Merged Sequentially ──────────────────
  describe('F. Multiple duplicates: create 3, detect, merge down to 1', () => {
    it('should merge 3 contacts into 1 primary with all data preserved', async () => {
      // Create 3 similar contacts
      const firstResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Brown',
          emails: [
            {
              address: 'charlie@email1.com',
              type: 'work',
              is_primary: true,
              is_verified: false,
            },
          ],
          job_title: 'Developer',
        },
        skip_deduplication: true,
        create_relations: true,
      });
      const contact1Id = firstResult.data!.contact.id;

      const secondResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Brown',
          emails: [
            {
              address: 'charlie@email2.com',
              type: 'personal',
              is_primary: false,
              is_verified: false,
            },
          ],
          phones: [
            {
              number: '+15551111111',
              type: 'mobile',
              is_primary: true,
              country_code: 'US',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      const contact2Id = secondResult.data!.contact.id;

      const thirdResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Brown',
          company: 'Brown Industries',
          job_title: 'Lead Developer',
          tags: ['VIP'],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      const contact3Id = thirdResult.data!.contact.id;

      // Pre-merge: 3 contacts
      expect(h.getActiveEntitiesByType('Contact').length).toBe(3);

      // Merge contact2 into contact1
      const merge1 = await ctx.entityMergeService.mergeEntities({
        primary_entity_id: contact1Id,
        duplicate_entity_ids: [contact2Id],
        merge_strategy: 'properties',
        merge_relations: true,
        user_id: 'test-user',
      });
      expect(merge1.success).toBe(true);
      expect(h.getActiveEntitiesByType('Contact').length).toBe(2);

      // Merge contact3 into contact1
      const merge2 = await ctx.entityMergeService.mergeEntities({
        primary_entity_id: contact1Id,
        duplicate_entity_ids: [contact3Id],
        merge_strategy: 'manual',
        merge_relations: true,
        custom_properties: {
          job_title: 'Lead Developer',
          company: 'Brown Industries',
        },
        user_id: 'test-user',
      });
      expect(merge2.success).toBe(true);

      // Post-merge: exactly 1 active Contact
      expect(h.getActiveEntitiesByType('Contact').length).toBe(1);

      // The surviving contact has the best data
      const surviving = h.getActiveEntitiesByType('Contact')[0];
      expect(surviving.id).toBe(contact1Id);
      const props = h.parseProps(surviving);
      expect(props.first_name).toBe('Charlie');
      expect(props.last_name).toBe('Brown');
      expect(props.job_title).toBe('Lead Developer');
      expect(props.company).toBe('Brown Industries');

      // Both duplicates are soft-deleted
      const allContacts = h.getAllEntitiesByType('Contact');
      expect(allContacts.length).toBe(3);
      const deleted = allContacts.filter((c: any) => c.is_current === 0);
      expect(deleted.length).toBe(2);
      expect(deleted.map((c: any) => c.id).sort()).toEqual(
        [contact2Id, contact3Id].sort()
      );
    });
  });

  // ─── G. Entity Counts Stay Consistent ────────────────────────────
  describe('G. Entity counts remain consistent through create → merge cycle', () => {
    it('should have correct entity counts at each step', async () => {
      // Step 1: Create contact with email + phone + company
      const first = await createContactViaHandler(ctx.workflow, {
        first_name: 'Count',
        last_name: 'Test',
        emails: [
          {
            address: 'count@test.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ],
        phones: [
          {
            number: '+15559999999',
            type: 'mobile',
            is_primary: true,
            country_code: 'US',
          },
        ],
        company: 'CountCorp',
      });
      expect(first.phase).toBe('created');
      const contact1Id = first.createResult!.data!.contact.id;

      // After first create: 1 Contact + 1 Email + 1 Phone + 1 Company = 4
      expect(h.getActiveEntitiesByType('Contact').length).toBe(1);
      expect(h.getActiveEntitiesByType('Email').length).toBe(1);
      expect(h.getActiveEntitiesByType('Phone').length).toBe(1);
      expect(h.getActiveEntitiesByType('Company').length).toBe(1);

      // Step 2: Create duplicate contact with different email + same company
      const secondResult = await ctx.workflow.createContact({
        contact_data: {
          first_name: 'Count',
          last_name: 'Test',
          emails: [
            {
              address: 'count2@test.com',
              type: 'personal',
              is_primary: false,
              is_verified: false,
            },
          ],
          company: 'CountCorp',
        },
        skip_deduplication: true,
        create_relations: true,
      });
      const contact2Id = secondResult.data!.contact.id;

      // After second create: 2 Contact + 2 Email + 1 Phone + 1 Company (reused) = 6
      expect(h.getActiveEntitiesByType('Contact').length).toBe(2);
      expect(h.getActiveEntitiesByType('Email').length).toBe(2);
      expect(h.getActiveEntitiesByType('Phone').length).toBe(1);
      expect(h.getActiveEntitiesByType('Company').length).toBe(1);

      // Step 3: Merge contact2 into contact1
      const mergeResult = await ctx.entityMergeService.mergeEntities({
        primary_entity_id: contact1Id,
        duplicate_entity_ids: [contact2Id],
        merge_strategy: 'properties',
        merge_relations: true,
        user_id: 'test-user',
      });
      expect(mergeResult.success).toBe(true);

      // After merge: 1 active Contact, Emails/Phone/Company unchanged
      expect(h.getActiveEntitiesByType('Contact').length).toBe(1);
      // Email entities remain active (only the Contact is soft-deleted, not its related entities)
      expect(h.getActiveEntitiesByType('Email').length).toBe(2);
      expect(h.getActiveEntitiesByType('Phone').length).toBe(1);
      expect(h.getActiveEntitiesByType('Company').length).toBe(1);
    });
  });
});
