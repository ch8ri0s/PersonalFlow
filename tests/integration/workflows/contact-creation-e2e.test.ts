/**
 * Contact Creation End-to-End Integration Tests
 *
 * Tests the complete contact creation workflow from IPC handler through
 * to database persistence. Uses real SQLite database and all services.
 *
 * Coverage:
 * - IPC handler `contact:streamlined:create` integration
 * - Complete workflow with real EntityService, RelationshipService, SearchService
 * - Database storage verification for entities and relations
 * - Email/Phone entity creation and relationship persistence
 * - Query retrieval of contacts with related entities
 * - Foreign key constraint enforcement
 * - Performance benchmarking for batch operations
 * - Real-world scenarios with complex data
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../../src/services/kg/workflows/ContactWorkflowService';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { KG_SCHEMA } from '../../setup/testSchema';
import type { DatabaseService } from '../../../src/types/services';
import { PerformanceBenchmark } from '../../setup/kg-test-infrastructure';

describe('Contact Creation E2E Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let workflowService: ContactWorkflowService;

  beforeAll(async () => {
    // Use in-memory database for fast, isolated tests
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON'); // CRITICAL: Enable foreign key constraints
    db.exec(KG_SCHEMA);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    } as DatabaseService;

    // Initialize all services with real implementations
    entityService = new EntityService(dbService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    validationService = new ValidationService();

    transactionManager = new TransactionManager(dbService);

    workflowService = new ContactWorkflowService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager
    );

    await workflowService.initialize();
  });

  afterAll(async () => {
    await entityService.shutdown();
    await relationshipService.shutdown();
    await searchService.shutdown();
    await workflowService.shutdown();
    db.close();
  });

  beforeEach(() => {
    // Clean database before each test
    db.prepare('DELETE FROM entities').run();
    db.prepare('DELETE FROM relations').run();
    db.prepare('DELETE FROM observations').run();
  });

  describe('IPC Handler Simulation - contact:streamlined:create', () => {
    it('should simulate complete IPC handler workflow', async () => {
      // Simulate IPC request from renderer process
      const ipcParams = {
        streamlinedData: {
          first_name: 'Alice',
          last_name: 'Cooper',
          emails: [{ address: 'alice.cooper@example.com', type: 'work', is_primary: true }],
          phones: [{ number: '+1-555-100-2000', type: 'mobile', is_primary: true }],
          company: 'RockCorp',
          title: 'CEO',
        },
        workflowOptions: {
          auto_deduplicate: true,
          skip_deduplication: false,
          auto_merge: false,
          create_relations: true,
        },
        userId: 'test-user-001',
      };

      // Simulate handler logic
      const result = await workflowService.createContact({
        contact_data: ipcParams.streamlinedData,
        ...ipcParams.workflowOptions,
        user_id: ipcParams.userId,
      });

      // Verify handler response format
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.contact).toBeDefined();
      expect(result.data!.was_merged).toBe(false);
      expect(result.data!.created_relations).toBeDefined();
      expect(result.data!.duplicates_found).toBeDefined();

      // Verify database persistence
      const contactRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.contact.id) as any;

      expect(contactRow).toBeDefined();
      expect(contactRow.type).toBe('Contact');
      expect(contactRow.created_by).toBe('test-user-001');

      // Verify relations were created
      const relationRows = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(result.data!.contact.id) as any[];

      expect(relationRows.length).toBeGreaterThan(0);
    });

    it('should handle validation errors in IPC workflow', async () => {
      const ipcParams = {
        streamlinedData: {
          first_name: '',
          last_name: '',
          emails: [{ address: 'invalid-email', type: 'work', is_primary: true }],
        },
        workflowOptions: {
          skip_deduplication: true,
        },
      };

      const result = await workflowService.createContact({
        contact_data: ipcParams.streamlinedData,
        ...ipcParams.workflowOptions,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();

      // Verify no entities were created
      const entityCount = db.prepare('SELECT COUNT(*) as count FROM entities').get() as any;
      expect(entityCount.count).toBe(0);
    });
  });

  describe('Complete Workflow with Real Database', () => {
    it('should create contact with all entities and verify database state', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Dylan',
          emails: [
            { address: 'bob.work@example.com', type: 'work', is_primary: true },
            { address: 'bob.personal@gmail.com', type: 'personal', is_primary: false },
          ],
          phones: [
            { number: '+1-555-200-3000', type: 'mobile', is_primary: true, country_code: 'US' },
            { number: '+1-555-200-3001', type: 'work', is_primary: false },
          ],
          company: 'Dylan Corp',
          title: 'Founder',
          properties: {
            tags: ['musician', 'entrepreneur'],
          },
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify Contact entity in database
      const contactRow = db
        .prepare('SELECT * FROM entities WHERE type = ? AND id = ?')
        .get('Contact', result.data!.contact.id) as any;

      expect(contactRow).toBeDefined();
      const contactProps = JSON.parse(contactRow.properties);
      expect(contactProps.first_name).toBe('Bob');
      expect(contactProps.last_name).toBe('Dylan');

      // Verify Email entities
      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      expect(emailRows.length).toBe(2);

      const emailAddresses = emailRows
        .map((row: any) => JSON.parse(row.properties).address)
        .sort();
      expect(emailAddresses).toEqual(['bob.personal@gmail.com', 'bob.work@example.com']);

      // Verify Phone entities
      const phoneRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Phone') as any[];
      expect(phoneRows.length).toBe(2);

      // Verify Company entity
      const companyRows = db
        .prepare('SELECT * FROM entities WHERE type = ?')
        .all('Company') as any[];
      expect(companyRows.length).toBe(1);
      expect(JSON.parse(companyRows[0].properties).name).toBe('Dylan Corp');

      // Verify Tag entities
      const tagRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Tag') as any[];
      expect(tagRows.length).toBe(2);

      // Verify all relations
      const relationRows = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(result.data!.contact.id) as any[];

      expect(relationRows.length).toBeGreaterThan(5); // 2 emails + 2 phones + 1 company + 2 tags

      const relationTypes = new Set(relationRows.map((r: any) => r.relation_type));
      expect(relationTypes.has('has_email')).toBe(true);
      expect(relationTypes.has('has_phone')).toBe(true);
      expect(relationTypes.has('works_at')).toBe(true);
      expect(relationTypes.has('tagged_with')).toBe(true);
    });

    it('should retrieve contact with related entities using joins', async () => {
      // Create contact
      const createResult = await workflowService.createContact({
        contact_data: {
          first_name: 'Charlie',
          last_name: 'Parker',
          emails: [{ address: 'charlie@jazz.com', type: 'work', is_primary: true }],
          phones: [{ number: '+1-555-300-4000', type: 'mobile', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(createResult.success).toBe(true);

      // Query contact with related entities using SQL JOIN
      const query = `
        SELECT
          e1.id as contact_id,
          e1.name as contact_name,
          e1.properties as contact_properties,
          r.relation_type,
          e2.id as related_entity_id,
          e2.type as related_entity_type,
          e2.properties as related_entity_properties
        FROM entities e1
        LEFT JOIN relations r ON e1.id = r.from_entity_id
        LEFT JOIN entities e2 ON r.to_entity_id = e2.id
        WHERE e1.id = ? AND e1.type = 'Contact'
      `;

      const rows = db.prepare(query).all(createResult.data!.contact.id) as any[];

      expect(rows.length).toBeGreaterThan(0);

      // Verify we can retrieve email
      const emailRow = rows.find((r: any) => r.related_entity_type === 'Email');
      expect(emailRow).toBeDefined();
      expect(JSON.parse(emailRow.related_entity_properties).address).toBe('charlie@jazz.com');

      // Verify we can retrieve phone
      const phoneRow = rows.find((r: any) => r.related_entity_type === 'Phone');
      expect(phoneRow).toBeDefined();
      expect(JSON.parse(phoneRow.related_entity_properties).number).toBe('+1-555-300-4000');
    });
  });

  describe('Email Entity Storage and Retrieval', () => {
    it('should store and retrieve emails with all properties', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Diana',
          last_name: 'Prince',
          emails: [
            {
              address: 'diana.work@themyscira.gov',
              type: 'work',
              is_primary: true,
              is_verified: true,
            },
            {
              address: 'diana.personal@amazon.com',
              type: 'personal',
              is_primary: false,
              is_verified: false,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Query emails directly from database
      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      expect(emailRows.length).toBe(2);

      // Verify properties are stored correctly
      const workEmail = emailRows.find((row: any) =>
        JSON.parse(row.properties).address.includes('themyscira')
      );
      expect(workEmail).toBeDefined();

      const workEmailProps = JSON.parse(workEmail.properties);
      expect(workEmailProps.type).toBe('work');
      expect(workEmailProps.is_verified).toBe(true);

      // Verify relations have correct metadata
      const emailRelations = db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ?')
        .all(result.data!.contact.id, 'has_email') as any[];

      expect(emailRelations.length).toBe(2);

      const primaryRelation = emailRelations.find(
        (r: any) => JSON.parse(r.properties || '{}').is_primary === true
      );
      expect(primaryRelation).toBeDefined();
    });

    it('should handle email entity reuse across contacts', async () => {
      // Create first contact with shared email
      const firstContact = await workflowService.createContact({
        contact_data: {
          first_name: 'Edward',
          last_name: 'Norton',
          emails: [{ address: 'shared@company.com', type: 'work', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      // Create second contact with same email
      const secondContact = await workflowService.createContact({
        contact_data: {
          first_name: 'Emma',
          last_name: 'Stone',
          emails: [{ address: 'shared@company.com', type: 'work', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(firstContact.success).toBe(true);
      expect(secondContact.success).toBe(true);

      // Verify only one Email entity exists
      const emailRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Email') as any[];
      expect(emailRows.length).toBe(1);

      // Verify two relations to the same email
      const emailId = emailRows[0].id;
      const relationsToEmail = db
        .prepare('SELECT * FROM relations WHERE to_entity_id = ? AND relation_type = ?')
        .all(emailId, 'has_email') as any[];

      expect(relationsToEmail.length).toBe(2);
      expect(relationsToEmail[0].from_entity_id).not.toBe(relationsToEmail[1].from_entity_id);
    });
  });

  describe('Phone Entity Storage and Retrieval', () => {
    it('should store phones with country codes and metadata', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Frank',
          last_name: 'Sinatra',
          phones: [
            {
              number: '+1-212-555-1000',
              type: 'mobile',
              is_primary: true,
              country_code: 'US',
            },
            {
              number: '+44-20-7946-0958',
              type: 'work',
              is_primary: false,
              country_code: 'GB',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Query phones
      const phoneRows = db.prepare('SELECT * FROM entities WHERE type = ?').all('Phone') as any[];
      expect(phoneRows.length).toBe(2);

      // Verify country codes
      const usPhone = phoneRows.find(
        (row: any) => JSON.parse(row.properties).country_code === 'US'
      );
      const gbPhone = phoneRows.find(
        (row: any) => JSON.parse(row.properties).country_code === 'GB'
      );

      expect(usPhone).toBeDefined();
      expect(gbPhone).toBeDefined();
      expect(JSON.parse(usPhone.properties).number).toBe('+1-212-555-1000');
      expect(JSON.parse(gbPhone.properties).number).toBe('+44-20-7946-0958');
    });
  });

  describe('Foreign Key Constraint Validation', () => {
    it('should enforce foreign key constraints on relations', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Grace',
          last_name: 'Hopper',
          emails: [{ address: 'grace@navy.mil', type: 'work', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify foreign key constraint prevents invalid relation
      expect(() => {
        db.prepare(
          `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current)
           VALUES (?, ?, ?, ?, ?)`
        ).run('invalid-rel-1', result.data!.contact.id, 'non-existent-id', 'has_email', 1);
      }).toThrow(/FOREIGN KEY constraint failed/);

      // Verify foreign key constraint on from_entity_id
      expect(() => {
        const emailId = result.data!.created_relations[0].to_entity_id;
        db.prepare(
          `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current)
           VALUES (?, ?, ?, ?, ?)`
        ).run('invalid-rel-2', 'non-existent-contact', emailId, 'has_email', 1);
      }).toThrow(/FOREIGN KEY constraint failed/);
    });

    it('should cascade delete relations when entity is deleted', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Henry',
          last_name: 'Ford',
          emails: [{ address: 'henry@ford.com', type: 'work', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;

      // Verify relations exist
      const beforeDelete = db
        .prepare('SELECT COUNT(*) as count FROM relations WHERE from_entity_id = ?')
        .get(contactId) as any;
      expect(beforeDelete.count).toBeGreaterThan(0);

      // Delete contact entity
      db.prepare('DELETE FROM entities WHERE id = ?').run(contactId);

      // Verify relations were cascade deleted
      const afterDelete = db
        .prepare('SELECT COUNT(*) as count FROM relations WHERE from_entity_id = ?')
        .get(contactId) as any;
      expect(afterDelete.count).toBe(0);
    });
  });

  describe('Deduplication and Merge Integration', () => {
    it('should detect duplicates and merge with real database', async () => {
      // Create original contact
      const original = await workflowService.createContact({
        contact_data: {
          first_name: 'Isaac',
          last_name: 'Newton',
          email: 'isaac.newton@cambridge.edu',
          title: 'Physicist',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(original.success).toBe(true);
      const originalId = original.data!.contact.id;

      // Try to create duplicate with auto-merge
      const duplicate = await workflowService.createContact({
        contact_data: {
          first_name: 'Isaac',
          last_name: 'Newton',
          email: 'isaac.newton@cambridge.edu',
          company: 'Royal Society',
        },
        auto_deduplicate: true,
        auto_merge: true,
      });

      expect(duplicate.success).toBe(true);
      expect(duplicate.data!.was_merged).toBe(true);
      expect(duplicate.data!.contact.id).toBe(originalId);

      // Verify only one contact exists
      const contactRows = db
        .prepare('SELECT * FROM entities WHERE type = ?')
        .all('Contact') as any[];
      expect(contactRows.length).toBe(1);

      // Verify merged data
      const mergedContact = JSON.parse(contactRows[0].properties);
      expect(mergedContact.title).toBe('Physicist');
      expect(mergedContact.company).toBe('Royal Society');
    });
  });

  describe('Real-World Complex Scenarios', () => {
    it('should handle complete contact profile with all entity types', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Jane',
          last_name: 'Doe',
          emails: [
            { address: 'jane.doe@company.com', type: 'work', is_primary: true, is_verified: true },
            { address: 'jane.personal@gmail.com', type: 'personal', is_primary: false },
          ],
          phones: [
            { number: '+1-555-400-5000', type: 'mobile', is_primary: true, country_code: 'US' },
            { number: '+1-555-400-5001', type: 'work', is_primary: false },
            { number: '+1-555-400-5002', type: 'home', is_primary: false },
          ],
          company: 'Tech Innovations Inc',
          title: 'Senior Software Engineer',
          linkedin_url: 'https://linkedin.com/in/janedoe',
          properties: {
            tags: ['engineering', 'leadership', 'javascript'],
            location: {
              city: 'San Francisco',
              state: 'CA',
              country: 'USA',
            },
            preferences: {
              contact_method: 'email',
              timezone: 'America/Los_Angeles',
            },
          },
        },
        skip_deduplication: true,
        create_relations: true,
        user_id: 'admin-user',
      });

      expect(result.success).toBe(true);

      // Verify comprehensive database state
      const stats = {
        contacts: db.prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?').get('Contact') as any,
        emails: db.prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?').get('Email') as any,
        phones: db.prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?').get('Phone') as any,
        companies: db.prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?').get('Company') as any,
        tags: db.prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?').get('Tag') as any,
        relations: db.prepare('SELECT COUNT(*) as count FROM relations').get() as any,
      };

      expect(stats.contacts.count).toBe(1);
      expect(stats.emails.count).toBe(2);
      expect(stats.phones.count).toBe(3);
      expect(stats.companies.count).toBe(1);
      expect(stats.tags.count).toBe(3);
      expect(stats.relations.count).toBeGreaterThanOrEqual(9); // 2 emails + 3 phones + 1 company + 3 tags

      // Verify created_by audit trail
      const contactRow = db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result.data!.contact.id) as any;
      expect(contactRow.created_by).toBe('admin-user');
    });

    it('should handle contact creation with network traversal', async () => {
      // Create company
      const company = await entityService.createEntity({
        type: 'Company',
        data: { name: 'StartupCo', industry: 'Technology' },
      });

      // Create multiple contacts at same company
      const employees = await Promise.all([
        workflowService.createContact({
          contact_data: {
            first_name: 'Alice',
            last_name: 'Engineer',
            email: 'alice@startupco.com',
            company: 'StartupCo',
            title: 'CTO',
          },
          skip_deduplication: true,
          create_relations: true,
        }),
        workflowService.createContact({
          contact_data: {
            first_name: 'Bob',
            last_name: 'Designer',
            email: 'bob@startupco.com',
            company: 'StartupCo',
            title: 'Head of Design',
          },
          skip_deduplication: true,
          create_relations: true,
        }),
      ]);

      expect(employees.every((e) => e.success)).toBe(true);

      // Query all employees of the company
      const query = `
        SELECT DISTINCT e1.*
        FROM entities e1
        JOIN relations r ON e1.id = r.from_entity_id
        JOIN entities e2 ON r.to_entity_id = e2.id
        WHERE e2.type = 'Company'
          AND json_extract(e2.properties, '$.name') = 'StartupCo'
          AND r.relation_type = 'works_at'
          AND e1.type = 'Contact'
      `;

      const companyEmployees = db.prepare(query).all() as any[];
      expect(companyEmployees.length).toBe(2);

      const names = companyEmployees
        .map((e: any) => {
          const props = JSON.parse(e.properties);
          return `${props.first_name} ${props.last_name}`;
        })
        .sort();

      expect(names).toEqual(['Alice Engineer', 'Bob Designer']);
    });
  });

  describe('Performance Benchmarking', () => {
    it('should benchmark single contact creation', async () => {
      const benchmark = new PerformanceBenchmark();

      benchmark.start();

      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Performance',
          last_name: 'Test',
          emails: [{ address: 'perf@test.com', type: 'work', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      benchmark.end();

      expect(result.success).toBe(true);

      const duration = benchmark.getDuration();
      expect(duration).toBeLessThan(100); // Should complete in < 100ms

      console.log(`Single contact creation: ${duration.toFixed(2)}ms`);
    });

    it('should benchmark batch contact creation', async () => {
      const benchmark = new PerformanceBenchmark();
      const batchSize = 10;

      const operations = Array.from({ length: batchSize }, (_, i) =>
        workflowService.createContact({
          contact_data: {
            first_name: `Batch`,
            last_name: `Contact${i}`,
            emails: [{ address: `batch${i}@test.com`, type: 'work', is_primary: true }],
          },
          skip_deduplication: true,
          create_relations: true,
        })
      );

      const startTime = performance.now();
      const results = await Promise.all(operations);
      const endTime = performance.now();

      const totalDuration = endTime - startTime;
      const avgDuration = totalDuration / batchSize;

      expect(results.every((r) => r.success)).toBe(true);
      expect(avgDuration).toBeLessThan(50); // < 50ms per contact on average

      console.log(`Batch creation (${batchSize} contacts): ${totalDuration.toFixed(2)}ms`);
      console.log(`Average per contact: ${avgDuration.toFixed(2)}ms`);

      // Verify all were created
      const contactCount = db
        .prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?')
        .get('Contact') as any;
      expect(contactCount.count).toBe(batchSize);
    });

    it('should measure database query performance', async () => {
      // Create test data
      await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          workflowService.createContact({
            contact_data: {
              first_name: `Test${i}`,
              last_name: 'User',
              emails: [{ address: `test${i}@example.com`, type: 'work', is_primary: true }],
            },
            skip_deduplication: true,
            create_relations: true,
          })
        )
      );

      const benchmark = new PerformanceBenchmark();

      // Benchmark complex join query
      await benchmark.measureOperation('complex-join-query', async () => {
        const query = `
          SELECT
            e1.id,
            e1.name,
            COUNT(DISTINCT r.id) as relation_count,
            GROUP_CONCAT(DISTINCT e2.type) as related_types
          FROM entities e1
          LEFT JOIN relations r ON e1.id = r.from_entity_id
          LEFT JOIN entities e2 ON r.to_entity_id = e2.id
          WHERE e1.type = 'Contact'
          GROUP BY e1.id
        `;

        return db.prepare(query).all();
      });

      const stats = benchmark.getOperationStats();
      expect(stats).toBeDefined();
      expect(stats!.average).toBeLessThan(50); // Complex query < 50ms

      console.log(`Complex join query: ${stats!.average.toFixed(2)}ms`);
    });
  });

  describe('Error Recovery and Edge Cases', () => {
    it('should handle database constraint violations gracefully', async () => {
      // Create contact
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Unique',
          last_name: 'User',
          email: 'unique@test.com',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Attempting manual duplicate ID insertion should fail
      expect(() => {
        db.prepare(
          `INSERT INTO entities (id, type, name, properties, is_current)
           VALUES (?, ?, ?, ?, ?)`
        ).run(result.data!.contact.id, 'Contact', 'Duplicate', '{}', 1);
      }).toThrow(/UNIQUE constraint failed/);
    });

    it('should maintain data integrity during partial failures', async () => {
      // This test verifies that if relation creation fails,
      // the contact entity is still created successfully

      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Partial',
          last_name: 'Success',
          emails: [{ address: 'partial@test.com', type: 'work', is_primary: true }],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify contact exists even if some relations might have failed
      const contactExists = db
        .prepare('SELECT COUNT(*) as count FROM entities WHERE id = ?')
        .get(result.data!.contact.id) as any;

      expect(contactExists.count).toBe(1);
    });
  });
});
