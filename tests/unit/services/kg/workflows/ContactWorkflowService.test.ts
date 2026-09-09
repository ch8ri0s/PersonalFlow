/**
 * ContactWorkflowService Unit Tests
 *
 * Tests for contact creation workflow covering the recent bug fix where
 * emails[] and phones[] arrays weren't being saved to the database.
 *
 * Uses real SQLite database (`:memory:`) for authentic integration testing.
 *
 * Bug Fixed: contact_data.emails and contact_data.phones are now properly
 * passed to EntityService.createEntity() in ContactWorkflowService.
 */

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports to use real database
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../../../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../../../../src/services/kg/workflows/ContactRelationService';
import { EntityServiceFacade as EntityService } from '../../../../../src/services/kg/EntityServiceFacade';
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../../../../src/services/kg/crud';
import { EntityBatchService } from '../../../../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../../../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../../../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../../../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../../../../src/services/kg/validation/EntityValidationService';
import { EntityRepository } from '../../../../../src/repositories/EntityRepository';
import { RelationshipServiceFacade as RelationshipService } from '../../../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import { createTransactionEnabledDatabaseWrapper } from '../../../../helpers/facade-factory';
import { KG_SCHEMA } from '../../../../setup/testSchema';
import type { DatabaseService } from '../../../../../src/types/services';

describe.sequential('ContactWorkflowService - Contact Creation Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let contactRelationService: ContactRelationService;
  let workflowService: ContactWorkflowService;
  let mockOpikService: any;

  // Helper to initialize a fresh database and services
  async function setupDatabase() {
    // Create NEW in-memory database for each test
    db = new Database(':memory:');

    // CRITICAL: Enable foreign keys BEFORE creating schema
    db.exec('PRAGMA foreign_keys = ON;');

    // Create schema with FK constraints
    db.exec(KG_SCHEMA);

    // Set other pragmas after schema creation
    db.pragma('journal_mode = DELETE');
    db.pragma('synchronous = OFF');

    // Create DatabaseService wrapper with nested transaction support
    // Uses shared helper from facade-factory to avoid code duplication
    dbService = createTransactionEnabledDatabaseWrapper(db) as DatabaseService;

    // Initialize Entity sub-services (order matters)
    const entityValidation = new EntityValidationService(dbService);
    const entityCache = new EntityCacheService(dbService);
    // Assign to outer transactionManager variable so it's shared across all services
    transactionManager = new TransactionManager(dbService);

    // Create specialized CRUD services
    const entityCreate = new EntityCreateService(
      dbService,
      entityValidation,
      entityCache
    );
    const entityRead = new EntityReadService(dbService, entityCache);
    const entityUpdate = new EntityUpdateService(
      dbService,
      entityValidation,
      transactionManager,
      entityCache
    );
    const entityLifecycle = new EntityLifecycleService(
      dbService,
      transactionManager,
      entityCache
    );

    // Create CRUD facade with all specialized services
    const entityCRUD = new EntityCRUDFacade(
      dbService,
      entityCreate,
      entityRead,
      entityUpdate,
      entityLifecycle
    );

    const entityBatch = new EntityBatchService(dbService);
    const entityQuery = new EntityQueryBuilder(dbService);
    const contactList = new ContactListService(dbService);

    await entityValidation.initialize();
    await entityCache.initialize();
    await entityCreate.initialize();
    await entityRead.initialize();
    await entityUpdate.initialize();
    await entityLifecycle.initialize();
    await entityCRUD.initialize();
    await entityBatch.initialize();
    await entityQuery.initialize();
    await contactList.initialize();

    // Initialize EntityServiceFacade with all sub-services
    entityService = new EntityService(
      dbService,
      entityCRUD,
      entityBatch,
      entityQuery,
      entityCache,
      contactList,
      entityValidation,
      { entityRepository: new EntityRepository(dbService) }
    );
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('US'); // Set to US for test phone numbers
    // Reuse transactionManager created at line 141 - do NOT create a new instance

    mockOpikService = {
      startTrace: vi.fn().mockResolvedValue('trace-123'),
      endTrace: vi.fn().mockResolvedValue(undefined),
      startSpan: vi.fn().mockResolvedValue('span-123'),
      endSpan: vi.fn().mockResolvedValue(undefined),
    };

    contactRelationService = new ContactRelationService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );
    await contactRelationService.initialize();

    workflowService = new ContactWorkflowService({
      db: dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService,
      opikService: mockOpikService,
    });

    await workflowService.initialize();
  }

  async function cleanupDatabase() {
    if (entityService) await entityService.shutdown();
    if (relationshipService) await relationshipService.shutdown();
    if (searchService) await searchService.shutdown();
    if (workflowService) await workflowService.shutdown();
    if (db) db.close();
  }

  /**
   * Helper to query entities by type
   * Uses DIRECT database query and manual JavaScript filtering (workaround for better-sqlite3 bug)
   */
  function getEntitiesByType(type: string): any[] {
    // Query all entities directly from database
    const allEntities = db
      .prepare('SELECT * FROM entities WHERE is_current = 1')
      .all() as any[];

    // Manual JavaScript filter (workaround for WHERE type = ? bug)
    const filteredEntities = allEntities.filter(
      (row: any) => row.type === type
    );

    // Parse properties JSON
    return filteredEntities.map((row: any) => ({
      ...row,
      properties: JSON.parse(row.properties || '{}'),
    }));
  }

  // Setup fresh database before EACH test for perfect isolation
  beforeEach(async () => {
    await setupDatabase();
  });

  // Cleanup after EACH test
  afterEach(async () => {
    await cleanupDatabase();
  });

  describe.sequential('Email Array Storage (Bug Fix Verification)', () => {
    it('should create Contact with emails array and save Email entities', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'Johnson',
          emails: [
            {
              address: 'alice.work@example.com',
              is_primary: true,
              type: 'work',
            },
            {
              address: 'alice.personal@gmail.com',
              is_primary: false,
              type: 'personal',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      console.log('=== TEST: Immediately after createContact call ===');
      console.log('TEST: result object:', result);
      console.log('TEST: result.success:', result.success);
      console.log('TEST: result.data exists:', !!result.data);
      console.log(
        'TEST: result.data.created_relations exists:',
        !!(result.data && result.data.created_relations)
      );
      console.log(
        'TEST: result.data.created_relations length:',
        result.data?.created_relations?.length
      );
      console.log(
        'TEST: result.data.created_relations:',
        JSON.stringify(result.data?.created_relations, null, 2)
      );

      if (!result.success) {
        console.error('=== FULL ERROR DETAILS ===');
        console.error('Error:', result.error);
        console.error('Data:', JSON.stringify(result.data, null, 2));
      }
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Verify emails array was saved in Contact entity properties
      expect(result.data!.contact.properties.emails).toBeDefined();
      expect(result.data!.contact.properties.emails).toHaveLength(2);

      // Verify Email entities were created in database
      console.log('=== TEST: About to call getEntitiesByType ===');
      const allEntitiesRaw = db
        .prepare('SELECT id, type, name FROM entities')
        .all();
      console.log(
        'TEST: Direct query found',
        allEntitiesRaw.length,
        'entities'
      );
      console.log(
        'TEST: Entity types:',
        allEntitiesRaw.map((e: any) => e.type)
      );

      const emailRows = getEntitiesByType('Email');
      console.log(
        'TEST: getEntitiesByType returned',
        emailRows.length,
        'Email entities'
      );

      expect(emailRows.length).toBe(2);

      // Verify email addresses
      const addresses = emailRows
        .map((entity: any) => entity.properties.address)
        .sort();
      expect(addresses).toEqual([
        'alice.personal@gmail.com',
        'alice.work@example.com',
      ]);

      // Verify has_email relations were created
      console.log(
        'TEST: result.data.created_relations:',
        result.data!.created_relations
      );
      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      console.log('TEST: emailRelations found:', emailRelations.length);
      expect(emailRelations.length).toBe(2);

      // Verify primary email relation
      const primaryRelation = emailRelations.find(
        (r) => r.properties.is_primary === true
      );
      expect(primaryRelation).toBeDefined();
    });

    it('should create Contact with single email in array format', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Smith',
          emails: [{ address: 'bob@example.com', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const emailRows = getEntitiesByType('Email');
      expect(emailRows.length).toBe(1);
      expect(emailRows[0].properties.address).toBe('bob@example.com');

      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(1);
    });

    it('should handle empty emails array gracefully', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Brown',
          emails: [],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const emailRows = getEntitiesByType('Email');
      expect(emailRows.length).toBe(0);

      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(0);
    });

    it('should reuse existing Email entity when email already exists', async () => {
      // Create existing email entity
      const existingEmail = await entityService.createEntity({
        type: 'Email',
        data: { address: 'shared@company.com', type: 'work' },
      });

      expect(existingEmail.success).toBe(true);

      // Create contact with same email
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Dave',
          last_name: 'Wilson',
          emails: [{ address: 'shared@company.com', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify only one Email entity exists
      const emailRows = getEntitiesByType('Email');
      expect(emailRows.length).toBe(1);

      // Verify relation was created to existing email
      const emailRelation = result.data!.created_relations.find(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelation).toBeDefined();
      expect(emailRelation!.to_entity_id).toBe(existingEmail.data!.id);
    });
  });

  describe.sequential('Phone Array Storage (Bug Fix Verification)', () => {
    it('should create Contact with phones array and save Phone entities', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Eve',
          last_name: 'Davis',
          phones: [
            { number: '+44 20 7946 0958', is_primary: true, type: 'mobile' }, // UK number
            { number: '+33 1 42 86 82 00', is_primary: false, type: 'work' }, // French number
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      if (!result.success) {
        console.error('Phone test failed:');
        console.error('Error:', result.error);
        console.error('Data:', JSON.stringify(result.data, null, 2));
      }

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Verify phones array was saved in Contact entity properties
      expect(result.data!.contact.properties.phones).toBeDefined();
      expect(result.data!.contact.properties.phones).toHaveLength(2);

      // Verify Phone entities were created in database
      const phoneRows = getEntitiesByType('Phone');
      expect(phoneRows.length).toBe(2);

      // Verify has_phone relations
      const phoneRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_phone'
      );
      expect(phoneRelations.length).toBe(2);

      // Verify primary phone relation
      const primaryRelation = phoneRelations.find(
        (r) => r.properties.is_primary === true
      );
      expect(primaryRelation).toBeDefined();
    });

    it('should handle empty phones array gracefully', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Frank',
          last_name: 'Miller',
          phones: [],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const phoneRows = getEntitiesByType('Phone');
      expect(phoneRows.length).toBe(0);
    });
  });

  describe.sequential('Combined Emails and Phones', () => {
    it('should create Contact with both emails and phones arrays', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Grace',
          last_name: 'Lee',
          emails: [{ address: 'grace@example.com', is_primary: true }],
          phones: [{ number: '+44 20 7123 4567', is_primary: true }], // UK number
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify both Email and Phone entities created
      const emailRows = getEntitiesByType('Email');
      const phoneRows = getEntitiesByType('Phone');

      expect(emailRows.length).toBe(1);
      expect(phoneRows.length).toBe(1);

      // Verify both relation types
      const relations = result.data!.created_relations;
      expect(relations.some((r) => r.relation_type === 'has_email')).toBe(true);
      expect(relations.some((r) => r.relation_type === 'has_phone')).toBe(true);
    });
  });

  describe.sequential('Database Verification', () => {
    it('should verify entities are persisted correctly in database', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Henry',
          last_name: 'Ford',
          emails: [{ address: 'henry@ford.com', is_primary: true }],
          phones: [{ number: '+44 20 7946 0123', is_primary: true }],
          company: 'Ford Motor Company',
          job_title: 'Founder',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Query database directly
      const contactRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.contact.id) as any;

      expect(contactRow).toBeDefined();
      expect(contactRow.type).toBe('Contact');

      const props = JSON.parse(contactRow.properties);
      expect(props.first_name).toBe('Henry');
      expect(props.last_name).toBe('Ford');
      expect(props.company).toBe('Ford Motor Company');
      expect(props.job_title).toBe('Founder');

      // Verify relations exist in database
      const relationRows = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(result.data!.contact.id) as any[];

      expect(relationRows.length).toBeGreaterThan(0);

      // Verify foreign key constraints work
      for (const relation of relationRows) {
        const toEntity = db
          .prepare('SELECT * FROM entities WHERE id = ?')
          .get(relation.to_entity_id);
        expect(toEntity).toBeDefined(); // All relations point to valid entities
      }
    });

    it('should maintain database integrity and query relations correctly', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Ivan',
          last_name: 'Petrov',
          emails: [{ address: 'ivan@example.com', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.contact).toBeDefined();

      const contactId = result.data!.contact.id;

      // Verify relations were created in the workflow
      expect(result.data!.created_relations).toBeDefined();
      expect(result.data!.created_relations.length).toBeGreaterThan(0);

      // Verify relations exist in database and are queryable
      const relationsInDb = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(contactId) as any[];
      expect(relationsInDb.length).toBeGreaterThan(0);

      // Verify contact exists and is queryable
      const contactInDb = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contactId);
      expect(contactInDb).toBeDefined();

      // Verify all entities in relations are valid (referential integrity)
      for (const relation of relationsInDb) {
        const fromEntity = db
          .prepare('SELECT * FROM entities WHERE id = ?')
          .get(relation.from_entity_id);
        const toEntity = db
          .prepare('SELECT * FROM entities WHERE id = ?')
          .get(relation.to_entity_id);

        expect(fromEntity).toBeDefined();
        expect(toEntity).toBeDefined();
        expect(fromEntity.id).toBe(contactId);
      }

      // Test data consistency: Verify properties are properly stored
      const emailRelation = relationsInDb.find(
        (r: any) => r.relation_type === 'has_email'
      );
      expect(emailRelation).toBeDefined();
      expect(emailRelation.from_entity_id).toBe(contactId);

      const emailEntity = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(emailRelation.to_entity_id) as any;
      expect(emailEntity).toBeDefined();
      expect(emailEntity.type).toBe('Email');

      const emailProps = JSON.parse(emailEntity.properties);
      expect(emailProps.address).toBe('ivan@example.com');
    });
  });

  describe.sequential('Tag and Company Relations', () => {
    it('should create Tag entities and tagged_with relations', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Julia',
          last_name: 'Roberts',
          emails: [{ address: 'julia@example.com', is_primary: true }],
          tags: ['actor', 'hollywood'],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify Tag entities created
      const tagRows = getEntitiesByType('Tag');
      expect(tagRows.length).toBe(2);

      const tagNames = tagRows
        .map((entity: any) => entity.properties.name)
        .sort();
      expect(tagNames).toEqual(['actor', 'hollywood']);

      // Verify tagged_with relations
      const tagRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'tagged_with'
      );
      expect(tagRelations.length).toBe(2);
    });

    it('should create Company entity and works_at relation', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Kevin',
          last_name: 'Brown',
          emails: [{ address: 'kevin@startup.com', is_primary: true }],
          company: 'StartupCo',
          job_title: 'CTO',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify Company entity created
      const companyRows = getEntitiesByType('Company');
      expect(companyRows.length).toBe(1);
      expect(companyRows[0].properties.name).toBe('StartupCo');

      // Verify works_at relation
      const companyRelation = result.data!.created_relations.find(
        (r) => r.relation_type === 'works_at'
      );
      expect(companyRelation).toBeDefined();
      expect(companyRelation!.properties.title).toBe('CTO');
    });

    it('should reuse existing Tag entity', async () => {
      // Create tag first
      const existingTag = await entityService.createEntity({
        type: 'Tag',
        data: { name: 'important', color: '#FF0000' },
      });

      expect(existingTag.success).toBe(true);

      // Create contact with same tag
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Laura',
          last_name: 'Green',
          emails: [{ address: 'laura@example.com', is_primary: true }],
          tags: ['important'],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify only one Tag entity exists
      const tagRows = getEntitiesByType('Tag');
      expect(tagRows.length).toBe(1);

      // Verify relation points to existing tag
      const tagRelation = result.data!.created_relations.find(
        (r) => r.relation_type === 'tagged_with'
      );
      expect(tagRelation).toBeDefined();
      expect(tagRelation!.to_entity_id).toBe(existingTag.data!.id);
    });

    it('should store tags in contact properties AND as Tag entities with relations (dual storage)', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Marie',
          last_name: 'Curie',
          emails: [{ address: 'marie@science.com', is_primary: true }],
          tags: ['Nobel', 'Physics'],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      // 1. Verify tags stored in contact entity properties
      const contactRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contactId) as any;
      const contactProps = JSON.parse(contactRow.properties);
      expect(contactProps.tags).toEqual(['Nobel', 'Physics']);

      // 2. Verify Tag entities exist in database
      const tagRows = getEntitiesByType('Tag');
      expect(tagRows.length).toBe(2);
      const tagNames = tagRows.map((t: any) => t.properties.name).sort();
      expect(tagNames).toEqual(['Nobel', 'Physics']);

      // 3. Verify each Tag entity has a color
      for (const tag of tagRows) {
        expect(tag.properties.color).toBeDefined();
        expect(tag.properties.color).toMatch(/^#/);
      }

      // 4. Verify tagged_with relations in database
      const relationRows = db
        .prepare(
          "SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = 'tagged_with' AND is_current = 1"
        )
        .all(contactId) as any[];
      expect(relationRows.length).toBe(2);

      // 5. Verify relation targets match Tag entity IDs
      const tagIds = tagRows.map((t: any) => t.id).sort();
      const relationTargets = relationRows
        .map((r: any) => r.to_entity_id)
        .sort();
      expect(relationTargets).toEqual(tagIds);
    });

    it('should reuse existing Tag with case-insensitive matching', async () => {
      // Create tag with specific casing
      const existingTag = await entityService.createEntity({
        type: 'Tag',
        data: { name: 'VIP', color: '#GOLD' },
      });
      expect(existingTag.success).toBe(true);

      // Create contact with different casing
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Sam',
          last_name: 'Wilson',
          emails: [{ address: 'sam@avengers.com', is_primary: true }],
          tags: ['vip'],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Only one Tag entity should exist (reused)
      const tagRows = getEntitiesByType('Tag');
      expect(tagRows.length).toBe(1);
      expect(tagRows[0].properties.name).toBe('VIP');

      // Relation should point to existing tag
      const tagRelation = result.data!.created_relations.find(
        (r) => r.relation_type === 'tagged_with'
      );
      expect(tagRelation).toBeDefined();
      expect(tagRelation!.to_entity_id).toBe(existingTag.data!.id);
    });

    it('should allow multiple contacts to share the same tag', async () => {
      // Create first contact with tag
      const contact1 = await workflowService.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'One',
          emails: [{ address: 'alice1@example.com', is_primary: true }],
          tags: ['conference'],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(contact1.success).toBe(true);

      // Create second contact with same tag
      const contact2 = await workflowService.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Two',
          emails: [{ address: 'bob2@example.com', is_primary: true }],
          tags: ['conference'],
        },
        skip_deduplication: true,
        create_relations: true,
      });
      expect(contact2.success).toBe(true);

      // Only one Tag entity should exist
      const tagRows = getEntitiesByType('Tag');
      expect(tagRows.length).toBe(1);
      expect(tagRows[0].properties.name).toBe('conference');

      // Both contacts should have tagged_with relations to the same tag
      const relations = db
        .prepare(
          "SELECT * FROM relations WHERE relation_type = 'tagged_with' AND is_current = 1"
        )
        .all() as any[];
      expect(relations.length).toBe(2);
      expect(relations[0].to_entity_id).toBe(relations[1].to_entity_id);

      // Relations come from different contacts
      const fromIds = relations.map((r: any) => r.from_entity_id).sort();
      const expectedIds = [
        contact1.data!.contact.id,
        contact2.data!.contact.id,
      ].sort();
      expect(fromIds).toEqual(expectedIds);
    });

    it('should store tags in properties but not create Tag entities when create_relations is false', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'No',
          last_name: 'Relations',
          emails: [{ address: 'norel@example.com', is_primary: true }],
          tags: ['orphan-tag'],
        },
        skip_deduplication: true,
        create_relations: false,
      });

      expect(result.success).toBe(true);

      // Tags should be in contact properties
      const contactRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.contact.id) as any;
      const props = JSON.parse(contactRow.properties);
      expect(props.tags).toEqual(['orphan-tag']);

      // No Tag entities should exist
      const tagRows = getEntitiesByType('Tag');
      expect(tagRows.length).toBe(0);

      // No tagged_with relations should exist
      const relations = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'tagged_with'")
        .all();
      expect(relations.length).toBe(0);
    });

    it('should handle empty tags array without creating Tag entities', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Empty',
          last_name: 'Tags',
          emails: [{ address: 'empty@example.com', is_primary: true }],
          tags: [],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const tagRows = getEntitiesByType('Tag');
      expect(tagRows.length).toBe(0);

      const relations = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'tagged_with'")
        .all();
      expect(relations.length).toBe(0);
    });

    it('should handle contact creation without tags field', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'No',
          last_name: 'TagField',
          emails: [{ address: 'notag@example.com', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const tagRows = getEntitiesByType('Tag');
      expect(tagRows.length).toBe(0);

      const relations = db
        .prepare("SELECT * FROM relations WHERE relation_type = 'tagged_with'")
        .all();
      expect(relations.length).toBe(0);
    });
  });

  describe.sequential('Deduplication and Auto-Merge', () => {
    it('should detect duplicates and warn without merging', async () => {
      // Create original contact
      await workflowService.createContact({
        contact_data: {
          first_name: 'Mike',
          last_name: 'Taylor',
          emails: [{ address: 'mike@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      // Try to create duplicate (with deduplication enabled)
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Mike',
          last_name: 'Taylor',
          emails: [{ address: 'mike@example.com', is_primary: true }],
        },
        auto_deduplicate: true,
        skip_deduplication: false,
        auto_merge: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.duplicates_found.length).toBeGreaterThan(0);
      expect(result.data!.warnings.length).toBeGreaterThan(0);

      // Verify two contacts exist (no merge)
      const contactRows = getEntitiesByType('Contact');
      expect(contactRows.length).toBe(2);
    });

    it('should auto-merge with existing contact', async () => {
      // Create original contact
      const original = await workflowService.createContact({
        contact_data: {
          first_name: 'Nancy',
          last_name: 'White',
          emails: [{ address: 'nancy@example.com', is_primary: true }],
          job_title: 'Engineer',
        },
        skip_deduplication: true,
      });

      expect(original.success).toBe(true);
      const originalId = original.data!.contact.id;

      // Try to create duplicate with auto-merge
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Nancy',
          last_name: 'White',
          emails: [{ address: 'nancy@example.com', is_primary: true }],
          company: 'TechCorp', // Additional field
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.was_merged).toBe(true);
      expect(result.data!.contact.id).toBe(originalId);

      // Verify company was added
      expect(result.data!.contact.properties.company).toBe('TechCorp');

      // Verify only one contact exists
      const contactRows = getEntitiesByType('Contact');
      expect(contactRows.length).toBe(1);
    });

    // Story 50.6 (FR-AR8 / UU-3): fresher data must never lose silently.
    it('surfaces a conflicting field instead of silently keeping the stale value', async () => {
      const original = await workflowService.createContact({
        contact_data: {
          first_name: 'Paula',
          last_name: 'Green',
          emails: [{ address: 'paula@example.com', is_primary: true }],
          company: 'OldCo',
        },
        skip_deduplication: true,
      });
      const originalId = original.data!.contact.id;

      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Paula',
          last_name: 'Green',
          emails: [{ address: 'paula@example.com', is_primary: true }],
          company: 'NewCo', // conflicts with the stored OldCo
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.was_merged).toBe(true);
      expect(result.data!.contact.id).toBe(originalId);
      // The conflict is SURFACED (never silently dropped) — a warning naming
      // the field + both values, and the matched pair kept for review.
      expect(
        result.data!.warnings.some(
          (w) =>
            w.includes('conflict') &&
            w.includes('company') &&
            w.includes('NewCo')
        )
      ).toBe(true);
      expect(result.data!.duplicates_found.length).toBeGreaterThan(0);
      // Not blindly overwritten either — stored value kept pending review.
      expect(result.data!.contact.properties.company).toBe('OldCo');
      expect(getEntitiesByType('Contact')).toHaveLength(1);
    });

    it('never deletes a stored value because the capture read empty', async () => {
      const original = await workflowService.createContact({
        contact_data: {
          first_name: 'Ivy',
          last_name: 'Stone',
          emails: [{ address: 'ivy@example.com', is_primary: true }],
          company: 'Acme',
        },
        skip_deduplication: true,
      });

      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Ivy',
          last_name: 'Stone',
          emails: [{ address: 'ivy@example.com', is_primary: true }],
          company: '', // empty capture must not blank the stored value
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(result.data!.was_merged).toBe(true);
      expect(result.data!.contact.properties.company).toBe('Acme');
      expect(result.data!.warnings.some((w) => w.includes('conflict'))).toBe(
        false
      );
      expect(getEntitiesByType('Contact')).toHaveLength(1);
    });

    it('treats trim/case-only differences as equal (no conflict)', async () => {
      await workflowService.createContact({
        contact_data: {
          first_name: 'Otto',
          last_name: 'Reed',
          emails: [{ address: 'otto@example.com', is_primary: true }],
          company: 'Acme',
        },
        skip_deduplication: true,
      });

      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Otto',
          last_name: 'Reed',
          emails: [{ address: 'otto@example.com', is_primary: true }],
          company: '  acme  ', // same value, different casing/whitespace
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(result.data!.was_merged).toBe(true);
      expect(result.data!.warnings.some((w) => w.includes('conflict'))).toBe(
        false
      );
      expect(result.data!.contact.properties.company).toBe('Acme');
    });

    it('applies a fill even when another field conflicts', async () => {
      await workflowService.createContact({
        contact_data: {
          first_name: 'Rex',
          last_name: 'Vale',
          emails: [{ address: 'rex@example.com', is_primary: true }],
          job_title: 'Engineer', // populated, will conflict
        },
        skip_deduplication: true,
      });

      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Rex',
          last_name: 'Vale',
          emails: [{ address: 'rex@example.com', is_primary: true }],
          job_title: 'CTO', // conflict — must NOT apply
          company: 'TechCorp', // fill — must apply
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(result.data!.was_merged).toBe(true);
      expect(result.data!.contact.properties.company).toBe('TechCorp'); // fill applied
      expect(result.data!.contact.properties.job_title).toBe('Engineer'); // conflict kept
      expect(
        result.data!.warnings.some(
          (w) => w.includes('conflict') && w.includes('job_title')
        )
      ).toBe(true);
      expect(getEntitiesByType('Contact')).toHaveLength(1);
    });

    // Story 50.6 patch: the reconciler input is restricted to an allowlist
    // of scalar profile fields — control-plane keys (tags, notes, title,
    // email, custom keys) must never become a fill.
    it('does not turn a control-plane key (tags) into a fill', async () => {
      const original = await workflowService.createContact({
        contact_data: {
          first_name: 'Tara',
          last_name: 'Nash',
          emails: [{ address: 'tara@example.com', is_primary: true }],
          // No company stored — so `company` is a legitimate fill below.
        },
        skip_deduplication: true,
      });
      const originalId = original.data!.contact.id;

      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Tara',
          last_name: 'Nash',
          emails: [{ address: 'tara@example.com', is_primary: true }],
          company: 'FillCo', // allowlisted scalar — should fill
          tags: ['imported'], // control-plane — must NOT arrive as a merge fill
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.was_merged).toBe(true);
      expect(result.data!.contact.id).toBe(originalId);
      // The allowlisted scalar filled…
      expect(result.data!.contact.properties.company).toBe('FillCo');
      // …but `tags` was never routed through the reconciler as a fill (the
      // merge payload is scalar-fills-only; the array keeps its own
      // add-semantics and is not written by applyAutoMerge).
      expect(result.data!.contact.properties.tags).toBeUndefined();
      expect(getEntitiesByType('Contact')).toHaveLength(1);
    });

    // Story 50.6 patch: when there is nothing to fill (only control-plane
    // keys differ), the merge still succeeds (was_merged=true, same id) and
    // no stored scalar changes — the updateEntity call is skipped entirely.
    it('merges without applying anything when only control-plane keys differ', async () => {
      const original = await workflowService.createContact({
        contact_data: {
          first_name: 'Uma',
          last_name: 'Frost',
          emails: [{ address: 'uma@example.com', is_primary: true }],
          company: 'Acme',
          job_title: 'Engineer',
        },
        skip_deduplication: true,
      });
      const originalId = original.data!.contact.id;

      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Uma',
          last_name: 'Frost',
          emails: [{ address: 'uma@example.com', is_primary: true }],
          // Same allowlisted scalars → no fills; only a control-plane change.
          company: 'Acme',
          job_title: 'Engineer',
          notes: 'a fresh note', // control-plane — not a fill, not a conflict
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.was_merged).toBe(true);
      expect(result.data!.contact.id).toBe(originalId);
      expect(result.data!.contact.properties.company).toBe('Acme');
      expect(result.data!.contact.properties.job_title).toBe('Engineer');
      expect(result.data!.warnings.some((w) => w.includes('conflict'))).toBe(
        false
      );
      expect(getEntitiesByType('Contact')).toHaveLength(1);
    });

    it('should skip deduplication when skip_deduplication is true', async () => {
      // Create original
      await workflowService.createContact({
        contact_data: {
          first_name: 'Oscar',
          last_name: 'Black',
          emails: [{ address: 'oscar@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      // Create duplicate with skip flag
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Oscar',
          last_name: 'Black',
          emails: [{ address: 'oscar@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.duplicates_found.length).toBe(0);

      // Verify two contacts exist
      const contactRows = getEntitiesByType('Contact');
      expect(contactRows.length).toBe(2);
    });
  });

  describe.sequential('Relation Creation Control', () => {
    it('should skip relation creation when create_relations is false', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Paula',
          last_name: 'Clark',
          emails: [{ address: 'paula@example.com', is_primary: true }],
          phones: [{ number: '+44 20 7946 0789', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.created_relations.length).toBe(0);

      // Contact created but no Email/Phone entities
      const contactRows = getEntitiesByType('Contact');
      expect(contactRows.length).toBe(1);

      const emailRows = getEntitiesByType('Email');
      expect(emailRows.length).toBe(0);

      const phoneRows = getEntitiesByType('Phone');
      expect(phoneRows.length).toBe(0);
    });
  });

  describe.sequential('Validation Failures', () => {
    it('should fail validation with invalid email format', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Quinn',
          last_name: 'Smith',
          emails: [{ address: 'invalid-email', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();
    });

    it('should fail validation with missing required fields', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: '',
          last_name: '',
          emails: [{ address: 'test@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();
    });
  });

  describe.sequential('OpikService Integration', () => {
    it('should call OpikService trace methods during workflow', async () => {
      await workflowService.createContact({
        contact_data: {
          first_name: 'Rachel',
          last_name: 'Adams',
          emails: [{ address: 'rachel@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(mockOpikService.startTrace).toHaveBeenCalledWith(
        'contact_creation_workflow',
        expect.any(Object)
      );
      expect(mockOpikService.endTrace).toHaveBeenCalled();
      expect(mockOpikService.startSpan).toHaveBeenCalled();
      expect(mockOpikService.endSpan).toHaveBeenCalled();
    });
  });
});
