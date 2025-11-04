/**
 * ContactWorkflowService Code Quality Tests
 *
 * Strict TDD tests for code quality improvements:
 * - Type safety violations
 * - Input validation
 * - Error handling consistency
 * - Missing method implementations
 *
 * These tests MUST FAIL initially and then pass after implementation.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../../../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../../../../src/services/kg/workflows/ContactRelationService';
import { EntityService } from '../../../../../src/services/kg/EntityService';
import { RelationshipService } from '../../../../../src/services/kg/RelationshipService';
import { SearchService } from '../../../../../src/services/kg/SearchService';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import { KG_SCHEMA } from '../../../../setup/testSchema';
import type { DatabaseService } from '../../../../../src/types/services';

describe.sequential('ContactWorkflowService - Code Quality Tests', () => {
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

  async function setupDatabase() {
    db = new Database(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(KG_SCHEMA);
    db.pragma('journal_mode = DELETE');
    db.pragma('synchronous = OFF');

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    } as DatabaseService;

    const transactionDb = {
      run: async (sql: string) => {
        db.exec(sql);
      },
      get: (sql: string) => db.prepare(sql).get(),
      all: (sql: string) => db.prepare(sql).all(),
      prepare: (sql: string) => db.prepare(sql),
      beginTransaction: () => db.exec('BEGIN TRANSACTION'),
      commit: () => db.exec('COMMIT'),
      rollback: () => db.exec('ROLLBACK'),
    };

    entityService = new EntityService(dbService);
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('US');
    transactionManager = new TransactionManager(transactionDb);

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

    workflowService = new ContactWorkflowService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService,
      mockOpikService
    );

    await workflowService.initialize();
  }

  async function cleanupDatabase() {
    if (entityService) await entityService.shutdown();
    if (relationshipService) await relationshipService.shutdown();
    if (searchService) await searchService.shutdown();
    if (workflowService) await workflowService.shutdown();
    if (db) db.close();
  }

  beforeEach(async () => {
    await setupDatabase();
  });

  afterEach(async () => {
    await cleanupDatabase();
  });

  describe('Input Validation', () => {
    it('should validate contactId format in updateContact', async () => {
      // Test with invalid UUID format
      const result = await workflowService.updateContact('invalid-id', {
        contact_data: {
          first_name: 'Updated',
        },
      });

      // Should return error in ServiceResult, not throw
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('Invalid contact ID format');
    });

    it('should validate contactId exists in updateContact', async () => {
      // Test with valid UUID format but non-existent contact
      const nonExistentId = 'cont-00000000-0000-0000-0000-000000000000';
      const result = await workflowService.updateContact(nonExistentId, {
        contact_data: {
          first_name: 'Updated',
        },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('not found');
    });

    it('should handle null arrays gracefully in updateContact', async () => {
      // Create a contact first
      const createResult = await workflowService.createContact({
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
        },
        skip_deduplication: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      // Try to update with null arrays (TypeScript might allow this)
      const updateResult = await workflowService.updateContact(contactId, {
        // @ts-expect-error Testing runtime validation
        add_emails: null,
        // @ts-expect-error Testing runtime validation
        add_phones: null,
        // @ts-expect-error Testing runtime validation
        add_video_accounts: null,
      });

      // Should handle gracefully without crashing
      expect(updateResult.success).toBe(true);
    });

    it('should validate email addresses in add_emails array', async () => {
      const createResult = await workflowService.createContact({
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
        },
        skip_deduplication: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      const updateResult = await workflowService.updateContact(contactId, {
        add_emails: [
          {
            address: 'not-a-valid-email',
            is_primary: true,
          },
        ],
      });

      expect(updateResult.success).toBe(false);
      expect(updateResult.error).toBeDefined();
      expect(updateResult.error).toContain('Invalid email');
    });

    it('should validate phone numbers in add_phones array', async () => {
      const createResult = await workflowService.createContact({
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
        },
        skip_deduplication: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      const updateResult = await workflowService.updateContact(contactId, {
        add_phones: [
          {
            number: '123', // Too short to be valid
            is_primary: true,
          },
        ],
      });

      expect(updateResult.success).toBe(false);
      expect(updateResult.error).toBeDefined();
      expect(updateResult.error).toContain('Invalid phone');
    });
  });

  describe('Error Handling Consistency', () => {
    it('should return ServiceResult on all errors, not throw exceptions', async () => {
      // Force a database error by trying to update a non-existent contact
      const result = await workflowService.updateContact(
        'cont-99999999-9999-9999-9999-999999999999',
        {
          contact_data: {
            first_name: 'Test',
          },
        }
      );

      // Should return ServiceResult with success: false
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('error');
      expect(result).toHaveProperty('data');
      expect(result.success).toBe(false);
    });

    it('should handle transaction rollback gracefully', async () => {
      const createResult = await workflowService.createContact({
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
        },
        skip_deduplication: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      // Try to add invalid email that should fail validation mid-transaction
      const updateResult = await workflowService.updateContact(contactId, {
        contact_data: {
          first_name: 'Updated',
        },
        add_emails: [
          { address: 'valid@example.com', is_primary: true },
          { address: 'invalid-email', is_primary: false },
        ],
      });

      // Transaction should roll back, contact should be unchanged
      expect(updateResult.success).toBe(false);

      // Verify contact wasn't partially updated
      const contactResult = await entityService.getEntity(contactId);
      expect(contactResult.data?.properties.first_name).toBe('Test');
    });
  });

  describe('ContactRelationService Integration', () => {
    it('should have updateContactRelationProperties method in ContactRelationService', async () => {
      // Create contact with email
      const createResult = await workflowService.createContact({
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
          emails: [
            {
              address: 'test@example.com',
              is_primary: true,
              type: 'work',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      // Get the email entity ID
      const emailRelation = createResult.data!.created_relations.find(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelation).toBeDefined();
      const emailId = emailRelation!.to_entity_id;

      // Test updating email relation properties
      const updateResult = await workflowService.updateContact(contactId, {
        update_emails: [
          {
            id: emailId,
            is_primary: false, // Change from primary to non-primary
            type: 'personal',
          },
        ],
      });

      expect(updateResult.success).toBe(true);

      // Verify the relation properties were updated
      const relationsResult = await relationshipService.queryRelations({
        from_entity_id: contactId,
      });

      expect(relationsResult.success).toBe(true);
      const updatedEmailRelation = relationsResult.data?.find(
        (r: any) => r.to_entity_id === emailId && r.relation_type === 'has_email'
      );

      expect(updatedEmailRelation).toBeDefined();
      expect(updatedEmailRelation?.properties.is_primary).toBe(false);
      expect(updatedEmailRelation?.properties.type).toBe('personal');
    });

    it('should verify ContactRelationService has all required helper methods', () => {
      // Verify all methods used by ContactWorkflowService exist
      expect(typeof contactRelationService.createEmailEntity).toBe('function');
      expect(typeof contactRelationService.createPhoneEntity).toBe('function');
      expect(typeof contactRelationService.createVideoAccountEntity).toBe(
        'function'
      );
      expect(typeof contactRelationService.createContactRelation).toBe(
        'function'
      );
      expect(typeof contactRelationService.removeContactRelation).toBe(
        'function'
      );
      expect(typeof contactRelationService.isEntityOrphaned).toBe('function');
      expect(typeof contactRelationService.updateContactRelationProperties).toBe(
        'function'
      );
    });
  });

  describe('Type Safety', () => {
    it('should accept only valid video platform types', async () => {
      const result = await workflowService.createContact({
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
          video_accounts: [
            {
              // @ts-expect-error Testing invalid platform type
              platform: 'invalid_platform',
              account_id: 'test123',
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      // Should validate platform type
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid video platform');
    });

    it('should enforce required fields in contact_data', async () => {
      // @ts-expect-error Testing missing required fields
      const result = await workflowService.createContact({
        contact_data: {
          // Missing first_name and last_name
          emails: [{ address: 'test@example.com', is_primary: true }],
        },
        skip_deduplication: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty string contactId gracefully', async () => {
      const result = await workflowService.updateContact('', {
        contact_data: {
          first_name: 'Test',
        },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid contact ID');
    });

    it('should handle undefined options in updateContact', async () => {
      const createResult = await workflowService.createContact({
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
        },
        skip_deduplication: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      // Call updateContact with minimal options
      const updateResult = await workflowService.updateContact(contactId, {});

      // Should succeed without making any changes
      expect(updateResult.success).toBe(true);
      expect(updateResult.data?.contact.id).toBe(contactId);
    });

    it('should prevent duplicate primary emails on same contact', async () => {
      const createResult = await workflowService.createContact({
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
          emails: [
            {
              address: 'email1@example.com',
              is_primary: true,
            },
          ],
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      // Try to add another primary email
      const updateResult = await workflowService.updateContact(contactId, {
        add_emails: [
          {
            address: 'email2@example.com',
            is_primary: true, // Second primary email
          },
        ],
      });

      // Should either:
      // 1. Reject the operation with error
      // 2. Auto-demote the existing primary email
      // Let's test for approach 1 (stricter validation)
      expect(updateResult.success).toBe(false);
      expect(updateResult.error).toContain('primary email already exists');
    });
  });
});
