/**
 * ContactWorkflowService Transaction Rollback Integration Tests
 *
 * Validates transaction rollback behavior for contact creation workflows
 * with validation failures, entity creation failures, and relationship failures.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../src/services/kg/workflows/ContactRelationService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../src/services/kg/ValidationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../src/types/services';

vi.unmock('better-sqlite3');

describe('ContactWorkflowService - Transaction Rollback', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let contactWorkflowService: ContactWorkflowService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;

  beforeEach(async () => {
    // Create in-memory test database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON'); // CRITICAL for referential integrity

    // Initialize Knowledge Graph schema
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT,
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata TEXT,
        is_encrypted INTEGER DEFAULT 0,
        encryption_key_id TEXT,
        encrypted_properties BLOB,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        source_metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        observation_type TEXT NOT NULL,
        value TEXT NOT NULL,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      -- Indexes for performance
      CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
      CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
      CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
      CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
    `);

    // Create DatabaseService wrapper
    dbService = {
      db,
      get: (sql: string, params?: any[]) => db.prepare(sql).get(params),
      all: (sql: string, params?: any[]) => db.prepare(sql).all(params),
      run: (sql: string, params?: any[]) => {
        const stmt = db.prepare(sql);
        const info = stmt.run(params);
        return Promise.resolve({
          changes: info.changes,
          lastID: info.lastInsertRowid,
        });
      },
      prepare: (sql: string) => db.prepare(sql),
      isConnected: () => true,
      initialize: async () => {}, // No-op for in-memory database
    } as any;

    // Initialize services
    entityService = new EntityService(dbService);
    relationshipService = new RelationshipService(dbService);
    searchService = new SearchService(dbService);
    validationService = new ValidationService();
    transactionManager = new TransactionManager(dbService);

    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();

    // Create ContactRelationService
    const contactRelationService = new ContactRelationService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );
    await contactRelationService.initialize();

    contactWorkflowService = new ContactWorkflowService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService
    );
  });

  afterEach(() => {
    db.close();
  });

  describe('Validation Failure Rollback', () => {
    test('should not create any entities when validation fails', async () => {
      const initialCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };

      // Mock validation to fail
      vi.spyOn(validationService, 'validateContactForm').mockReturnValue({
        isValid: false,
        errors: [
          {
            field: 'first_name',
            message: 'First name is required',
            code: 'REQUIRED',
          },
        ],
      });

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: '',
          last_name: 'Doe',
          emails: [{ address: 'test@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name is required');

      // Verify no entities were created
      const finalCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(finalCount.count).toBe(initialCount.count);
    });

    test('should not create any entities when email validation fails', async () => {
      const initialCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };

      // Mock email entity validation to fail
      const originalValidateEntity =
        validationService.validateEntity.bind(validationService);
      vi.spyOn(validationService, 'validateEntity').mockImplementation(
        (type, data) => {
          if (type === 'Email') {
            return {
              isValid: false,
              errors: [
                {
                  field: 'address',
                  message: 'Invalid email format',
                  code: 'INVALID_EMAIL',
                },
              ],
            };
          }
          return originalValidateEntity(type, data);
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'invalid-email', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);

      // Verify no entities were created (not even the contact)
      const finalCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(finalCount.count).toBe(initialCount.count);
    });

    test('should not create any entities when phone validation fails', async () => {
      const initialCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };

      // Mock phone entity validation to fail
      const originalValidateEntity =
        validationService.validateEntity.bind(validationService);
      vi.spyOn(validationService, 'validateEntity').mockImplementation(
        (type, data) => {
          if (type === 'Phone') {
            return {
              isValid: false,
              errors: [
                {
                  field: 'number',
                  message: 'Invalid phone format',
                  code: 'INVALID_PHONE',
                },
              ],
            };
          }
          return originalValidateEntity(type, data);
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          phones: [{ number: 'invalid', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);

      // Verify no entities were created
      const finalCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(finalCount.count).toBe(initialCount.count);
    });
  });

  describe('Entity Creation Failure Rollback', () => {
    test('should rollback contact when email entity creation fails', async () => {
      const initialCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };

      // Mock entity service to fail on email creation
      let createCallCount = 0;
      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementation(
        async (options) => {
          createCallCount++;
          if (createCallCount === 1) {
            // First call succeeds (contact)
            return originalCreateEntity(options);
          } else {
            // Second call fails (email)
            return {
              success: false,
              error: 'Email entity creation failed',
              data: null,
            };
          }
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'john@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);

      // Verify no entities were created (rollback occurred)
      const finalCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(finalCount.count).toBe(initialCount.count);
    });

    test('should rollback contact when phone entity creation fails', async () => {
      const initialCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };

      // Mock to fail on phone creation
      let createCallCount = 0;
      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementation(
        async (options) => {
          createCallCount++;
          if (createCallCount === 1) {
            // First call succeeds (contact)
            return originalCreateEntity(options);
          } else {
            // Second call fails (phone)
            return {
              success: false,
              error: 'Phone entity creation failed',
              data: null,
            };
          }
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          phones: [{ number: '+33142868200', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);

      // Verify rollback
      const finalCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(finalCount.count).toBe(initialCount.count);
    });

    test('should rollback all entities when multiple email creation fails', async () => {
      const initialCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };

      // Fail on third entity (second email)
      let createCallCount = 0;
      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementation(
        async (options) => {
          createCallCount++;
          if (createCallCount <= 2) {
            // Contact + first email succeed
            return originalCreateEntity(options);
          } else {
            // Second email fails
            return {
              success: false,
              error: 'Second email creation failed',
              data: null,
            };
          }
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            { address: 'john1@example.com', is_primary: true },
            { address: 'john2@example.com', is_primary: false },
          ],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);

      // Verify complete rollback (no partial state)
      const finalCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(finalCount.count).toBe(initialCount.count);
    });
  });

  describe('Relationship Creation Failure Rollback', () => {
    test('should rollback contact and email when relationship creation fails', async () => {
      const initialEntityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      const initialRelationCount = db
        .prepare('SELECT COUNT(*) as count FROM relations')
        .get() as { count: number };

      // Mock relationship service to fail
      vi.spyOn(relationshipService, 'createRelation').mockResolvedValue({
        success: false,
        error: 'Relationship creation failed',
        data: null,
      });

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'john@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);

      // Verify complete rollback
      const finalEntityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      const finalRelationCount = db
        .prepare('SELECT COUNT(*) as count FROM relations')
        .get() as { count: number };

      expect(finalEntityCount.count).toBe(initialEntityCount.count);
      expect(finalRelationCount.count).toBe(initialRelationCount.count);
    });

    test('should rollback when phone relationship creation fails', async () => {
      const initialEntityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };

      // Mock to fail only on phone relationships
      const originalCreateRelation =
        relationshipService.createRelation.bind(relationshipService);
      vi.spyOn(relationshipService, 'createRelation').mockImplementation(
        async (options) => {
          if (options.type === 'has_phone') {
            return {
              success: false,
              error: 'Phone relationship failed',
              data: null,
            };
          }
          return originalCreateRelation(options);
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          phones: [{ number: '+33142868200', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);

      // Verify rollback
      const finalEntityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(finalEntityCount.count).toBe(initialEntityCount.count);
    });
  });

  describe('Mixed Failure Scenarios', () => {
    test('should rollback complex contact with emails, phones, and company', async () => {
      const initialEntityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };

      // Create a company first
      const companyResult = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Acme Corp' },
      });
      expect(companyResult.success).toBe(true);

      // Mock to fail on second phone creation
      let createCallCount = 0;
      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementation(
        async (options) => {
          createCallCount++;
          // Contact + 2 emails + 1 phone succeed, second phone fails
          if (createCallCount <= 4) {
            return originalCreateEntity(options);
          } else {
            return { success: false, error: 'Second phone failed', data: null };
          }
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            { address: 'john1@example.com', is_primary: true },
            { address: 'john2@example.com', is_primary: false },
          ],
          phones: [
            { number: '+33142868200', is_primary: true },
            { number: '+33142868201', is_primary: false },
          ],
        },
        company_id: companyResult.data!.id,
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);

      // Verify only the company exists (contact and all related entities rolled back)
      const finalEntityCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(finalEntityCount.count).toBe(initialEntityCount.count + 1); // Only company
    });
  });

  describe('Retry Logic on Transient Failures', () => {
    test('should retry and succeed on database lock errors', async () => {
      let lockAttempts = 0;
      const maxLockAttempts = 2;

      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      vi.spyOn(entityService, 'createEntity').mockImplementation(
        async (options) => {
          lockAttempts++;
          if (lockAttempts <= maxLockAttempts) {
            // Simulate database lock (retryable error)
            return { success: false, error: 'database is locked', data: null };
          }
          return originalCreateEntity(options);
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Retry',
          last_name: 'Test',
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      expect(lockAttempts).toBe(maxLockAttempts + 1);
    });

    test('should not retry non-retryable validation errors', async () => {
      let validateCallCount = 0;

      vi.spyOn(validationService, 'validateContactForm').mockImplementation(
        () => {
          validateCallCount++;
          return {
            isValid: false,
            errors: [
              {
                field: 'email',
                message: 'Invalid email',
                code: 'INVALID_EMAIL',
              },
            ],
          };
        }
      );

      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'invalid', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);
      expect(validateCallCount).toBe(1); // Should not retry validation errors
    });
  });

  describe('Foreign Key Constraint Enforcement', () => {
    test('should prevent orphaned relationships when contact is deleted', async () => {
      // Create contact with email
      const result = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'john@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(true);
      const contactId = result.data!.contact_id;

      // Verify relationship exists
      const relationsBefore = db
        .prepare('SELECT COUNT(*) as count FROM relations')
        .get() as { count: number };
      expect(relationsBefore.count).toBeGreaterThan(0);

      // Delete contact
      await entityService.deleteEntity(contactId);

      // Verify cascading delete removed relationships
      const relationsAfter = db
        .prepare('SELECT COUNT(*) as count FROM relations')
        .get() as { count: number };
      expect(relationsAfter.count).toBe(0);
    });
  });
});
