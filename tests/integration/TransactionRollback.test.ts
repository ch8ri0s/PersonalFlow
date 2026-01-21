/**
 * Transaction Rollback Tests
 *
 * Critical tests to ensure data integrity across Knowledge Graph operations.
 * These tests verify that failed operations don't leave orphaned entities
 * or broken relationships in the database.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { DatabaseService } from '../../src/types/services';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { ContactWorkflowOrchestrator } from '../../src/services/contact-simplified/ContactWorkflowOrchestrator';
import { CompanyWorkflowOrchestrator } from '../../src/services/company/CompanyWorkflowOrchestrator';
import { TagWorkflowOrchestrator } from '../../src/services/tag/TagWorkflowOrchestrator';
import { WorkflowService } from '../../src/services/kg/WorkflowService';
import { ContactIntelligenceService } from '../../src/services/contact-simplified/ContactIntelligenceService';
import { ContactKnowledgeGraphAdapter } from '../../src/services/contact-simplified/ContactKnowledgeGraphAdapter';
// Removed KGTestUtils import - we'll initialize manually
import Database from 'better-sqlite3';

describe('Transaction Rollback Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let transactionManager: TransactionManager;
  let contactOrchestrator: ContactWorkflowOrchestrator;
  let companyOrchestrator: CompanyWorkflowOrchestrator;
  let tagOrchestrator: TagWorkflowOrchestrator;
  let workflowService: WorkflowService;

  beforeEach(async () => {
    // Create in-memory test database
    db = new Database(':memory:');
    dbService = { db } as DatabaseService;

    // Initialize database schema manually
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        observation_type TEXT NOT NULL,
        value TEXT NOT NULL,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        metadata JSON,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id)
      );
    `);

    entityService = new EntityService(dbService);
    relationshipService = new RelationshipService(dbService);
    searchService = new SearchService(dbService);
    transactionManager = new TransactionManager(dbService);

    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();

    // Initialize orchestrators with database service for transactions
    const intelligence = {} as ContactIntelligenceService; // Mock for tests
    const kgAdapter = {} as ContactKnowledgeGraphAdapter; // Mock for tests
    const companyService = {} as any; // Mock for tests

    contactOrchestrator = new ContactWorkflowOrchestrator(
      entityService,
      relationshipService,
      searchService,
      intelligence,
      kgAdapter,
      companyService,
      dbService // Provide DB service for TransactionManager
    );

    companyOrchestrator = new CompanyWorkflowOrchestrator(
      entityService,
      relationshipService,
      searchService,
      dbService // Provide DB service for TransactionManager
    );

    tagOrchestrator = new TagWorkflowOrchestrator(
      entityService,
      relationshipService,
      searchService,
      dbService // Provide DB service for TransactionManager
    );

    workflowService = new WorkflowService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      {} // Mock intelligence service
    );

    await workflowService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('ContactWorkflowOrchestrator Transaction Rollback', () => {
    it('should rollback all entities on contact creation failure', async () => {
      // Track initial entity count
      const initialEntities = await entityService.getAll();
      const initialCount = initialEntities.data?.length || 0;

      // Mock entity service to fail after creating contact
      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      let createCallCount = 0;

      entityService.createEntity = async (options: any) => {
        createCallCount++;
        if (createCallCount === 1) {
          // First call succeeds (contact entity)
          return originalCreateEntity(options);
        } else {
          // Second call fails (email/phone entity)
          return { success: false, error: 'Simulated failure', data: null };
        }
      };

      // Attempt to create contact with email - should fail and rollback
      const result = await contactOrchestrator.executeCreateWorkflow({
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
      });

      // Should fail
      expect(result.success).toBe(false);

      // Check that no orphaned entities were created
      const finalEntities = await entityService.getAll();
      const finalCount = finalEntities.data?.length || 0;

      expect(finalCount).toBe(initialCount);
    });

    it('should rollback on relationship creation failure', async () => {
      // Track initial counts
      const initialEntities = await entityService.getAll();
      const initialRelations = await relationshipService.getAll();

      const initialEntityCount = initialEntities.data?.length || 0;
      const initialRelationCount = initialRelations.data?.length || 0;

      // Mock relationship service to fail
      const originalAddEmail =
        relationshipService.addEmailToContact.bind(relationshipService);
      relationshipService.addEmailToContact = async () => {
        return {
          success: false,
          error: 'Simulated relationship failure',
          data: null,
        };
      };

      // Attempt contact creation
      const result = await contactOrchestrator.executeCreateWorkflow({
        information: {
          firstName: 'Jane',
          lastName: 'Smith',
          emails: [{ value: 'jane@example.com', isPrimary: true }],
        },
      });

      // Should fail
      expect(result.success).toBe(false);

      // Check counts haven't changed
      const finalEntities = await entityService.getAll();
      const finalRelations = await relationshipService.getAll();

      expect(finalEntities.data?.length || 0).toBe(initialEntityCount);
      expect(finalRelations.data?.length || 0).toBe(initialRelationCount);
    });

    it('should retry and succeed on transient failures', async () => {
      let failureCount = 0;
      const maxFailures = 2; // Should succeed on third try

      // Mock entity service to fail first two times
      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      entityService.createEntity = async (options: any) => {
        failureCount++;
        if (failureCount <= maxFailures) {
          // Simulate database lock error (retryable)
          return { success: false, error: 'database is locked', data: null };
        }
        return originalCreateEntity(options);
      };

      // Should eventually succeed
      const result = await contactOrchestrator.executeCreateWorkflow({
        information: {
          firstName: 'Retry',
          lastName: 'Test',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBeDefined();
    });
  });

  describe('CompanyWorkflowOrchestrator Transaction Rollback', () => {
    it('should rollback company creation with tag relationships on failure', async () => {
      // Pre-create a tag
      const tagResult = await entityService.createEntity({
        type: 'Tag',
        data: { name: 'Technology', description: 'Tech companies' },
      });
      expect(tagResult.success).toBe(true);

      const tagId = tagResult.data!.id;

      // Track initial counts
      const initialEntities = await entityService.getAll();
      const initialRelations = await relationshipService.getAll();

      const initialEntityCount = initialEntities.data?.length || 0;
      const initialRelationCount = initialRelations.data?.length || 0;

      // Mock relationship service to fail tag relationships
      const originalCreateRelation =
        relationshipService.createRelation.bind(relationshipService);
      relationshipService.createRelation = async (options: any) => {
        if (options.type === 'tagged_with') {
          return {
            success: false,
            error: 'Tag relationship failed',
            data: null,
          };
        }
        return originalCreateRelation(options);
      };

      // Attempt company creation with tags
      const result = await companyOrchestrator.executeCreateWorkflow({
        information: {
          name: 'Acme Corp',
          domain: 'acme.com',
          industry: 'Technology',
        },
        tags: {
          tagIds: [tagId],
          skipTagging: false,
        },
      });

      // Should fail
      expect(result.success).toBe(false);

      // Check that company entity was not created (rolled back)
      const finalEntities = await entityService.getAll();
      const finalRelations = await relationshipService.getAll();

      // Should only have the pre-created tag (no new company entity)
      expect(finalEntities.data?.length || 0).toBe(initialEntityCount);
      expect(finalRelations.data?.length || 0).toBe(initialRelationCount);
    });

    it('should rollback company merge operations on failure', async () => {
      // Create two test companies
      const company1 = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Company One', employees: 100 },
      });
      const company2 = await entityService.createEntity({
        type: 'Company',
        data: { name: 'Company Two', employees: 50 },
      });

      expect(company1.success && company2.success).toBe(true);

      // Mock update to fail
      const originalUpdate = entityService.updateEntity.bind(entityService);
      entityService.updateEntity = async () => {
        return { success: false, error: 'Update failed', data: null };
      };

      // Attempt merge - should fail and rollback
      const result = await companyOrchestrator.mergeCompanies({
        primaryCompanyId: company1.data!.id,
        duplicateCompanyId: company2.data!.id,
        preserveRelationships: true,
      });

      expect(result.success).toBe(false);

      // Both companies should still exist unchanged
      const company1After = await entityService.getEntity(company1.data!.id);
      const company2After = await entityService.getEntity(company2.data!.id);

      expect(company1After.success && company2After.success).toBe(true);
      expect(company1After.data?.properties.employees).toBe(100);
      expect(company2After.data?.properties.employees).toBe(50);
    });
  });

  describe('TagWorkflowOrchestrator Transaction Rollback', () => {
    it('should rollback tag hierarchy creation on failure', async () => {
      // Create parent tag
      const parentTag = await entityService.createEntity({
        type: 'Tag',
        data: { name: 'Parent Tag' },
      });
      expect(parentTag.success).toBe(true);

      const initialCount = (await entityService.getAll()).data?.length || 0;

      // Mock relationship creation to fail
      const originalCreateRelation =
        relationshipService.createRelation.bind(relationshipService);
      relationshipService.createRelation = async (options: any) => {
        if (options.type === 'child_of') {
          return {
            success: false,
            error: 'Hierarchy relationship failed',
            data: null,
          };
        }
        return originalCreateRelation(options);
      };

      // Attempt to create child tag with parent relationship
      const result = await tagOrchestrator.executeCreateWorkflow({
        information: {
          name: 'Child Tag',
          description: 'A child tag',
          parent_tag_id: parentTag.data!.id,
        },
      });

      // Should fail
      expect(result.success).toBe(false);

      // Should not have created the child tag entity
      const finalCount = (await entityService.getAll()).data?.length || 0;
      expect(finalCount).toBe(initialCount); // Only parent tag should exist
    });

    it('should rollback bulk tagging operations on partial failure', async () => {
      // Create entities to tag
      const contact1 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });
      const contact2 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Jane', last_name: 'Smith' },
      });
      const tag = await entityService.createEntity({
        type: 'Tag',
        data: { name: 'VIP' },
      });

      expect(contact1.success && contact2.success && tag.success).toBe(true);

      const initialRelationCount =
        (await relationshipService.getAll()).data?.length || 0;

      // Mock to fail on second relationship
      let relationCallCount = 0;
      const originalCreateRelation =
        relationshipService.createRelation.bind(relationshipService);
      relationshipService.createRelation = async (options: any) => {
        relationCallCount++;
        if (relationCallCount === 2) {
          return {
            success: false,
            error: 'Second relationship failed',
            data: null,
          };
        }
        return originalCreateRelation(options);
      };

      // Attempt bulk tagging - should rollback each entity's transaction individually
      const result = await tagOrchestrator.bulkTagEntities({
        entity_ids: [contact1.data!.id, contact2.data!.id],
        tag_ids: [tag.data!.id],
      });

      // Should have mixed results - first contact succeeds, second fails
      expect(result.success).toBe(true);
      expect(result.data?.successfully_tagged).toBe(1);
      expect(result.data?.failed).toBe(1);

      // Should have exactly one new relationship (first contact only)
      const finalRelationCount =
        (await relationshipService.getAll()).data?.length || 0;
      expect(finalRelationCount).toBe(initialRelationCount + 1);
    });
  });

  describe('WorkflowService Transaction Rollback', () => {
    it('should rollback contact creation workflow on relation creation failure', async () => {
      const initialEntityCount =
        (await entityService.getAll()).data?.length || 0;

      // Mock relation creation to fail
      const originalAddEmail =
        relationshipService.addEmailToContact.bind(relationshipService);
      relationshipService.addEmailToContact = async () => {
        return { success: false, error: 'Email relation failed', data: null };
      };

      // Attempt contact creation with automatic relation creation
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        create_relations: true,
      });

      // Should fail
      expect(result.success).toBe(false);

      // No entities should have been created
      const finalEntityCount = (await entityService.getAll()).data?.length || 0;
      expect(finalEntityCount).toBe(initialEntityCount);
    });

    it('should rollback entity merge workflow on partial failure', async () => {
      // Create entities to merge
      const entity1 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'John', email: 'john@example.com' },
      });
      const entity2 = await entityService.createEntity({
        type: 'Contact',
        data: { first_name: 'Johnny', phone: '123-456-7890' },
      });

      expect(entity1.success && entity2.success).toBe(true);

      // Mock update to fail
      const originalUpdate = entityService.updateEntity.bind(entityService);
      entityService.updateEntity = async () => {
        return { success: false, error: 'Merge update failed', data: null };
      };

      const initialEntityCount =
        (await entityService.getAll()).data?.length || 0;

      // Attempt merge
      const result = await workflowService.mergeEntities({
        primary_entity_id: entity1.data!.id,
        duplicate_entity_ids: [entity2.data!.id],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(false);

      // Both entities should still exist unchanged
      const finalEntityCount = (await entityService.getAll()).data?.length || 0;
      expect(finalEntityCount).toBe(initialEntityCount);

      // Verify original data is unchanged
      const entity1After = await entityService.getEntity(entity1.data!.id);
      const entity2After = await entityService.getEntity(entity2.data!.id);

      expect(entity1After.data?.properties.email).toBe('john@example.com');
      expect(entity2After.data?.properties.phone).toBe('123-456-7890');
    });
  });

  describe('Cross-Service Transaction Coordination', () => {
    it('should maintain consistency across service boundaries', async () => {
      // This test simulates a complex workflow that spans multiple services
      const initialEntityCount =
        (await entityService.getAll()).data?.length || 0;
      const initialRelationCount =
        (await relationshipService.getAll()).data?.length || 0;

      // Create a workflow that creates company, contact, and relationships
      const workflowSteps = [
        // Create company
        async () => {
          return await companyOrchestrator.executeCreateWorkflow({
            information: {
              name: 'Test Corp',
              industry: 'Technology',
            },
          });
        },
        // Create contact
        async (companyResult: any) => {
          return await contactOrchestrator.executeCreateWorkflow({
            information: {
              firstName: 'Employee',
              lastName: 'One',
            },
            company: {
              company: {
                id: companyResult.companyId,
                name: 'Test Corp',
              },
              employment: {
                title: 'Engineer',
                isCurrent: true,
              },
            },
          });
        },
      ];

      let stepResults: any[] = [];
      let stepIndex = 0;

      try {
        // Execute first step
        stepResults[0] = await workflowSteps[0]();
        expect(stepResults[0].success).toBe(true);
        stepIndex++;

        // Mock the second step to fail
        const originalExecuteCreate =
          contactOrchestrator.executeCreateWorkflow.bind(contactOrchestrator);
        contactOrchestrator.executeCreateWorkflow = async () => {
          return {
            success: false,
            error: 'Contact creation failed',
            data: null,
          };
        };

        // Execute second step - should fail
        stepResults[1] = await workflowSteps[1](stepResults[0].data);
        expect(stepResults[1].success).toBe(false);

        // The company should still exist (independent transaction)
        // but no contact should have been created
        const finalEntityCount =
          (await entityService.getAll()).data?.length || 0;
        const finalRelationCount =
          (await relationshipService.getAll()).data?.length || 0;

        // Should have company but no contact
        expect(finalEntityCount).toBe(initialEntityCount + 1);
        expect(finalRelationCount).toBe(initialRelationCount);
      } catch (error) {
        // Cleanup any partial results
        for (let i = stepIndex - 1; i >= 0; i--) {
          if (stepResults[i]?.success && stepResults[i].data?.companyId) {
            await entityService.deleteEntity(stepResults[i].data.companyId);
          }
        }
        throw error;
      }
    });
  });

  describe('Transaction Performance and Deadlock Handling', () => {
    it('should handle deadlock scenarios with retry logic', async () => {
      let lockAttempts = 0;
      const maxLockAttempts = 2;

      // Mock database to simulate deadlock
      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      entityService.createEntity = async (options: any) => {
        lockAttempts++;
        if (lockAttempts <= maxLockAttempts) {
          return { success: false, error: 'database is locked', data: null };
        }
        return originalCreateEntity(options);
      };

      // Should retry and eventually succeed
      const result = await contactOrchestrator.executeCreateWorkflow({
        information: {
          firstName: 'Deadlock',
          lastName: 'Test',
        },
      });

      expect(result.success).toBe(true);
      expect(lockAttempts).toBe(maxLockAttempts + 1);
    });

    it('should handle non-retryable errors immediately', async () => {
      let errorAttempts = 0;

      // Mock to return non-retryable error
      const originalCreateEntity =
        entityService.createEntity.bind(entityService);
      entityService.createEntity = async () => {
        errorAttempts++;
        return { success: false, error: 'validation failed', data: null };
      };

      // Should fail immediately without retries
      const result = await contactOrchestrator.executeCreateWorkflow({
        information: {
          firstName: 'Validation',
          lastName: 'Failure',
        },
      });

      expect(result.success).toBe(false);
      expect(errorAttempts).toBe(1); // Should not retry validation errors
    });
  });
});
