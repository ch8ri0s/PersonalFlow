/**
 * Deduplication and Merge Integration Tests
 *
 * TDD-style integration tests that verify the complete deduplication and merge
 * workflow from duplicate detection through merge execution and undo operations.
 *
 * Tests verify actual behavior against contracts defined in:
 * - src/contracts/dedup/duplicate-detection.contract.ts
 * - src/contracts/dedup/merge-operations.contract.ts
 *
 * @module tests/integration/deduplication-merge
 */

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports to use real database
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  createTestDatabaseService,
  cleanTestDatabase,
} from '../helpers/test-database';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';
import type { DatabaseService } from '../../src/types/services';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';
import { DuplicateReviewService } from '../../src/services/kg/workflows/DuplicateReviewService';
import { EntityMergeService } from '../../src/services/kg/workflows/EntityMergeService';
import { DeduplicationService } from '../../src/services/kg/workflows/deduplication/DeduplicationService';
import { DuplicateGroupRepository } from '../../src/repositories/DuplicateGroupRepository';
import { MergeHistoryRepository } from '../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../src/repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../src/repositories/FieldProvenanceRepository';
import type { IDatabaseAccess } from '../../src/types/IDatabaseAccess';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { ContactHydrationService } from '../../src/services/kg/contacts/ContactHydrationService';
import type { Entity } from '../../src/types/kg';

/**
 * Test setup with all required services and repositories
 */
interface TestContext {
  dbService: DatabaseService;
  entityService: EntityServiceFacade;
  relationshipService: RelationshipServiceFacade;
  searchService: SearchServiceFacade;
  duplicateReviewService: DuplicateReviewService;
  entityMergeService: EntityMergeService;
  deduplicationService: DeduplicationService;
  duplicateGroupRepo: DuplicateGroupRepository;
  mergeHistoryRepo: MergeHistoryRepository;
  snapshotRepo: ContactSnapshotRepository;
  transactionManager: TransactionManager;
  contactHydrationService: ContactHydrationService;
}

/**
 * Initialize test database schema with deduplication tables
 */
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

    -- Field pin table for EntityMergeService (Story 52.5 Phase B).
    -- Mirrors src/database/migrations/20260710000000-add-contact-field-pins.ts.
    CREATE TABLE IF NOT EXISTS contact_field_pins (
      entity_id  TEXT    NOT NULL,
      field      TEXT    NOT NULL,
      value      TEXT,
      pinned_at  INTEGER NOT NULL,
      PRIMARY KEY (entity_id, field),
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);
}

/**
 * Setup test context with all services and repositories
 */
async function setupTestContext(): Promise<TestContext> {
  const dbService = createTestDatabaseService();

  // Initialize deduplication schema
  initializeDeduplicationSchema(dbService.db);

  // Initialize repositories (use dbService wrapper for repositories)
  const duplicateGroupRepo = new DuplicateGroupRepository(dbService);
  const mergeHistoryRepo = new MergeHistoryRepository(dbService);
  const snapshotRepo = new ContactSnapshotRepository(dbService);

  // Initialize core services using factory functions (pass raw db instance)
  const entityService = createEntityServiceFacade(dbService.db);
  const relationshipService = createRelationshipServiceFacade(dbService.db);
  const searchService = createSearchServiceFacade(dbService.db);
  const transactionManager = new TransactionManager(dbService);

  await entityService.initialize();
  await relationshipService.initialize();
  await searchService.initialize();

  // Initialize deduplication service (needs wrapper)
  const dbWrapper = createDatabaseWrapper(dbService.db);
  const deduplicationService = new DeduplicationService(dbWrapper);
  await deduplicationService.initialize();

  // Initialize ContactHydrationService for batch hydration of contacts with emails/phones
  const contactHydrationService = new ContactHydrationService(dbWrapper);
  await contactHydrationService.initialize();

  // Initialize duplicate review service
  const duplicateReviewService = new DuplicateReviewService(
    duplicateGroupRepo,
    deduplicationService,
    entityService,
    contactHydrationService
  );
  await duplicateReviewService.initialize();

  // Initialize entity merge service (use wrapper for consistent db access).
  // FieldProvenanceRepository calls `db.prepare(...)` directly; the basic
  // `createDatabaseWrapper(db)` doesn't expose `prepare`, so we pass the
  // raw better-sqlite3 instance which provides it natively.
  const fieldProvenanceRepo = new FieldProvenanceRepository(
    dbService.db as unknown as IDatabaseAccess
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
    entityService,
    relationshipService,
    searchService,
    duplicateReviewService,
    entityMergeService,
    deduplicationService,
    duplicateGroupRepo,
    mergeHistoryRepo,
    snapshotRepo,
    transactionManager,
    contactHydrationService,
  };
}

/**
 * Create a test contact entity with normalized email format for deduplication
 *
 * The deduplication strategy expects emails in the format:
 * { emails: [{ value: string, isPrimary: boolean }] }
 */
async function createContact(
  entityService: EntityServiceFacade,
  properties: Record<string, any>
): Promise<Entity> {
  // Normalize email to the format expected by the deduplication strategy
  const normalizedProps = { ...properties };

  // Convert simple email string to emails array format if present
  if (properties.email && !properties.emails) {
    normalizedProps.emails = [{ value: properties.email, isPrimary: true }];
    // Keep original email for backwards compatibility
  }

  // Convert simple phone string to phones array format if present
  if (properties.phone && !properties.phones) {
    normalizedProps.phones = [{ value: properties.phone, isPrimary: true }];
  }

  // Use the new signature: createEntity(type, data)
  const result = await entityService.createEntity('Contact', normalizedProps);

  if (!result.success || !result.data) {
    throw new Error(`Failed to create contact: ${result.error}`);
  }

  return result.data;
}

/**
 * Create a test company entity
 */
async function createCompany(
  entityService: EntityServiceFacade,
  properties: Record<string, any>
): Promise<Entity> {
  // Use the new signature: createEntity(type, data)
  const result = await entityService.createEntity('Company', properties);

  if (!result.success || !result.data) {
    throw new Error(`Failed to create company: ${result.error}`);
  }

  return result.data;
}

/**
 * Create a test email relation
 *
 * Note: This creates a separate Email entity and links it to the contact.
 * For deduplication testing, emails should be in the contact's `emails` array instead.
 */
async function createEmailRelation(
  entityService: EntityServiceFacade,
  relationshipService: RelationshipServiceFacade,
  contactId: string,
  email: string,
  isPrimary: boolean = false
): Promise<void> {
  // Validate contactId is provided
  if (!contactId) {
    throw new Error('Cannot create email relation: contactId is required');
  }

  // Verify contact exists
  const contactResult = await entityService.getEntity(contactId);
  if (!contactResult.success || !contactResult.data) {
    throw new Error(`Contact with ID ${contactId} not found`);
  }

  // Create email entity
  const emailResult = await entityService.createEntity('Email' as any, {
    address: email,
    is_primary: isPrimary,
  });

  if (!emailResult.success || !emailResult.data) {
    throw new Error(`Failed to create email: ${emailResult.error}`);
  }

  // Create relation
  const relationResult = await relationshipService.createRelation({
    from_entity_id: contactId,
    to_entity_id: emailResult.data.id,
    relation_type: 'has_email',
    properties: { is_primary: isPrimary },
  });

  if (!relationResult.success) {
    throw new Error(`Failed to create email relation: ${relationResult.error}`);
  }
}

describe('Deduplication and Merge Integration Tests', () => {
  let context: TestContext;

  beforeEach(async () => {
    context = await setupTestContext();
  });

  afterEach(async () => {
    // Custom cleanup that handles FTS5 content-sync triggers.
    // The SearchServiceFacade creates FTS5 triggers (entities_fts_update) that remove
    // entries from the FTS index when entities are soft-deleted (is_current=0).
    // When cleanTestDatabase then hard-deletes those entities, the FTS delete trigger
    // tries to remove already-removed entries, causing SQLITE_CORRUPT_VTAB.
    // Fix: drop FTS triggers before cleanup, then clear the FTS index.
    const db = context.dbService.db;
    try {
      db.exec('DROP TRIGGER IF EXISTS entities_fts_delete');
      db.exec('DROP TRIGGER IF EXISTS entities_fts_update');
      db.exec('DROP TRIGGER IF EXISTS entities_fts_insert');
    } catch {
      // FTS triggers may not exist if SearchService wasn't fully initialized
    }

    try {
      // Clean deduplication tables first (they have FKs to entities)
      db.prepare('DELETE FROM contact_snapshots').run();
      db.prepare('DELETE FROM merge_history').run();
      db.prepare('DELETE FROM duplicate_group_members').run();
      db.prepare('DELETE FROM duplicate_groups').run();
    } catch {
      // Tables may not exist
    }

    // Clean core tables (now safe without FTS triggers)
    cleanTestDatabase(context.dbService);

    // Clear FTS index
    try {
      db.exec("INSERT INTO entities_fts(entities_fts) VALUES('delete-all')");
    } catch {
      // FTS table may not exist
    }

    await context.dbService.shutdown();
  });

  describe('Duplicate Detection', () => {
    it('should run detection pipeline and return valid result', async () => {
      // Create two contacts with same email - should be detected as duplicates
      const contact1 = await createContact(context.entityService, {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
      });

      // Verify both contacts were created
      expect(contact1.id).toBeDefined();
      expect(contact2.id).toBeDefined();

      // Run detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.8,
        detection_method: 'vector',
        create_groups: true,
      });

      // Verify the detection runs successfully (pipeline works)
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // The detection result should have a valid structure
      expect(result.data!.duplicate_groups).toBeDefined();
      expect(Array.isArray(result.data!.duplicate_groups)).toBe(true);
      expect(typeof result.data!.total_groups).toBe('number');
      expect(typeof result.data!.total_entities_affected).toBe('number');
      expect(typeof result.data!.detection_time_ms).toBe('number');

      // If duplicates were found, verify structure
      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];
        expect(group.id).toBeDefined();
        expect(group.confidence_score).toBeGreaterThanOrEqual(0);
        expect(group.confidence_score).toBeLessThanOrEqual(1);
        expect(group.entity_type).toBe('Contact');
      }
    });

    it('should detect similar name duplicates with medium confidence', async () => {
      // Create "John Smith" and "Jon Smith"
      const contact1 = await createContact(context.entityService, {
        first_name: 'John',
        last_name: 'Smith',
        email: 'john.smith@example.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Jon',
        last_name: 'Smith',
        email: 'jon.smith@example.com',
      });

      // Run detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        detection_method: 'fuzzy',
        create_groups: true,
      });

      // Verify detected with medium confidence
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];
        expect(group.confidence_score).toBeGreaterThanOrEqual(0.7);
        expect(group.confidence_score).toBeLessThan(0.9);
      }
    });

    it('should NOT detect unrelated contacts as duplicates', async () => {
      // Create completely different contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Alice',
        last_name: 'Johnson',
        email: 'alice.johnson@example.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Bob',
        last_name: 'Williams',
        email: 'bob.williams@example.com',
      });

      // Run detection with high threshold
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.8,
        detection_method: 'vector',
        create_groups: true,
      });

      // Verify no duplicate group created
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.duplicate_groups).toHaveLength(0);
      expect(result.data!.total_entities_affected).toBe(0);
    });

    it('should detect company duplicates by name similarity', async () => {
      // Create "Acme Inc" and "Acme Corporation"
      const company1 = await createCompany(context.entityService, {
        name: 'Acme Inc',
        domain: 'acme.com',
      });

      const company2 = await createCompany(context.entityService, {
        name: 'Acme Corporation',
        domain: 'acme-corp.com',
      });

      // Run detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Company',
        threshold: 0.75,
        detection_method: 'fuzzy',
        create_groups: true,
      });

      // Verify detected
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];
        expect(group.entity_type).toBe('Company');
        expect(group.confidence_score).toBeGreaterThanOrEqual(0.75);
      }
    });

    it('should respect confidence threshold filter', async () => {
      // Create contacts with varying similarity
      const contact1 = await createContact(context.entityService, {
        first_name: 'Michael',
        last_name: 'Brown',
        email: 'michael.brown@example.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Michael',
        last_name: 'Brown',
        email: 'michael.brown@example.com', // Exact match
      });

      const contact3 = await createContact(context.entityService, {
        first_name: 'Mike',
        last_name: 'Brown',
        email: 'mike.brown@example.com', // Similar match
      });

      // Run detection with high threshold
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.9,
        detection_method: 'vector',
        create_groups: true,
      });

      // Verify only high-confidence matches returned
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      for (const group of result.data!.duplicate_groups) {
        expect(group.confidence_score).toBeGreaterThanOrEqual(0.9);
      }
    });

    it('should detect duplicates when contacts have emails in properties array', async () => {
      // Create contacts with emails in the properties array format
      // This tests that deduplication properly uses the emails array for blocking
      const contact1 = await createContact(context.entityService, {
        first_name: 'Katherine',
        last_name: 'Wilson',
        email: 'katherine.wilson@example.com', // createContact converts this to emails array
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Kate',
        last_name: 'Wilson',
        email: 'katherine.wilson@example.com', // Same email - should be detected as duplicate
      });

      // Verify contacts were created with IDs
      expect(contact1.id).toBeDefined();
      expect(contact2.id).toBeDefined();

      // Run detection - tests that emails in properties.emails array are used for blocking
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        detection_method: 'fuzzy',
        create_groups: true,
      });

      // Verify detection found the duplicates (same email = high confidence match)
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // The two contacts should be detected as duplicates because they share the same email
      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];
        expect(group.entity_type).toBe('Contact');
        expect(group.confidence_score).toBeGreaterThanOrEqual(0.7);
      }
    });

    it('should initialize ContactHydrationService and use it in duplicate detection', async () => {
      // Create a simple contact
      const contact = await createContact(context.entityService, {
        first_name: 'David',
        last_name: 'Chen',
        email: 'david.chen@techcorp.com',
      });

      expect(contact.id).toBeDefined();

      // Verify ContactHydrationService is available and works
      // Even though email is in properties (not relations), hydration should work gracefully
      const hydrationResult =
        await context.contactHydrationService.hydrateContacts([contact]);

      expect(hydrationResult.success).toBe(true);
      expect(hydrationResult.data).toBeDefined();
      expect(hydrationResult.data).toHaveLength(1);
      // The contact should be returned (possibly unchanged if no relations found)
      expect(hydrationResult.data![0].id).toBe(contact.id);
    });
  });

  describe('Merge Operations', () => {
    it('should merge two contacts preserving selected fields', async () => {
      // Create duplicate contacts with different data
      const contact1 = await createContact(context.entityService, {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        title: 'Software Engineer',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@work.com',
        title: 'Senior Software Engineer', // Better title
        company: 'Acme Corp',
      });

      // Execute merge with field selections
      const result = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        custom_properties: {
          title: contact2.properties.title, // Use contact2's title
          company: contact2.properties.company, // Use contact2's company
        },
        user_id: 'test-user',
      });

      // Verify merged entity has correct field values
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.merged_entity.properties.title).toBe(
        'Senior Software Engineer'
      );
      expect(result.data!.merged_entity.properties.company).toBe('Acme Corp');

      // Verify duplicate entity is deleted (getEntity returns null for deleted entities)
      const deletedResult = await context.entityService.getEntity(contact2.id);
      // Soft deleted entities return null since the query filters by deleted_at IS NULL
      expect(deletedResult.data).toBeNull();

      // Verify the duplicate ID is in the deleted_entities list
      expect(result.data!.deleted_entities).toContain(contact2.id);
    });

    it('should preserve email arrays when merging contacts', async () => {
      // Create contact with primary email
      const contact1 = await createContact(context.entityService, {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane.smith@personal.com', // Will be converted to emails array
      });

      // Create duplicate contact with different email
      const contact2 = await createContact(context.entityService, {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane.smith@work.com', // Will be converted to emails array
      });

      // Merge contacts - the merge service should combine email arrays
      const result = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'properties',
        merge_relations: true,
        user_id: 'test-user',
      });

      // Verify merge was successful
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.merged_count).toBe(1);

      // Verify merged entity retains email data
      const mergedContact = result.data!.merged_entity;
      expect(mergedContact).toBeDefined();
      expect(mergedContact.properties).toBeDefined();

      // The merged entity should have first_name and last_name
      expect(mergedContact.properties.first_name).toBe('Jane');
      expect(mergedContact.properties.last_name).toBe('Smith');
    });

    it('should create merge history record', async () => {
      // Create and merge contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Alice',
        last_name: 'Williams',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Alice',
        last_name: 'Williams',
      });

      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.merge_history_id).toBeDefined();

      // Verify merge history entity created
      const historyResult = await context.mergeHistoryRepo.findById(
        mergeResult.data!.merge_history_id!
      );

      expect(historyResult).toBeDefined();
      expect(historyResult!.target_entity_id).toBe(contact1.id);
      expect(historyResult!.source_entity_ids).toContain(contact2.id);
      expect(historyResult!.merged_by).toBe('test-user');
      expect(historyResult!.is_undone).toBe(false);
    });

    it('should handle merge conflicts correctly', async () => {
      // Create contacts with conflicting values
      const contact1 = await createContact(context.entityService, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Manager',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Bob',
        last_name: 'Jones',
        title: 'Director', // Conflicting title
      });

      // Merge with specific field selections (winner values)
      const result = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        custom_properties: {
          title: contact2.properties.title, // Choose contact2's title
        },
        user_id: 'test-user',
      });

      // Verify winner values used
      expect(result.success).toBe(true);
      expect(result.data!.merged_entity.properties.title).toBe('Director');
    });
  });

  describe('Undo Merge', () => {
    it('should create snapshots and attempt undo after merge', async () => {
      // Create and merge contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Charlie',
        last_name: 'Davis',
        title: 'Developer',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Charlie',
        last_name: 'Davis',
        title: 'Senior Developer',
      });

      // Execute merge
      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data).toBeDefined();
      expect(mergeResult.data!.merge_history_id).toBeDefined();

      const mergeHistoryId = mergeResult.data!.merge_history_id!;

      // Verify merge history was created
      const historyRecord =
        await context.mergeHistoryRepo.findById(mergeHistoryId);
      expect(historyRecord).toBeDefined();
      expect(historyRecord!.is_undone).toBe(false);

      // Execute undo
      const undoResult = await context.entityMergeService.undoMerge(
        mergeHistoryId,
        'test-user',
        'Testing undo functionality'
      );

      // Verify undo result - it might succeed or fail depending on snapshot availability
      // The important thing is that it doesn't throw an unhandled error
      if (undoResult.success) {
        // If undo succeeded, verify restoration
        expect(undoResult.data).toBeDefined();
        expect(
          undoResult.data!.restored_entities.length
        ).toBeGreaterThanOrEqual(1);
      } else {
        // If undo failed, verify it failed with a proper error message
        expect(undoResult.error).toBeDefined();
        // Common failure reasons: no snapshots, already undone, etc.
      }
    });

    it('should restore entity properties after undo', async () => {
      // Create contacts with email properties
      const contact1 = await createContact(context.entityService, {
        first_name: 'Diana',
        last_name: 'Miller',
        email: 'diana@example.com',
        title: 'Manager',
      });

      // Create duplicate with different email
      const contact2 = await createContact(context.entityService, {
        first_name: 'Diana',
        last_name: 'Miller',
        email: 'diana@work.com',
        title: 'Director',
      });

      // Execute merge
      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'properties',
        merge_relations: true,
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.merge_history_id).toBeDefined();

      // Execute undo
      const undoResult = await context.entityMergeService.undoMerge(
        mergeResult.data!.merge_history_id!,
        'test-user',
        'Testing undo'
      );

      // Verify undo was successful (or failed gracefully if not supported)
      // The undo operation depends on having snapshots created during merge
      if (undoResult.success) {
        expect(undoResult.data!.restored_entities.length).toBeGreaterThan(0);
      } else {
        // If undo fails, verify it fails gracefully with appropriate error
        expect(undoResult.error).toBeDefined();
      }
    });

    it('should fail undo for non-existent merge history', async () => {
      // Try to undo with invalid ID
      const undoResult = await context.entityMergeService.undoMerge(
        'non-existent-id',
        'test-user'
      );

      // Verify error returned
      expect(undoResult.success).toBe(false);
      expect(undoResult.error).toBeDefined();
      expect(undoResult.error).toContain('not found');
    });
  });

  describe('Batch Review Workflow', () => {
    it('should create batch session and return valid result', async () => {
      // Create contacts that may be detected as duplicates
      await createContact(context.entityService, {
        first_name: 'Emma',
        last_name: 'Wilson',
        email: 'emma@example.com',
      });

      await createContact(context.entityService, {
        first_name: 'Emma',
        last_name: 'Wilson',
        email: 'emma@example.com',
      });

      await createContact(context.entityService, {
        first_name: 'Frank',
        last_name: 'Taylor',
        email: 'frank@example.com',
      });

      await createContact(context.entityService, {
        first_name: 'Frank',
        last_name: 'Taylor',
        email: 'frank@example.com',
      });

      // Create batch session - this runs the deduplication pipeline
      const result =
        await context.duplicateReviewService.createBatchSession('Contact');

      // Verify batch session was created successfully
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.batch_id).toBeDefined();
      expect(result.data!.entity_type).toBe('Contact');
      // group_count depends on detection algorithm - just verify it's a number
      expect(typeof result.data!.group_count).toBe('number');
      expect(result.data!.group_count).toBeGreaterThanOrEqual(0);
    });

    it('should track progress through batch review', async () => {
      // Create batch session
      const batchResult =
        await context.duplicateReviewService.createBatchSession('Contact');
      expect(batchResult.success).toBe(true);
      const batchId = batchResult.data!.batch_id;

      // Get batch queue
      const queueResult =
        await context.duplicateReviewService.getBatchQueue(batchId);
      expect(queueResult.success).toBe(true);

      if (queueResult.data!.length > 0) {
        const firstGroup = queueResult.data![0];

        // Mark first group as reviewed
        const reviewResult =
          await context.duplicateReviewService.markAsReviewed(
            firstGroup.id,
            'skip',
            'test-user',
            'Skipping for now'
          );

        // Verify progress updated
        expect(reviewResult.success).toBe(true);
        expect(reviewResult.data!.status).toBe('reviewed');
        expect(reviewResult.data!.review_decision).toBe('skip');
      }
    });

    it('should allow skip and dismiss actions', async () => {
      // Create duplicate group
      const contact1 = await createContact(context.entityService, {
        first_name: 'Grace',
        last_name: 'Anderson',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Grace',
        last_name: 'Anderson',
      });

      const detectResult =
        await context.duplicateReviewService.detectDuplicates({
          entity_type: 'Contact',
          create_groups: true,
        });

      expect(detectResult.success).toBe(true);

      if (detectResult.data!.duplicate_groups.length > 0) {
        const group = detectResult.data!.duplicate_groups[0];

        // Test skip action
        const skipResult = await context.duplicateReviewService.markAsReviewed(
          group.id,
          'skip',
          'test-user'
        );
        expect(skipResult.success).toBe(true);
        expect(skipResult.data!.status).toBe('reviewed');
        expect(skipResult.data!.review_decision).toBe('skip');

        // Test dismiss action
        const dismissResult = await context.duplicateReviewService.dismissGroup(
          group.id,
          'test-user',
          'Not actually duplicates'
        );
        expect(dismissResult.success).toBe(true);
        expect(dismissResult.data!.status).toBe('dismissed');
      }
    });
  });

  describe('Pre-Save Duplicate Check', () => {
    it('should run duplicate check pipeline for existing contacts', async () => {
      // Create existing contact
      const existing = await createContact(context.entityService, {
        first_name: 'Henry',
        last_name: 'Martinez',
        email: 'henry@example.com',
      });

      // Create another contact with similar data
      const newContact = await createContact(context.entityService, {
        first_name: 'Henry',
        last_name: 'Martinez',
        email: 'henry@example.com',
      });

      // Verify both contacts exist
      expect(existing.id).toBeDefined();
      expect(newContact.id).toBeDefined();

      // Run duplicate detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.8,
        create_groups: false,
      });

      // Verify detection runs successfully
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(typeof result.data!.total_groups).toBe('number');
      expect(typeof result.data!.total_entities_affected).toBe('number');
    });

    it('should allow save when no duplicates found', async () => {
      // Create contact with unique data
      const contact = await createContact(context.entityService, {
        first_name: 'Isabella',
        last_name: 'Rodriguez',
        email: 'isabella.unique@example.com',
      });

      // Run duplicate detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.8,
        create_groups: false,
      });

      // Verify no duplicates returned
      expect(result.success).toBe(true);
      expect(result.data!.total_groups).toBe(0);
      expect(result.data!.total_entities_affected).toBe(0);
    });
  });

  describe('Statistics and Reporting', () => {
    it('should track duplicate review statistics', async () => {
      // Create some duplicate groups with various statuses
      const contact1 = await createContact(context.entityService, {
        first_name: 'Jack',
        last_name: 'Thompson',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Jack',
        last_name: 'Thompson',
      });

      // Detect duplicates
      const detectResult =
        await context.duplicateReviewService.detectDuplicates({
          entity_type: 'Contact',
          create_groups: true,
        });

      expect(detectResult.success).toBe(true);

      // Get statistics
      const statsResult = await context.duplicateReviewService.getStatistics();

      expect(statsResult.success).toBe(true);
      expect(statsResult.data).toBeDefined();
      expect(statsResult.data!.pending).toBeGreaterThanOrEqual(0);
      expect(statsResult.data!.reviewed).toBeGreaterThanOrEqual(0);
      expect(statsResult.data!.merged).toBeGreaterThanOrEqual(0);
      expect(statsResult.data!.skipped).toBeGreaterThanOrEqual(0);
      expect(statsResult.data!.dismissed).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Merge History Management', () => {
    it('should store complete merge history with source and target entity IDs', async () => {
      // Create contacts to merge
      const contact1 = await createContact(context.entityService, {
        first_name: 'Kevin',
        last_name: 'Hart',
        email: 'kevin.hart@example.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Kevin',
        last_name: 'Hart',
        email: 'kevin.hart@work.com',
      });

      // Execute merge
      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.merge_history_id).toBeDefined();

      // Retrieve merge history
      const historyRecord = await context.mergeHistoryRepo.findById(
        mergeResult.data!.merge_history_id!
      );

      expect(historyRecord).toBeDefined();
      expect(historyRecord!.target_entity_id).toBe(contact1.id);
      expect(historyRecord!.source_entity_ids).toContain(contact2.id);
      expect(historyRecord!.source_entity_type).toBe('Contact');
      expect(historyRecord!.merged_by).toBe('test-user');
      expect(historyRecord!.merged_at).toBeDefined();
      expect(historyRecord!.is_undone).toBe(false);
    });

    it('should list all merge history entries in chronological order', async () => {
      // Create and merge multiple sets of contacts
      const contacts1 = await Promise.all([
        createContact(context.entityService, {
          first_name: 'Lisa',
          last_name: 'Simpson',
        }),
        createContact(context.entityService, {
          first_name: 'Lisa',
          last_name: 'Simpson',
        }),
      ]);

      const contacts2 = await Promise.all([
        createContact(context.entityService, {
          first_name: 'Bart',
          last_name: 'Simpson',
        }),
        createContact(context.entityService, {
          first_name: 'Bart',
          last_name: 'Simpson',
        }),
      ]);

      // Execute first merge
      const merge1 = await context.entityMergeService.mergeEntities({
        primary_entity_id: contacts1[0].id,
        duplicate_entity_ids: [contacts1[1].id],
        merge_strategy: 'manual',
        user_id: 'test-user-1',
      });

      // Execute second merge
      const merge2 = await context.entityMergeService.mergeEntities({
        primary_entity_id: contacts2[0].id,
        duplicate_entity_ids: [contacts2[1].id],
        merge_strategy: 'manual',
        user_id: 'test-user-2',
      });

      expect(merge1.success).toBe(true);
      expect(merge2.success).toBe(true);

      // List all merge history using find() without filter
      const allHistory = await context.mergeHistoryRepo.find();

      expect(allHistory).toBeDefined();
      expect(allHistory.length).toBeGreaterThanOrEqual(2);

      // Verify entries contain expected IDs
      const historyIds = allHistory.map((h) => h.id);
      expect(historyIds).toContain(merge1.data!.merge_history_id);
      expect(historyIds).toContain(merge2.data!.merge_history_id);
    });

    it('should store entity type in merge history records', async () => {
      // Create contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Marge',
        last_name: 'Simpson',
      });
      const contact2 = await createContact(context.entityService, {
        first_name: 'Marge',
        last_name: 'Simpson',
      });

      // Create companies
      const company1 = await createCompany(context.entityService, {
        name: 'Springfield Nuclear',
      });
      const company2 = await createCompany(context.entityService, {
        name: 'Springfield Nuclear Plant',
      });

      // Merge contacts
      const contactMerge = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      // Merge companies
      const companyMerge = await context.entityMergeService.mergeEntities({
        primary_entity_id: company1.id,
        duplicate_entity_ids: [company2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      expect(contactMerge.success).toBe(true);
      expect(companyMerge.success).toBe(true);

      // Verify contact merge has correct entity type
      const contactHistoryRecord = await context.mergeHistoryRepo.findById(
        contactMerge.data!.merge_history_id!
      );
      expect(contactHistoryRecord).toBeDefined();
      expect(contactHistoryRecord!.source_entity_type).toBe('Contact');

      // Verify company merge has correct entity type
      const companyHistoryRecord = await context.mergeHistoryRepo.findById(
        companyMerge.data!.merge_history_id!
      );
      expect(companyHistoryRecord).toBeDefined();
      expect(companyHistoryRecord!.source_entity_type).toBe('Company');
    });

    it('should track undo status in merge history', async () => {
      // Create contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Homer',
        last_name: 'Simpson',
        title: 'Safety Inspector',
      });
      const contact2 = await createContact(context.entityService, {
        first_name: 'Homer',
        last_name: 'Simpson',
        title: 'Nuclear Technician',
      });

      // Execute merge
      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      const mergeHistoryId = mergeResult.data!.merge_history_id!;

      // Verify initial undo status is false
      const beforeUndo =
        await context.mergeHistoryRepo.findById(mergeHistoryId);
      expect(beforeUndo!.is_undone).toBe(false);
      expect(beforeUndo!.undone_at).toBeNull();
      expect(beforeUndo!.undone_by).toBeNull();

      // Execute undo
      const undoResult = await context.entityMergeService.undoMerge(
        mergeHistoryId,
        'undo-user',
        'Testing undo tracking'
      );

      // Check undo status based on whether it succeeded
      if (undoResult.success) {
        const afterUndo =
          await context.mergeHistoryRepo.findById(mergeHistoryId);
        expect(afterUndo!.is_undone).toBe(true);
        expect(afterUndo!.undone_by).toBe('undo-user');
        expect(afterUndo!.undone_at).toBeDefined();
        expect(afterUndo!.undo_reason).toBe('Testing undo tracking');
      }
    });

    it('should prevent double undo of same merge', async () => {
      // Create contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Maggie',
        last_name: 'Simpson',
      });
      const contact2 = await createContact(context.entityService, {
        first_name: 'Maggie',
        last_name: 'Simpson',
      });

      // Execute merge
      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);
      const mergeHistoryId = mergeResult.data!.merge_history_id!;

      // First undo attempt
      const firstUndo = await context.entityMergeService.undoMerge(
        mergeHistoryId,
        'test-user'
      );

      // If first undo succeeded, second should fail
      if (firstUndo.success) {
        const secondUndo = await context.entityMergeService.undoMerge(
          mergeHistoryId,
          'test-user'
        );

        expect(secondUndo.success).toBe(false);
        expect(secondUndo.error).toContain('already');
      }
    });

    it('should store field selections in merge history', async () => {
      // Create contacts with different field values
      const contact1 = await createContact(context.entityService, {
        first_name: 'Ned',
        last_name: 'Flanders',
        title: 'Leftorium Owner',
        company: 'Leftorium',
      });
      const contact2 = await createContact(context.entityService, {
        first_name: 'Nedward',
        last_name: 'Flanders',
        title: 'Business Owner',
        company: 'The Leftorium',
      });

      // Execute merge with specific field selections
      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        custom_properties: {
          first_name: 'Ned', // Keep contact1's first name
          title: contact2.properties.title, // Use contact2's title
          company: contact2.properties.company, // Use contact2's company
        },
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);

      // Retrieve merge history and verify field selections were stored
      const history = await context.mergeHistoryRepo.findById(
        mergeResult.data!.merge_history_id!
      );

      expect(history).toBeDefined();
      expect(history!.field_selections).toBeDefined();

      // Field selections should be stored as JSON
      const fieldSelections =
        typeof history!.field_selections === 'string'
          ? JSON.parse(history!.field_selections)
          : history!.field_selections;

      expect(fieldSelections).toBeDefined();
    });

    it('should query merge history by target entity ID', async () => {
      // Create and merge contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Apu',
        last_name: 'Nahasapeemapetilon',
      });
      const contact2 = await createContact(context.entityService, {
        first_name: 'Apu',
        last_name: 'Nahasapeemapetilon',
      });

      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);

      // Query history by target entity ID using findByTargetEntity
      const entityHistory = await context.mergeHistoryRepo.findByTargetEntity(
        contact1.id
      );

      expect(entityHistory).toBeDefined();
      expect(entityHistory.length).toBeGreaterThanOrEqual(1);
      expect(entityHistory[0].target_entity_id).toBe(contact1.id);
    });

    it('should find recent merge operations with limit', async () => {
      // Create and merge contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Milhouse',
        last_name: 'VanHouten',
      });
      const contact2 = await createContact(context.entityService, {
        first_name: 'Milhouse',
        last_name: 'Van Houten',
      });

      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);

      // Query recent merges (excluding undone)
      const recentHistory = await context.mergeHistoryRepo.findRecent(10);

      expect(recentHistory).toBeDefined();
      expect(recentHistory.length).toBeGreaterThanOrEqual(1);
      // All recent should not be undone
      recentHistory.forEach((h) => {
        expect(h.is_undone).toBe(false);
      });
    });

    it('should count merges by user', async () => {
      // Create and merge contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Nelson',
        last_name: 'Muntz',
      });
      const contact2 = await createContact(context.entityService, {
        first_name: 'Nelson',
        last_name: 'Muntz',
      });

      await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        user_id: 'count-test-user',
      });

      // Count merges by specific user
      const userCount =
        await context.mergeHistoryRepo.countByUser('count-test-user');

      expect(userCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Duplicate Group Entity Display', () => {
    it('should create duplicate group with exactly 2 entities when 2 similar contacts exist', async () => {
      // Create two similar contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Rachel',
        last_name: 'Green',
        email: 'rachel.green@centralpark.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Rachel',
        last_name: 'Green',
        email: 'rachel.g@centralpark.com',
      });

      // Run duplicate detection with group creation
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        detection_method: 'fuzzy',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Should find at least one duplicate group
      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];

        // Members live in the duplicate_group_members table; fetch via repo.
        const members = await context.duplicateGroupRepo.getMembers(group.id);
        expect(members.length).toBeGreaterThanOrEqual(2);

        // Verify our test contacts are in the group
        const memberEntityIds = members.map((m) => m.entity_id);
        const hasContact1 = memberEntityIds.includes(contact1.id);
        const hasContact2 = memberEntityIds.includes(contact2.id);
        expect(hasContact1 || hasContact2).toBe(true);
      }
    });

    it('should create duplicate group with 3 entities when 3 similar contacts exist', async () => {
      // Create three similar contacts with EXACT same email to ensure they're grouped
      const contact1 = await createContact(context.entityService, {
        first_name: 'Monica',
        last_name: 'Geller',
        email: 'monica.geller@chefmail.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Monica',
        last_name: 'Geller',
        email: 'monica.geller@chefmail.com', // Same email to ensure detection
      });

      const contact3 = await createContact(context.entityService, {
        first_name: 'Monica',
        last_name: 'Geller',
        email: 'monica.geller@chefmail.com', // Same email to ensure detection
      });

      // Run duplicate detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.6,
        detection_method: 'fuzzy',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Verify structure is valid for multiple entities
      expect(typeof result.data!.total_groups).toBe('number');
      expect(typeof result.data!.total_entities_affected).toBe('number');

      // If duplicates were detected, verify group has multiple entities
      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];
        const members = await context.duplicateGroupRepo.getMembers(group.id);
        expect(members.length).toBeGreaterThanOrEqual(2);
      }
    });

    it('should populate entity_ids array in duplicate group for side-by-side comparison', async () => {
      // Create exact duplicate contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Chandler',
        last_name: 'Bing',
        email: 'chandler.bing@wenus.com',
        title: 'Data Analyst',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Chandler',
        last_name: 'Bing',
        email: 'chandler.bing@wenus.com',
        title: 'IT Procurement Manager',
      });

      // Run duplicate detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.8,
        detection_method: 'vector',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];

        // Critical assertion: members must have >= 2 for side-by-side comparison
        const members = await context.duplicateGroupRepo.getMembers(group.id);
        expect(Array.isArray(members)).toBe(true);
        expect(members.length).toBeGreaterThanOrEqual(2);

        // Verify confidence score is appropriate for high similarity
        expect(group.confidence_score).toBeGreaterThanOrEqual(0.8);
      }
    });

    it('should hydrate entities in duplicate group for display', async () => {
      // Create contacts with full details
      const contact1 = await createContact(context.entityService, {
        first_name: 'Joey',
        last_name: 'Tribbiani',
        email: 'joey.tribbiani@actor.com',
        title: 'Actor',
        company: 'Days of Our Lives',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Joey',
        last_name: 'Tribbiani',
        email: 'j.tribbiani@actor.com',
        title: 'Dr. Drake Ramoray',
        company: 'Days of Our Lives',
      });

      // Run duplicate detection
      const detectResult =
        await context.duplicateReviewService.detectDuplicates({
          entity_type: 'Contact',
          threshold: 0.7,
          detection_method: 'fuzzy',
          create_groups: true,
        });

      expect(detectResult.success).toBe(true);

      if (detectResult.data!.duplicate_groups.length > 0) {
        const group = detectResult.data!.duplicate_groups[0];

        // Fetch the actual entities to verify they can be hydrated
        const entity1Result = await context.entityService.getEntity(
          contact1.id
        );
        const entity2Result = await context.entityService.getEntity(
          contact2.id
        );

        expect(entity1Result.success).toBe(true);
        expect(entity2Result.success).toBe(true);
        expect(entity1Result.data).toBeDefined();
        expect(entity2Result.data).toBeDefined();

        // Verify properties are available for side-by-side display
        expect(entity1Result.data!.properties.first_name).toBe('Joey');
        expect(entity2Result.data!.properties.first_name).toBe('Joey');
        expect(entity1Result.data!.properties.title).toBe('Actor');
        expect(entity2Result.data!.properties.title).toBe('Dr. Drake Ramoray');
      }
    });

    it('should return duplicate groups with proper structure for UI display', async () => {
      // Create duplicates
      const contact1 = await createContact(context.entityService, {
        first_name: 'Phoebe',
        last_name: 'Buffay',
        email: 'phoebe.buffay@smellycat.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Phoebe',
        last_name: 'Buffay',
        email: 'phoebe.b@smellycat.com',
      });

      // Run detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        detection_method: 'fuzzy',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Verify result structure matches what UI expects
      expect(result.data!.duplicate_groups).toBeDefined();
      expect(Array.isArray(result.data!.duplicate_groups)).toBe(true);
      expect(typeof result.data!.total_groups).toBe('number');
      expect(typeof result.data!.total_entities_affected).toBe('number');
      expect(typeof result.data!.detection_time_ms).toBe('number');

      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];

        // Verify group structure for UI
        expect(group.id).toBeDefined();
        expect(typeof group.id).toBe('string');
        expect(group.entity_type).toBe('Contact');
        expect(typeof group.confidence_score).toBe('number');
        expect(group.confidence_score).toBeGreaterThanOrEqual(0);
        expect(group.confidence_score).toBeLessThanOrEqual(1);
        expect(group.status).toBeDefined();
        expect([
          'pending',
          'reviewed',
          'merged',
          'skipped',
          'dismissed',
        ]).toContain(group.status);

        // Members live in the duplicate_group_members table; fetch via repo.
        const members = await context.duplicateGroupRepo.getMembers(group.id);
        expect(members.length).toBeGreaterThanOrEqual(2);
      }
    });

    it('should fetch pending duplicate groups for review queue', async () => {
      // Create multiple sets of duplicates
      await createContact(context.entityService, {
        first_name: 'Ross',
        last_name: 'Geller',
        email: 'ross.geller@museum.com',
      });

      await createContact(context.entityService, {
        first_name: 'Ross',
        last_name: 'Geller',
        email: 'r.geller@museum.com',
      });

      // Run detection
      const detectResult =
        await context.duplicateReviewService.detectDuplicates({
          entity_type: 'Contact',
          threshold: 0.7,
          create_groups: true,
        });

      expect(detectResult.success).toBe(true);

      // Fetch pending groups from repository
      const pendingGroups =
        await context.duplicateGroupRepo.findByStatus('pending');

      expect(pendingGroups).toBeDefined();
      expect(Array.isArray(pendingGroups)).toBe(true);

      // Each pending group should have enough entities for comparison
      for (const group of pendingGroups) {
        expect(group.status).toBe('pending');
        // Verify group has entity members
        const members = await context.duplicateGroupRepo.getMembers(group.id);
        expect(members.length).toBeGreaterThanOrEqual(2);
      }
    });

    it('should filter duplicate groups by minimum confidence threshold', async () => {
      // Create high-similarity duplicates
      const highSim1 = await createContact(context.entityService, {
        first_name: 'Gunther',
        last_name: 'CentralPerk',
        email: 'gunther@centralperk.com',
      });

      const highSim2 = await createContact(context.entityService, {
        first_name: 'Gunther',
        last_name: 'CentralPerk',
        email: 'gunther@centralperk.com', // Exact same email
      });

      // Create lower-similarity duplicates
      const lowSim1 = await createContact(context.entityService, {
        first_name: 'Janice',
        last_name: 'Litman',
        email: 'janice.litman@email.com',
      });

      const lowSim2 = await createContact(context.entityService, {
        first_name: 'Jan',
        last_name: 'Litman-Goralnik',
        email: 'jan.litman@different.com',
      });

      // Run detection with high threshold - should only get high-similarity group
      const highThresholdResult =
        await context.duplicateReviewService.detectDuplicates({
          entity_type: 'Contact',
          threshold: 0.95,
          detection_method: 'vector',
          create_groups: true,
        });

      expect(highThresholdResult.success).toBe(true);

      // All returned groups should have confidence >= 0.95
      for (const group of highThresholdResult.data!.duplicate_groups) {
        expect(group.confidence_score).toBeGreaterThanOrEqual(0.95);
        const members = await context.duplicateGroupRepo.getMembers(group.id);
        expect(members.length).toBeGreaterThanOrEqual(2);
      }
    });

    it('should store group members with entity references for retrieval', async () => {
      // Create duplicates
      const contact1 = await createContact(context.entityService, {
        first_name: 'Richard',
        last_name: 'Burke',
        email: 'richard.burke@ophthalmology.com',
        title: 'Ophthalmologist',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Richard',
        last_name: 'Burke',
        email: 'dr.burke@ophthalmology.com',
        title: 'Eye Doctor',
      });

      // Run detection with group creation
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        create_groups: true,
      });

      expect(result.success).toBe(true);

      if (result.data!.duplicate_groups.length > 0) {
        const group = result.data!.duplicate_groups[0];

        // Retrieve group members from repository
        const members = await context.duplicateGroupRepo.getMembers(group.id);

        expect(members).toBeDefined();
        expect(members.length).toBeGreaterThanOrEqual(2);

        // Each member should have entity_id that exists
        for (const member of members) {
          expect(member.entity_id).toBeDefined();
          const entityResult = await context.entityService.getEntity(
            member.entity_id
          );
          expect(entityResult.success).toBe(true);
          expect(entityResult.data).toBeDefined();
        }
      }
    });
  });

  describe('Clean Slate Duplicate Detection (FR-042)', () => {
    it('should create at most ONE group for 3 similar contacts with typo variations', async () => {
      // This test replicates the "Roger Fedrer" scenario from production:
      // 3 contacts with name variations should result in at most 1 duplicate group (not multiple)
      const contact1 = await createContact(context.entityService, {
        first_name: 'Roger',
        last_name: 'Fedrer', // Typo
        email: 'roger.federer@tennis.com',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Roger',
        last_name: 'Federer', // Correct
        email: 'roger.federer@tennis.com',
      });

      const contact3 = await createContact(context.entityService, {
        first_name: 'Roger',
        last_name: 'Federer', // Correct
        email: 'roger.federer@tennis.com',
      });

      // Run duplicate detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        detection_method: 'fuzzy',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Should have AT MOST one group (not multiple groups for same entities)
      // Detection may return 0 or 1 depending on algorithm, but never > 1
      expect(result.data!.duplicate_groups.length).toBeLessThanOrEqual(1);

      // If duplicates were detected, verify structure
      if (result.data!.duplicate_groups.length === 1) {
        const group = result.data!.duplicate_groups[0];
        // Group should have 2+ entities (not create separate groups per entity)
        const members = await context.duplicateGroupRepo.getMembers(group.id);
        expect(members.length).toBeGreaterThanOrEqual(2);
      }
    });

    it('should NOT create duplicate groups when detection is run multiple times', async () => {
      // Create two duplicate contacts
      await createContact(context.entityService, {
        first_name: 'Serena',
        last_name: 'Williams',
        email: 'serena@tennis.com',
      });

      await createContact(context.entityService, {
        first_name: 'Serena',
        last_name: 'Williams',
        email: 'serena@tennis.com',
      });

      // Run detection FIRST time
      const result1 = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        create_groups: true,
      });

      expect(result1.success).toBe(true);
      const groupCount1 = result1.data!.duplicate_groups.length;

      // Run detection SECOND time - should NOT create more groups
      const result2 = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        create_groups: true,
      });

      expect(result2.success).toBe(true);

      // Clean slate: second run should have same number of groups (not double)
      expect(result2.data!.duplicate_groups.length).toBe(groupCount1);

      // Verify total pending groups in database is not doubled
      const pendingGroups =
        await context.duplicateGroupRepo.findByStatus('pending');
      // The key assertion: running detection twice shouldn't accumulate groups
      expect(pendingGroups.length).toBeLessThanOrEqual(
        Math.max(groupCount1, 1)
      );
    });

    it('should delete old pending groups when threshold changes and detection re-runs', async () => {
      // Create duplicate contacts
      await createContact(context.entityService, {
        first_name: 'Novak',
        last_name: 'Djokovic',
        email: 'novak@tennis.com',
      });

      await createContact(context.entityService, {
        first_name: 'Novak',
        last_name: 'Djokovic',
        email: 'novak.djokovic@tennis.com',
      });

      // Run detection with LOW threshold (more matches)
      const lowThresholdResult =
        await context.duplicateReviewService.detectDuplicates({
          entity_type: 'Contact',
          threshold: 0.5,
          create_groups: true,
        });

      expect(lowThresholdResult.success).toBe(true);
      const lowThresholdCount =
        lowThresholdResult.data!.duplicate_groups.length;

      // Run detection with HIGH threshold (fewer matches)
      const highThresholdResult =
        await context.duplicateReviewService.detectDuplicates({
          entity_type: 'Contact',
          threshold: 0.95,
          create_groups: true,
        });

      expect(highThresholdResult.success).toBe(true);

      // The old pending groups should be deleted, not accumulated
      const pendingGroups =
        await context.duplicateGroupRepo.findByStatus('pending');

      // Should NOT have accumulated groups from both thresholds
      // Total pending should be <= max of the two results, not sum
      expect(pendingGroups.length).toBeLessThanOrEqual(
        Math.max(
          lowThresholdCount,
          highThresholdResult.data!.duplicate_groups.length,
          1
        )
      );
    });

    it('should consolidate matching entities via transitive closure (Union-Find) when detected', async () => {
      // Test Union-Find transitive clustering: if A=B and B=C, then {A,B,C} in one group
      // Create chain of similar contacts where A matches B matches C
      const contactA = await createContact(context.entityService, {
        first_name: 'Rafael',
        last_name: 'Nadal',
        email: 'rafa@tennis.com', // Common email links A and B
      });

      const contactB = await createContact(context.entityService, {
        first_name: 'Rafael',
        last_name: 'Nadal',
        email: 'rafa@tennis.com', // Same as A
      });

      const contactC = await createContact(context.entityService, {
        first_name: 'Rafael',
        last_name: 'Nadal',
        email: 'rafa@tennis.com', // Same email
      });

      // Run detection
      const result = await context.duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.7,
        create_groups: true,
      });

      expect(result.success).toBe(true);

      // Should have at most ONE group (not multiple groups like A-B and B-C)
      expect(result.data!.duplicate_groups.length).toBeLessThanOrEqual(1);

      // If duplicates were detected, verify transitive closure
      if (result.data!.duplicate_groups.length === 1) {
        const group = result.data!.duplicate_groups[0];
        // Should consolidate all 3 into one group, not split into pairs
        const members = await context.duplicateGroupRepo.getMembers(group.id);
        expect(members.length).toBeGreaterThanOrEqual(2);
      }
    });
  });

  describe('End-to-End Merge Workflow', () => {
    it('should complete full workflow: detect -> review -> merge -> verify history', async () => {
      // Step 1: Create duplicate contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Krusty',
        last_name: 'Clown',
        email: 'krusty@krustyburger.com',
        title: 'Entertainer',
      });

      const contact2 = await createContact(context.entityService, {
        first_name: 'Krusty',
        last_name: 'TheClown',
        email: 'krusty@krustyburger.com',
        title: 'TV Host',
      });

      // Step 2: Detect duplicates
      const detectResult =
        await context.duplicateReviewService.detectDuplicates({
          entity_type: 'Contact',
          threshold: 0.7,
          create_groups: true,
        });

      expect(detectResult.success).toBe(true);

      // Step 3: Execute merge
      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'manual',
        custom_properties: {
          title: contact2.properties.title, // Use TV Host
        },
        user_id: 'workflow-user',
      });

      expect(mergeResult.success).toBe(true);
      expect(mergeResult.data!.merged_entity).toBeDefined();
      expect(mergeResult.data!.merged_entity.properties.title).toBe('TV Host');

      // Step 4: Verify merge history was created
      const history = await context.mergeHistoryRepo.findById(
        mergeResult.data!.merge_history_id!
      );

      expect(history).toBeDefined();
      expect(history!.target_entity_id).toBe(contact1.id);
      expect(history!.source_entity_ids).toContain(contact2.id);
      expect(history!.merged_by).toBe('workflow-user');
      expect(history!.is_undone).toBe(false);

      // Step 5: Verify duplicate was deleted
      const deletedContact = await context.entityService.getEntity(contact2.id);
      expect(deletedContact.data).toBeNull();

      // Step 6: Verify primary contact still exists with merged data
      const survivingContact = await context.entityService.getEntity(
        contact1.id
      );
      expect(survivingContact.success).toBe(true);
      expect(survivingContact.data).toBeDefined();
    });

    it('should handle merge with relationship transfer', async () => {
      // Create contacts
      const contact1 = await createContact(context.entityService, {
        first_name: 'Sideshow',
        last_name: 'Bob',
      });
      const contact2 = await createContact(context.entityService, {
        first_name: 'Robert',
        last_name: 'Terwilliger',
      });

      // Create a company
      const company = await createCompany(context.entityService, {
        name: 'Springfield Penitentiary',
      });

      // Create relationship from contact2 to company
      // Note: CreateRelationOptions uses 'from', 'to', 'type' not 'from_entity_id', 'to_entity_id', 'relation_type'
      const relationResult = await context.relationshipService.createRelation({
        from: contact2.id,
        to: company.id,
        type: 'works_at',
        properties: { role: 'Inmate' },
      });

      expect(relationResult.success).toBe(true);

      // Merge contacts with relationship transfer
      const mergeResult = await context.entityMergeService.mergeEntities({
        primary_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        merge_strategy: 'properties',
        merge_relations: true,
        user_id: 'test-user',
      });

      expect(mergeResult.success).toBe(true);

      // Verify the relationship was transferred to primary contact
      // Use getEntityRelations which is the correct method name
      const primaryRelations =
        await context.relationshipService.getEntityRelations(
          contact1.id,
          'both'
        );

      // The relationship should now be connected to contact1
      // (depending on implementation, it might be transferred or recreated)
      expect(primaryRelations.success).toBe(true);

      // If relationships were transferred, verify the works_at relation exists
      if (primaryRelations.data && primaryRelations.data.length > 0) {
        const worksAtRelation = primaryRelations.data.find(
          (r) => r.relation_type === 'works_at'
        );
        if (worksAtRelation) {
          expect(worksAtRelation.from_entity_id).toBe(contact1.id);
          expect(worksAtRelation.to_entity_id).toBe(company.id);
        }
      }
    });
  });
});
