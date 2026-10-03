/**
 * Merge Field Selection Integration Tests
 *
 * TDD-style integration tests that verify the complete merge workflow
 * with explicit field selections for N-way contact merging.
 *
 * @module tests/integration/merge-field-selection
 */

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports to use real database
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import {
  createTestDatabaseService,
  cleanTestDatabase,
} from '../helpers/test-database';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../helpers/facade-factory';
import type { DatabaseService } from '../../src/types/services';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';
import { EntityMergeService } from '../../src/services/kg/workflows/EntityMergeService';
import { DeduplicationService } from '../../src/services/kg/workflows/deduplication/DeduplicationService';
import { MergeHistoryRepository } from '../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../src/repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../src/repositories/FieldProvenanceRepository';
import type { IDatabaseAccess } from '../../src/types/IDatabaseAccess';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import type { Entity } from '../../src/types/kg';
import type { MergeWithFieldSelectionsRequest } from '../../src/types/merge';

/**
 * Test context with all required services
 */
interface TestContext {
  dbService: DatabaseService;
  entityService: EntityServiceFacade;
  relationshipService: RelationshipServiceFacade;
  searchService: SearchServiceFacade;
  entityMergeService: EntityMergeService;
  mergeHistoryRepo: MergeHistoryRepository;
  snapshotRepo: ContactSnapshotRepository;
  transactionManager: TransactionManager;
}

/**
 * Initialize test database schema with required tables
 */
function initializeSchema(db: Database.Database): void {
  // Create merge_history table
  db.exec(`
    CREATE TABLE IF NOT EXISTS merge_history (
      id TEXT PRIMARY KEY,
      target_entity_id TEXT NOT NULL,
      source_entity_ids TEXT NOT NULL, -- JSON array
      merge_strategy TEXT NOT NULL,
      merged_properties TEXT, -- JSON
      status TEXT DEFAULT 'completed',
      performed_by TEXT,
      performed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      undone_at DATETIME,
      undone_by TEXT,
      undo_reason TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Create contact_snapshots table
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_snapshots (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      merge_history_id TEXT,
      snapshot_type TEXT NOT NULL CHECK(snapshot_type IN ('pre_merge', 'pre_update', 'pre_delete')),
      entity_data TEXT NOT NULL, -- JSON
      relations_data TEXT, -- JSON
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Field provenance table for EntityMergeService (Story 39.1).
  // Mirrors src/database/migrations/20260514000000-create-entity-field-provenance.ts.
  db.exec(`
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

/**
 * Create a test contact entity
 */
async function createTestContact(
  entityService: EntityServiceFacade,
  data: {
    first_name: string;
    last_name: string;
    company_id?: string;
    linkedin_url?: string;
    job_title?: string;
    headline?: string;
  }
): Promise<Entity> {
  const result = await entityService.createEntity({
    type: 'Contact',
    name: `${data.first_name} ${data.last_name}`,
    data: {
      first_name: data.first_name,
      last_name: data.last_name,
      company_id: data.company_id || null,
      ...(data.linkedin_url ? { linkedin_url: data.linkedin_url } : {}),
      ...(data.job_title ? { job_title: data.job_title } : {}),
      ...(data.headline ? { headline: data.headline } : {}),
    },
  });
  if (!result.data) {
    throw new Error(`Failed to create contact: ${result.error}`);
  }
  return result.data;
}

/**
 * Create a test email entity and link to contact
 */
async function createTestEmail(
  entityService: EntityServiceFacade,
  relationshipService: RelationshipServiceFacade,
  contactId: string,
  email: string,
  type: string = 'work'
): Promise<string> {
  // Create email entity
  const emailResult = await entityService.createEntity({
    type: 'Email',
    name: email,
    data: { address: email, type },
  });
  if (!emailResult.data) {
    throw new Error(`Failed to create email: ${emailResult.error}`);
  }

  // Create relation from contact to email
  await relationshipService.createRelation({
    from: contactId,
    to: emailResult.data.id,
    type: 'has_email',
    properties: { value: email, type, is_primary: false },
  });

  return emailResult.data.id;
}

/**
 * Create a test phone entity and link to contact
 */
async function createTestPhone(
  entityService: EntityServiceFacade,
  relationshipService: RelationshipServiceFacade,
  contactId: string,
  phone: string,
  type: string = 'mobile'
): Promise<string> {
  // Create phone entity
  const phoneResult = await entityService.createEntity({
    type: 'Phone',
    name: phone,
    data: { number: phone, type },
  });
  if (!phoneResult.data) {
    throw new Error(`Failed to create phone: ${phoneResult.error}`);
  }

  // Create relation from contact to phone
  await relationshipService.createRelation({
    from: contactId,
    to: phoneResult.data.id,
    type: 'has_phone',
    properties: { value: phone, type, is_primary: false },
  });

  return phoneResult.data.id;
}

/**
 * Create a test meeting ID entity and link to contact
 */
async function createTestMeetingId(
  entityService: EntityServiceFacade,
  relationshipService: RelationshipServiceFacade,
  contactId: string,
  meetingId: string,
  platform: string
): Promise<string> {
  const meetingResult = await entityService.createEntity({
    type: 'MeetingID',
    name: meetingId,
    data: { meeting_id: meetingId, platform },
  });
  if (!meetingResult.data) {
    throw new Error(`Failed to create meeting ID: ${meetingResult.error}`);
  }

  await relationshipService.createRelation({
    from: contactId,
    to: meetingResult.data.id,
    type: 'has_meeting_id',
    properties: { value: meetingId, platform, is_primary: false },
  });

  return meetingResult.data.id;
}

describe('Merge Field Selection Integration', () => {
  let ctx: TestContext;
  let dbService: DatabaseService;

  beforeEach(async () => {
    // Create DatabaseService with full schema
    dbService = createTestDatabaseService();
    const rawDb = dbService.db;

    // Initialize merge-specific tables
    initializeSchema(rawDb);

    // Create services using raw db (facade-factory expects raw Database)
    const entityService = createEntityServiceFacade(rawDb);
    const relationshipService = createRelationshipServiceFacade(rawDb);
    const searchService = createSearchServiceFacade(rawDb);
    const transactionManager = new TransactionManager(dbService);
    const mergeHistoryRepo = new MergeHistoryRepository(dbService);
    const snapshotRepo = new ContactSnapshotRepository(dbService);
    // FieldProvenanceRepository calls `db.prepare(...)` directly; the basic
    // `createDatabaseWrapper(db)` doesn't expose `prepare`, so we pass the
    // raw better-sqlite3 instance which provides it natively. Without this
    // dependency every merge fails at `upsertBatch` on an undefined repo.
    const fieldProvenanceRepo = new FieldProvenanceRepository(
      rawDb as unknown as IDatabaseAccess
    );
    const deduplicationService = new DeduplicationService(dbService);
    await deduplicationService.initialize();

    // Create entity merge service with dependencies
    const entityMergeService = new EntityMergeService(dbService, {
      entityService,
      relationshipService,
      transactionManager,
      mergeHistoryRepo,
      snapshotRepo,
      fieldProvenanceRepo,
      deduplicationService,
    });

    await entityMergeService.initialize();

    ctx = {
      dbService,
      entityService,
      relationshipService,
      searchService,
      entityMergeService,
      mergeHistoryRepo,
      snapshotRepo,
      transactionManager,
    };
  });

  afterEach(async () => {
    if (dbService) {
      await dbService.shutdown();
    }
  });

  describe('mergeWithFieldSelections', () => {
    it('should merge 2 contacts with different names and select correct name', async () => {
      // Create two contacts with different names
      const contact1 = await createTestContact(ctx.entityService, {
        first_name: 'John',
        last_name: 'Doe',
      });
      const contact2 = await createTestContact(ctx.entityService, {
        first_name: 'Johnny',
        last_name: 'Doe',
      });

      const request: MergeWithFieldSelectionsRequest = {
        duplicate_group_id: 'test-group-1',
        representative_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        field_selections: {
          first_name: 'Johnny', // Select name from contact2
          last_name: 'Doe',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      };

      const result =
        await ctx.entityMergeService.mergeWithFieldSelections(request);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.merged_entity_id).toBe(contact1.id);
      expect(result.data!.deleted_entity_count).toBe(1);

      // Verify representative has selected name
      const mergedContact = await ctx.entityService.getEntity(contact1.id);
      expect(mergedContact.data?.properties?.first_name).toBe('Johnny');
      expect(mergedContact.data?.properties?.last_name).toBe('Doe');
    });

    it('should preserve representative ID after merge', async () => {
      const contact1 = await createTestContact(ctx.entityService, {
        first_name: 'Alice',
        last_name: 'Smith',
      });
      const contact2 = await createTestContact(ctx.entityService, {
        first_name: 'Alice',
        last_name: 'Smithson',
      });

      const originalId = contact1.id;

      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-2',
        representative_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        field_selections: {
          first_name: 'Alice',
          last_name: 'Smith',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data!.merged_entity_id).toBe(originalId);

      // Verify entity still exists with same ID
      const entity = await ctx.entityService.getEntity(originalId);
      expect(entity.data).toBeDefined();
      expect(entity.data!.id).toBe(originalId);
    });

    it('should delete duplicate contacts after merge', async () => {
      const contact1 = await createTestContact(ctx.entityService, {
        first_name: 'Bob',
        last_name: 'Jones',
      });
      const contact2 = await createTestContact(ctx.entityService, {
        first_name: 'Bob',
        last_name: 'Jones',
      });
      const contact3 = await createTestContact(ctx.entityService, {
        first_name: 'Robert',
        last_name: 'Jones',
      });

      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-3',
        representative_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id, contact3.id],
        field_selections: {
          first_name: 'Bob',
          last_name: 'Jones',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data!.deleted_entity_count).toBe(2);

      // Verify duplicates are deleted (is_current = 0)
      const dup2 = await ctx.entityService.getEntity(contact2.id);
      const dup3 = await ctx.entityService.getEntity(contact3.id);

      // Deleted entities should not be returned (or have is_current = 0)
      expect(dup2.data).toBeNull();
      expect(dup3.data).toBeNull();
    });

    it('should transfer selected emails and delete non-selected', async () => {
      const contact1 = await createTestContact(ctx.entityService, {
        first_name: 'Jane',
        last_name: 'Doe',
      });
      const contact2 = await createTestContact(ctx.entityService, {
        first_name: 'Jane',
        last_name: 'Doe',
      });

      // Create emails for both contacts
      const email1 = await createTestEmail(
        ctx.entityService,
        ctx.relationshipService,
        contact1.id,
        'jane.work@example.com',
        'work'
      );
      const email2 = await createTestEmail(
        ctx.entityService,
        ctx.relationshipService,
        contact2.id,
        'jane.personal@example.com',
        'personal'
      );

      // Only select email1, email2 should be deleted
      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-4',
        representative_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        field_selections: {
          first_name: 'Jane',
          last_name: 'Doe',
          company_id: null,
          selected_email_ids: [email1], // Only select the first email
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data!.deleted_relation_count).toBeGreaterThanOrEqual(1);
    });

    it('should create merge history record for undo capability', async () => {
      const contact1 = await createTestContact(ctx.entityService, {
        first_name: 'Tom',
        last_name: 'Wilson',
      });
      const contact2 = await createTestContact(ctx.entityService, {
        first_name: 'Thomas',
        last_name: 'Wilson',
      });

      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-5',
        representative_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        field_selections: {
          first_name: 'Tom',
          last_name: 'Wilson',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      expect(result.data!.merge_history_id).toBeDefined();
      expect(result.data!.merge_history_id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      );
    });

    it('should handle merge with 0 emails selected - contact has no emails', async () => {
      const contact1 = await createTestContact(ctx.entityService, {
        first_name: 'Sam',
        last_name: 'Brown',
      });
      const contact2 = await createTestContact(ctx.entityService, {
        first_name: 'Samuel',
        last_name: 'Brown',
      });

      // Create emails for contact2
      await createTestEmail(
        ctx.entityService,
        ctx.relationshipService,
        contact2.id,
        'sam@example.com',
        'work'
      );

      // Don't select any emails - they should all be deleted
      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-6',
        representative_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id],
        field_selections: {
          first_name: 'Sam',
          last_name: 'Brown',
          company_id: null,
          selected_email_ids: [], // No emails selected
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);
      // The email relation should be deleted
      expect(result.data!.deleted_relation_count).toBeGreaterThanOrEqual(1);
    });

    it('should merge 3 contacts with overlapping phones correctly', async () => {
      const contact1 = await createTestContact(ctx.entityService, {
        first_name: 'Mike',
        last_name: 'Johnson',
      });
      const contact2 = await createTestContact(ctx.entityService, {
        first_name: 'Michael',
        last_name: 'Johnson',
      });
      const contact3 = await createTestContact(ctx.entityService, {
        first_name: 'Mike',
        last_name: 'J',
      });

      // Create phones for each contact
      const phone1 = await createTestPhone(
        ctx.entityService,
        ctx.relationshipService,
        contact1.id,
        '+1111111111',
        'mobile'
      );
      const phone2 = await createTestPhone(
        ctx.entityService,
        ctx.relationshipService,
        contact2.id,
        '+2222222222',
        'work'
      );
      const phone3 = await createTestPhone(
        ctx.entityService,
        ctx.relationshipService,
        contact3.id,
        '+3333333333',
        'home'
      );

      // Only select phone1 and phone2
      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-7',
        representative_entity_id: contact1.id,
        duplicate_entity_ids: [contact2.id, contact3.id],
        field_selections: {
          first_name: 'Mike',
          last_name: 'Johnson',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [phone1, phone2], // Select 2 of 3 phones
        },
      });

      expect(result.success).toBe(true);
      expect(result.data!.deleted_entity_count).toBe(2);
      // phone3 should be deleted
      expect(result.data!.deleted_relation_count).toBeGreaterThanOrEqual(1);
    });

    it('transfers only selected meeting IDs through the merge workflow', async () => {
      const representative = await createTestContact(ctx.entityService, {
        first_name: 'Grace',
        last_name: 'Hopper',
      });
      const duplicate = await createTestContact(ctx.entityService, {
        first_name: 'Grace',
        last_name: 'Murray Hopper',
      });
      const selectedMeetingId = await createTestMeetingId(
        ctx.entityService,
        ctx.relationshipService,
        duplicate.id,
        'zoom-selected',
        'zoom'
      );
      const discardedMeetingId = await createTestMeetingId(
        ctx.entityService,
        ctx.relationshipService,
        duplicate.id,
        'teams-discarded',
        'teams'
      );

      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-meeting-ids',
        representative_entity_id: representative.id,
        duplicate_entity_ids: [duplicate.id],
        field_selections: {
          first_name: 'Grace',
          last_name: 'Hopper',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
          selected_meeting_ids: [selectedMeetingId],
        },
      });

      expect(result.success).toBe(true);

      const remaining = await ctx.relationshipService.getEntityRelations(
        representative.id,
        'outgoing'
      );
      expect(remaining.success).toBe(true);
      const meetingRelations =
        remaining.data?.filter(
          (relation) => relation.relation_type === 'has_meeting_id'
        ) ?? [];
      expect(meetingRelations).toEqual([
        expect.objectContaining({
          from_entity_id: representative.id,
          to_entity_id: selectedMeetingId,
          properties: expect.objectContaining({
            value: 'zoom-selected',
            platform: 'zoom',
          }),
        }),
      ]);
      expect(
        meetingRelations.some(
          (relation) => relation.to_entity_id === discardedMeetingId
        )
      ).toBe(false);
    });

    it('transfers notes that field selection does not list', async () => {
      const representative = await createTestContact(ctx.entityService, {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      const duplicate = await createTestContact(ctx.entityService, {
        first_name: 'Ada',
        last_name: 'King',
      });

      const noteResult = await ctx.entityService.createEntity({
        type: 'Note',
        name: 'Met at a talk',
        data: { content: 'Discussed analytical engines' },
      });
      expect(noteResult.data).toBeDefined();
      await ctx.relationshipService.createRelation({
        from: duplicate.id,
        to: noteResult.data!.id,
        type: 'has_note',
      });

      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-notes',
        representative_entity_id: representative.id,
        duplicate_entity_ids: [duplicate.id],
        field_selections: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);

      const remaining = await ctx.relationshipService.getEntityRelations(
        representative.id,
        'outgoing'
      );
      expect(remaining.success).toBe(true);
      expect(
        remaining.data?.some(
          (rel) =>
            rel.relation_type === 'has_note' &&
            rel.to_entity_id === noteResult.data!.id
        )
      ).toBe(true);
    });

    it('preserves incoming contact relations when the duplicate is deleted', async () => {
      const representative = await createTestContact(ctx.entityService, {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      const duplicate = await createTestContact(ctx.entityService, {
        first_name: 'Ada',
        last_name: 'King',
      });
      const referrer = await createTestContact(ctx.entityService, {
        first_name: 'Charles',
        last_name: 'Babbage',
      });

      const relationResult = await ctx.relationshipService.createRelation({
        from: referrer.id,
        to: duplicate.id,
        type: 'knows',
        properties: { context: 'Analytical Engine collaboration' },
      });
      expect(relationResult.data).toBeDefined();

      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-incoming-relation',
        representative_entity_id: representative.id,
        duplicate_entity_ids: [duplicate.id],
        field_selections: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);

      const incoming = await ctx.relationshipService.getEntityRelations(
        representative.id,
        'incoming'
      );
      expect(incoming.success).toBe(true);
      expect(incoming.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            from_entity_id: referrer.id,
            to_entity_id: representative.id,
            relation_type: 'knows',
            properties: expect.objectContaining({
              context: 'Analytical Engine collaboration',
            }),
          }),
        ])
      );
    });

    it('keeps duplicate-only profile fields the N-way UI cannot select', async () => {
      const representative = await createTestContact(ctx.entityService, {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      const duplicate = await createTestContact(ctx.entityService, {
        first_name: 'Ada',
        last_name: 'King',
        linkedin_url: 'https://linkedin.com/in/ada',
        job_title: 'Analyst',
        headline: 'Analytical Engine',
      });

      const result = await ctx.entityMergeService.mergeWithFieldSelections({
        duplicate_group_id: 'test-group-scalars',
        representative_entity_id: representative.id,
        duplicate_entity_ids: [duplicate.id],
        field_selections: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          company_id: null,
          selected_email_ids: [],
          selected_phone_ids: [],
        },
      });

      expect(result.success).toBe(true);

      const merged = await ctx.entityService.getEntity(representative.id);
      expect(merged.data?.properties?.first_name).toBe('Ada');
      expect(merged.data?.properties?.last_name).toBe('Lovelace');
      expect(merged.data?.properties?.linkedin_url).toBe(
        'https://linkedin.com/in/ada'
      );
      expect(merged.data?.properties?.job_title).toBe('Analyst');
      expect(merged.data?.properties?.headline).toBe('Analytical Engine');
    });
  });
});
