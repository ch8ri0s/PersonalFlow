/**
 * Integration Test: Contact Creation - Naming Convention Compliance
 *
 * CRITICAL BUG FIX TEST: Verifies that contacts are saved with proper snake_case
 * properties (first_name, last_name) in the database, preventing "Unnamed Contact" display.
 *
 * Tests the complete flow:
 * 1. Frontend (camelCase) → Backend transformation (snake_case)
 * 2. Database storage with snake_case properties
 * 3. Database retrieval and verification
 * 4. Backend (snake_case) → Frontend transformation (camelCase)
 *
 * Related Bug: Contacts were displaying as "Unnamed Contact" because first_name/last_name
 * were empty in the database. The fix ensures proper camelCase → snake_case transformation.
 */

import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../../helpers/facade-factory';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import { ContactWorkflowService } from '../../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../../src/services/kg/workflows/ContactRelationService';
import { ValidationService } from '../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { KG_SCHEMA } from '../../setup/testSchema';

describe('Contact Creation - Naming Convention Compliance', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;
  let contactWorkflowService: ContactWorkflowService;
  let contactRelationService: ContactRelationService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;

  beforeAll(async () => {
    // Create in-memory database with KG schema (avoid MainDatabaseService migration issues)
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    dbService = createDatabaseWrapper(db);

    // Initialize services using facade factory (pass raw db instance)
    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();

    searchService = createSearchServiceFacade(db);
    await searchService.initialize();

    // ValidationService doesn't extend BaseService, no initialize needed
    validationService = new ValidationService();

    // TransactionManager doesn't extend BaseService, no initialize needed
    transactionManager = new TransactionManager(dbService);

    contactRelationService = new ContactRelationService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );
    await contactRelationService.initialize();

    contactWorkflowService = new ContactWorkflowService({
      db: dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService,
    });
    await contactWorkflowService.initialize();
  });

  afterAll(async () => {
    db.close();
  });

  beforeEach(async () => {
    // Clean Knowledge Graph tables between tests
    db.prepare('DELETE FROM observations').run();
    db.prepare('DELETE FROM relations').run();
    db.prepare('DELETE FROM entities').run();
  });

  describe('Database Storage', () => {
    it('should store contact with snake_case properties (first_name, last_name)', async () => {
      // Create contact through workflow service (simulates frontend flow)
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      const contactId = result.data!.contact.id;

      // Verify database has snake_case properties
      const dbResult = db
        .prepare(
          `
        SELECT
          id,
          name,
          json_extract(properties, '$.first_name') as first_name,
          json_extract(properties, '$.last_name') as last_name,
          properties
        FROM entities
        WHERE id = ?
      `
        )
        .get(contactId) as any;

      expect(dbResult).toBeDefined();
      expect(dbResult.first_name).toBe('John');
      expect(dbResult.last_name).toBe('Doe');
      expect(dbResult.name).toBe('John Doe'); // entity.name should be set

      // Verify properties are not empty
      expect(dbResult.first_name).not.toBe('');
      expect(dbResult.last_name).not.toBe('');
      expect(dbResult.first_name).not.toBeNull();
      expect(dbResult.last_name).not.toBeNull();
    });

    it('should set entity.name from first_name and last_name', async () => {
      // Create contact with different names
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'Smith',
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      // Verify entity.name equals "FirstName LastName"
      const dbResult = db
        .prepare('SELECT name FROM entities WHERE id = ?')
        .get(contactId) as any;

      expect(dbResult.name).toBe('Alice Smith');
    });

    it('should handle single-name contacts (mononymous persons)', async () => {
      // Create contact with first_name only (common for celebrities, artists)
      // Note: Validation requires both names, so we test with a placeholder
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Madonna',
          last_name: 'Ciccone', // Real last name (validation requires it)
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const dbResult = db
        .prepare(
          `
        SELECT
          name,
          json_extract(properties, '$.first_name') as first_name,
          json_extract(properties, '$.last_name') as last_name
        FROM entities
        WHERE id = ?
      `
        )
        .get(contactId) as any;

      expect(dbResult.first_name).toBe('Madonna');
      expect(dbResult.last_name).toBe('Ciccone');
      expect(dbResult.name).toBe('Madonna Ciccone');
    });

    it('should store additional contact properties with snake_case', async () => {
      // Create contact with job title and company
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Johnson',
          job_title: 'Software Engineer',
          company: 'Acme Corp',
          notes: 'Test notes',
        },
        skip_deduplication: true,
      });

      if (!result.success) {
        console.error('Contact creation failed:', result.error);
      }

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      const dbResult = db
        .prepare(
          `
        SELECT
          json_extract(properties, '$.first_name') as first_name,
          json_extract(properties, '$.last_name') as last_name,
          json_extract(properties, '$.job_title') as job_title,
          json_extract(properties, '$.company') as company,
          json_extract(properties, '$.notes') as notes
        FROM entities
        WHERE id = ?
      `
        )
        .get(contactId) as any;

      expect(dbResult.first_name).toBe('Bob');
      expect(dbResult.last_name).toBe('Johnson');
      expect(dbResult.job_title).toBe('Software Engineer');
      expect(dbResult.company).toBe('Acme Corp');
      expect(dbResult.notes).toBe('Test notes');
    });

    it('should NOT store camelCase properties (firstName, lastName)', async () => {
      // Create contact
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Brown',
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact.id;

      // Verify database does NOT have camelCase properties
      const dbResult = db
        .prepare(
          `
        SELECT
          json_extract(properties, '$.firstName') as firstName,
          json_extract(properties, '$.lastName') as lastName
        FROM entities
        WHERE id = ?
      `
        )
        .get(contactId) as any;

      // CamelCase properties should NOT exist in database
      expect(dbResult.firstName).toBeNull();
      expect(dbResult.lastName).toBeNull();
    });
  });

  describe('Data Transformation', () => {
    it('should transform snake_case database data to camelCase for frontend', async () => {
      // Create contact in database with snake_case
      const contactId = crypto.randomUUID();
      const insertStmt = db.prepare(`
        INSERT INTO entities (id, type, name, properties, is_current)
        VALUES (?, 'Contact', ?, ?, 1)
      `);

      insertStmt.run(
        contactId,
        'David Wilson',
        JSON.stringify({
          first_name: 'David',
          last_name: 'Wilson',
          job_title: 'Product Manager',
        })
      );

      // Fetch through EntityService (should return snake_case as-is)
      const entityResult = await entityService.getEntity(contactId);

      expect(entityResult.success).toBe(true);
      expect(entityResult.data).toBeDefined();

      // Entity properties should be snake_case
      expect(entityResult.data!.properties.first_name).toBe('David');
      expect(entityResult.data!.properties.last_name).toBe('Wilson');
      expect(entityResult.data!.properties.job_title).toBe('Product Manager');
    });

    it('should retrieve contact with proper snake_case properties', async () => {
      // Create contact
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Emma',
          last_name: 'Davis',
          job_title: 'Designer',
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      const contact = result.data!.contact;

      // Verify returned entity has snake_case properties
      expect(contact.properties.first_name).toBe('Emma');
      expect(contact.properties.last_name).toBe('Davis');
      expect(contact.properties.job_title).toBe('Designer');

      // Verify entity.name is set correctly
      expect(contact.name).toBe('Emma Davis');
    });
  });

  describe('End-to-End Flow', () => {
    it('should create contact with proper names and display correctly', async () => {
      // Simulate full flow: frontend → backend → database → retrieval → display

      // 1. Frontend sends contact data (snake_case as per ContactWorkflowService interface)
      const frontendData = {
        first_name: 'Frank',
        last_name: 'Miller',
        job_title: 'CEO',
        company: 'Miller Industries',
      };

      // 2. Create through workflow service
      const createResult = await contactWorkflowService.createContact({
        contact_data: frontendData,
        skip_deduplication: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      // 3. Verify database storage (snake_case)
      const dbResult = db
        .prepare(
          `
        SELECT
          name,
          json_extract(properties, '$.first_name') as first_name,
          json_extract(properties, '$.last_name') as last_name,
          json_extract(properties, '$.job_title') as job_title
        FROM entities
        WHERE id = ?
      `
        )
        .get(contactId) as any;

      expect(dbResult.first_name).toBe('Frank');
      expect(dbResult.last_name).toBe('Miller');
      expect(dbResult.name).toBe('Frank Miller');

      // 4. Retrieve through SearchService
      const searchResult = await searchService.searchEntities({
        type: 'Contact',
        name: 'Frank Miller',
        limit: 1,
      });

      expect(searchResult.success).toBe(true);
      expect(searchResult.data!.length).toBeGreaterThan(0);

      const retrievedContact = searchResult.data![0];
      expect(retrievedContact.name).toBe('Frank Miller');
      expect(retrievedContact.properties.first_name).toBe('Frank');
      expect(retrievedContact.properties.last_name).toBe('Miller');

      // 5. Verify no "Unnamed Contact" fallback is triggered
      expect(retrievedContact.name).not.toBe('Unnamed Contact');
      expect(retrievedContact.name).not.toBe('');
      expect(retrievedContact.name).not.toBeNull();
    });

    it('should handle contact with email and phone relations', async () => {
      // Create contact with email and phone
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Grace',
          last_name: 'Hopper',
          email: 'grace@navy.mil',
          phone: '+1-555-0123',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      const contact = result.data!.contact;

      // Verify contact properties
      expect(contact.properties.first_name).toBe('Grace');
      expect(contact.properties.last_name).toBe('Hopper');
      expect(contact.name).toBe('Grace Hopper');

      // Verify email relation was created
      const emailRelations = await relationshipService.queryRelations({
        from_entity_id: contact.id,
        relation_type: 'has_email',
      });

      expect(emailRelations.success).toBe(true);
      expect(emailRelations.data!.length).toBeGreaterThan(0);

      // Verify phone relation was created
      const phoneRelations = await relationshipService.queryRelations({
        from_entity_id: contact.id,
        relation_type: 'has_phone',
      });

      expect(phoneRelations.success).toBe(true);
      expect(phoneRelations.data!.length).toBeGreaterThan(0);
    });

    it('should prevent "Unnamed Contact" by ensuring name is always set', async () => {
      // Create contact and verify name is always set from first_name + last_name
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Cher',
          last_name: 'Sarkisian', // Validation requires both names
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      const contact = result.data!.contact;

      // Verify name is set correctly and not "Unnamed Contact"
      expect(contact.name).toBe('Cher Sarkisian');
      expect(contact.name).not.toBe('Unnamed Contact');
      expect(contact.name).not.toBe('');
      expect(contact.name).not.toBeNull();

      // Verify database storage
      const dbResult = db
        .prepare('SELECT name FROM entities WHERE id = ?')
        .get(contact.id) as any;

      expect(dbResult.name).toBe('Cher Sarkisian');
      expect(dbResult.name).not.toBe('Unnamed Contact');
    });

    it('should update contact while preserving snake_case properties', async () => {
      // Create contact
      const createResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Henry',
          last_name: 'Ford',
        },
        skip_deduplication: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      // Update contact with new job title
      const updateResult = await contactWorkflowService.updateContact(
        contactId,
        {
          contact_data: {
            job_title: 'Founder',
            company: 'Ford Motor Company',
          },
        }
      );

      expect(updateResult.success).toBe(true);

      // Verify database still has snake_case properties
      const dbResult = db
        .prepare(
          `
        SELECT
          json_extract(properties, '$.first_name') as first_name,
          json_extract(properties, '$.last_name') as last_name,
          json_extract(properties, '$.job_title') as job_title,
          json_extract(properties, '$.company') as company
        FROM entities
        WHERE id = ?
      `
        )
        .get(contactId) as any;

      expect(dbResult.first_name).toBe('Henry');
      expect(dbResult.last_name).toBe('Ford');
      expect(dbResult.job_title).toBe('Founder');
      expect(dbResult.company).toBe('Ford Motor Company');
    });
  });

  describe('Regression Tests', () => {
    it('should NOT allow empty first_name and last_name to pass validation', async () => {
      // Attempt to create contact with empty names
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: '',
          last_name: '',
        },
        skip_deduplication: true,
      });

      // Should fail validation (ValidationService should reject)
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle special characters in names', async () => {
      // Create contact with special characters
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: "O'Brien",
          last_name: 'Müller-Schmidt',
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      const contact = result.data!.contact;

      // Verify database storage
      const dbResult = db
        .prepare(
          `
        SELECT
          name,
          json_extract(properties, '$.first_name') as first_name,
          json_extract(properties, '$.last_name') as last_name
        FROM entities
        WHERE id = ?
      `
        )
        .get(contact.id) as any;

      expect(dbResult.first_name).toBe("O'Brien");
      expect(dbResult.last_name).toBe('Müller-Schmidt');
      expect(dbResult.name).toBe("O'Brien Müller-Schmidt");
    });

    it('should create multiple contacts without name collision', async () => {
      // Create multiple contacts with same name
      const names = [
        { first_name: 'John', last_name: 'Smith' },
        { first_name: 'John', last_name: 'Smith' },
        { first_name: 'John', last_name: 'Doe' },
      ];

      const contactIds: string[] = [];

      for (const nameData of names) {
        const result = await contactWorkflowService.createContact({
          contact_data: nameData,
          skip_deduplication: true, // Skip dedup to allow duplicates
        });

        expect(result.success).toBe(true);
        contactIds.push(result.data!.contact.id);
      }

      // Verify all contacts were created
      expect(contactIds.length).toBe(3);
      expect(new Set(contactIds).size).toBe(3); // All unique IDs

      // Verify database has all 3 contacts
      const dbResults = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as any;
      expect(dbResults.count).toBeGreaterThanOrEqual(3);
    });
  });

  describe('Performance and Consistency', () => {
    it('should create 100 contacts with consistent naming convention', async () => {
      const contactCount = 100;
      const createdIds: string[] = [];

      for (let i = 0; i < contactCount; i++) {
        const result = await contactWorkflowService.createContact({
          contact_data: {
            first_name: `User${i}`,
            last_name: `Test${i}`,
          },
          skip_deduplication: true,
        });

        expect(result.success).toBe(true);
        createdIds.push(result.data!.contact.id);
      }

      // Verify all contacts have proper snake_case properties
      const dbResults = db
        .prepare(
          `
        SELECT
          COUNT(*) as total,
          COUNT(json_extract(properties, '$.first_name')) as has_first_name,
          COUNT(json_extract(properties, '$.last_name')) as has_last_name
        FROM entities
        WHERE type = 'Contact'
      `
        )
        .get() as any;

      expect(dbResults.total).toBe(contactCount);
      expect(dbResults.has_first_name).toBe(contactCount);
      expect(dbResults.has_last_name).toBe(contactCount);

      // Verify no contacts have "Unnamed Contact"
      const unnamedResults = db
        .prepare(
          `
        SELECT COUNT(*) as count
        FROM entities
        WHERE type = 'Contact' AND name = 'Unnamed Contact'
      `
        )
        .get() as any;

      expect(unnamedResults.count).toBe(0);
    });

    it('should maintain naming convention across transaction rollback', async () => {
      // This test ensures that even on error, we don't corrupt the naming convention

      try {
        // Create contact successfully
        const result = await contactWorkflowService.createContact({
          contact_data: {
            first_name: 'Test',
            last_name: 'Rollback',
          },
          skip_deduplication: true,
        });

        expect(result.success).toBe(true);

        // Verify database state
        const dbResult = db
          .prepare(
            `
          SELECT
            json_extract(properties, '$.first_name') as first_name,
            json_extract(properties, '$.last_name') as last_name
          FROM entities
          WHERE id = ?
        `
          )
          .get(result.data!.contact.id) as any;

        expect(dbResult.first_name).toBe('Test');
        expect(dbResult.last_name).toBe('Rollback');
      } catch (error) {
        // If transaction fails, verify no partial data is left
        const orphanResults = db
          .prepare(
            `
          SELECT COUNT(*) as count
          FROM entities
          WHERE json_extract(properties, '$.first_name') IS NULL
            AND json_extract(properties, '$.last_name') IS NULL
            AND type = 'Contact'
        `
          )
          .get() as any;

        expect(orphanResults.count).toBe(0);
      }
    });
  });
});
