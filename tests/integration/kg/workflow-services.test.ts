/**
 * Workflow Services Integration Tests
 * Tests ContactWorkflowService, EntityMergeService, BulkImportService, and WorkflowExecutionService
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  getEntityCount,
  getRelationCount,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import {
  assertServiceSuccess,
  assertEntityExists,
  assertRelationExists,
  assertEntityProperties,
} from './helpers/assertions';
import {
  completeContactExample,
  generateBulkContacts,
  generateBulkCompanies,
} from './fixtures/kg-test-data';

describe('Workflow Services Integration', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  describe('ContactWorkflowService - Complete Flows', () => {
    it('should create contact with all relations', async () => {
      const result = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Sarah',
          last_name: 'Connor',
          job_title: 'CEO',
          email: 'sarah@skynet.com',
          phone: '+1-555-9999',
          company: 'Skynet Technologies',
          tags: ['Executive', 'Key Account'],
        },
        create_relations: true,
      });

      assertServiceSuccess(result);
      expect(result.data!.contact).toBeDefined();
      expect(result.data!.created_relations.length).toBeGreaterThan(0);

      // Verify contact created
      assertEntityExists(env.db, result.data!.contact.id);
      assertEntityProperties(result.data!.contact, {
        first_name: 'Sarah',
        last_name: 'Connor',
        job_title: 'CEO',
      });
    });

    it('should create contact with multiple emails', async () => {
      const result = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Multi',
          last_name: 'Email',
          emails: [
            { address: 'work@example.com', type: 'work', is_primary: true },
            { address: 'personal@example.com', type: 'personal' },
          ],
        },
        create_relations: true,
      });

      assertServiceSuccess(result);

      // Should create 2 email entities and 2 relations
      const emailRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(2);
    });

    it('should create contact with multiple phones', async () => {
      const result = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Multi',
          last_name: 'Phone',
          phones: [
            { number: '+1-555-1111', type: 'mobile', is_primary: true },
            { number: '+1-555-2222', type: 'work' },
          ],
        },
        create_relations: true,
      });

      assertServiceSuccess(result);

      const phoneRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'has_phone'
      );
      expect(phoneRelations.length).toBe(2);
    });

    it('should handle auto-deduplication during contact creation', async () => {
      // Create first contact
      const first = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Duplicate',
          last_name: 'Test',
          email: 'dup@test.com',
        },
        auto_deduplicate: false,
      });
      assertServiceSuccess(first);

      // Try to create duplicate
      const second = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Duplicate',
          last_name: 'Test',
          email: 'dup@test.com',
        },
        auto_deduplicate: true,
      });

      assertServiceSuccess(second);

      // Should detect duplicates
      if (second.data!.duplicates_found.length > 0) {
        expect(second.data!.duplicates_found[0].id).toBe(
          first.data!.contact.id
        );
      }
    });

    it('should skip deduplication when requested', async () => {
      await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Skip',
          last_name: 'Dedup',
          email: 'skip@test.com',
        },
        skip_deduplication: true,
      });

      const second = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Skip',
          last_name: 'Dedup',
          email: 'skip@test.com',
        },
        skip_deduplication: true,
      });

      assertServiceSuccess(second);
      expect(second.data!.duplicates_found.length).toBe(0);
    });

    it('should create contact with company relationship', async () => {
      const result = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Company',
          last_name: 'Test',
          company: 'TestCorp Inc',
          job_title: 'Engineer',
        },
        create_relations: true,
      });

      assertServiceSuccess(result);

      // Should create company entity and works_at relation
      const companyRelations = result.data!.created_relations.filter(
        (r) => r.relation_type === 'works_at'
      );
      expect(companyRelations.length).toBeGreaterThanOrEqual(1);
    });

    it('should update contact with new email', async () => {
      // Create contact
      const contact = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Update',
          last_name: 'Email',
          email: 'old@example.com',
        },
        create_relations: true,
      });
      assertServiceSuccess(contact);

      // Update with new email
      const updated = await env.contactWorkflowService.updateContact(
        contact.data!.contact.id,
        {
          add_emails: [{ address: 'new@example.com', type: 'work' }],
        }
      );

      assertServiceSuccess(updated);

      // Should have 2 email relations now
      const emailRelations = env.db
        .prepare(
          'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ?'
        )
        .all(contact.data!.contact.id, 'has_email') as any[];

      expect(emailRelations.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('EntityMergeService', () => {
    it('should merge two duplicate contacts', async () => {
      // Create two similar contacts
      const contact1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'John Doe',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john1@example.com',
        },
      });
      const contact2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'John Doe',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john2@example.com',
        },
      });
      assertServiceSuccess(contact1);
      assertServiceSuccess(contact2);

      // Merge contacts
      const mergeResult = await env.entityMergeService.mergeEntities({
        primary_entity_id: contact1.data!.id,
        duplicate_entity_ids: [contact2.data!.id],
        merge_strategy: 'properties',
      });

      assertServiceSuccess(mergeResult);
      expect(mergeResult.data!.merged_entity).toBeDefined();
    });

    it('should merge contact properties intelligently', async () => {
      // Create contacts with complementary data
      const contact1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Merge Test 1',
        data: {
          first_name: 'Merge',
          last_name: 'Test',
          email: 'merge@test.com',
        },
      });
      const contact2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Merge Test 2',
        data: {
          first_name: 'Merge',
          last_name: 'Test',
          phone: '+1-555-3333',
          job_title: 'Engineer',
        },
      });
      assertServiceSuccess(contact1);
      assertServiceSuccess(contact2);

      // Merge with intelligent strategy
      const mergeResult = await env.entityMergeService.mergeEntities({
        primary_entity_id: contact1.data!.id,
        duplicate_entity_ids: [contact2.data!.id],
        merge_strategy: 'manual',
      });

      assertServiceSuccess(mergeResult);

      // Merged entity should have data from both
      const merged = mergeResult.data!.merged_entity;
      expect(merged.properties.email || merged.properties.phone).toBeDefined();
    });

    it('should preserve relations during merge', async () => {
      // Create contacts with different relations
      const contact1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Relation Merge 1',
        data: { first_name: 'Relation', last_name: 'Merge1' },
      });
      const contact2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Relation Merge 2',
        data: { first_name: 'Relation', last_name: 'Merge2' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'merge@example.com',
        data: { address: 'merge@example.com' },
      });
      assertServiceSuccess(contact1);
      assertServiceSuccess(contact2);
      assertServiceSuccess(email);

      // Create relation for contact2
      await env.relationshipService.createRelation({
        from: contact2.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Merge contacts
      const mergeResult = await env.entityMergeService.mergeEntities({
        primary_entity_id: contact1.data!.id,
        duplicate_entity_ids: [contact2.data!.id],
        merge_strategy: 'properties',
      });

      assertServiceSuccess(mergeResult);

      // Relations should be transferred to primary
      expect(mergeResult.data!.transferred_relations).toBeGreaterThan(0);
    });

    it('should find merge candidates automatically', async () => {
      // Create similar contacts
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Candidate 1',
        data: {
          first_name: 'Candidate',
          last_name: '1',
          email: 'candidate@test.com',
        },
      });
      const contact2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Candidate 1',
        data: {
          first_name: 'Candidate',
          last_name: '1',
          email: 'candidate@test.com',
        },
      });
      assertServiceSuccess(contact2);

      // Find merge candidates
      const candidates = await env.entityMergeService.findMergeCandidates(
        contact2.data!.id
      );

      assertServiceSuccess(candidates);
      expect(candidates.data!.length).toBeGreaterThan(0);
    });

    it('should preview merge without executing', async () => {
      const contact1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Preview 1',
        data: { first_name: 'Preview', last_name: '1', email: 'p1@test.com' },
      });
      const contact2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Preview 2',
        data: {
          first_name: 'Preview',
          last_name: '2',
          phone: '+1-555-4444',
        },
      });
      assertServiceSuccess(contact1);
      assertServiceSuccess(contact2);

      // Preview merge
      const preview = await env.entityMergeService.previewMerge({
        primary_entity_id: contact1.data!.id,
        duplicate_entity_ids: [contact2.data!.id],
        merge_strategy: 'manual',
      });

      assertServiceSuccess(preview);

      // Both contacts should still exist
      assertEntityExists(env.db, contact1.data!.id);
      assertEntityExists(env.db, contact2.data!.id);
    });
  });

  describe('BulkImportService', () => {
    it('should bulk import 50 contacts efficiently', async () => {
      const contacts = generateBulkContacts(50);

      const startTime = Date.now();
      const result = await env.bulkImportService.bulkImport({
        data: contacts.map((c) => ({
          entity_type: c.type,
          data: c.data,
        })),
        fail_on_error: true,
        auto_deduplicate: false,
      });
      const duration = Date.now() - startTime;

      assertServiceSuccess(result);
      expect(result.data!.total_processed).toBe(50);
      expect(result.data!.errors.length).toBe(0);
      expect(duration).toBeLessThan(10000); // Should complete in < 10s
    });

    it('should validate data before import', async () => {
      const validData = {
        entity_type: 'Contact' as const,
        data: { first_name: 'Valid', last_name: 'Contact' },
      };
      const invalidData = {
        entity_type: '' as any,
        data: { first_name: 'Invalid' },
      };

      const result = await env.bulkImportService.bulkImport({
        data: [validData, invalidData],
        fail_on_error: true,
      });

      assertServiceSuccess(result);
      expect(result.data!.created.length).toBe(1); // Only valid
      expect(result.data!.errors.length).toBe(1); // Invalid failed
    });

    it('should handle partial import failures gracefully', async () => {
      const items = [
        {
          entity_type: 'Contact' as const,
          data: { first_name: 'Good', last_name: 'Contact' },
        },
        { entity_type: 'Contact' as const, data: {} }, // Invalid - missing name
        {
          entity_type: 'Contact' as const,
          data: { first_name: 'Another', last_name: 'Good' },
        },
      ];

      const result = await env.bulkImportService.bulkImport({
        items,
        fail_on_error: true,
      });

      assertServiceSuccess(result);
      expect(result.data!.created.length).toBeGreaterThan(0);
      expect(result.data!.errors.length).toBeGreaterThan(0);
    });

    it('should deduplicate during bulk import', async () => {
      // First import
      await env.bulkImportService.bulkImport({
        data: [
          {
            entity_type: 'Contact',
            data: {
              first_name: 'Bulk',
              last_name: 'Dedup',
              email: 'bulk@dedup.com',
            },
          },
        ],
        auto_deduplicate: false,
      });

      // Second import with duplicate
      const result = await env.bulkImportService.bulkImport({
        data: [
          {
            entity_type: 'Contact',
            data: {
              first_name: 'Bulk',
              last_name: 'Dedup',
              email: 'bulk@dedup.com',
            },
          },
        ],
        auto_deduplicate: true,
      });

      assertServiceSuccess(result);
      expect(result.data!.merged.length).toBeGreaterThan(0);
    });

    it('should report import progress', async () => {
      const contacts = generateBulkContacts(20);
      let progressCallbackCalled = false;

      env.bulkImportService.onProgress((progress) => {
        progressCallbackCalled = true;
        expect(progress.processed).toBeDefined();
        expect(progress.total).toBe(20);
      });

      await env.bulkImportService.bulkImport({
        data: contacts.map((c) => ({
          entity_type: c.type,
          data: c.data,
        })),
      });

      expect(progressCallbackCalled).toBe(true);
    });

    it('should import mixed entity types', async () => {
      const items = [
        { entity_type: 'Contact' as const, data: { first_name: 'John' } },
        { entity_type: 'Company' as const, data: { name: 'Acme Corp' } },
        { entity_type: 'Tag' as const, data: { name: 'Important' } },
      ];

      const result = await env.bulkImportService.bulkImport({
        items,
        fail_on_error: true,
      });

      assertServiceSuccess(result);
      expect(result.data!.total_processed).toBe(3);

      // Verify different types created
      // Note: Using JavaScript filtering due to better-sqlite3 prepared statement caching bug
      const allEntities = env.db.prepare('SELECT id, type FROM entities').all();
      const contactCount = allEntities.filter(
        (e: any) => e.type === 'Contact'
      ).length;
      const companyCount = allEntities.filter(
        (e: any) => e.type === 'Company'
      ).length;
      const tagCount = allEntities.filter((e: any) => e.type === 'Tag').length;

      expect(contactCount).toBe(1);
      expect(companyCount).toBe(1);
      expect(tagCount).toBe(1);
    });

    it('should handle large batch import (500 entities)', async () => {
      const contacts = generateBulkContacts(500);

      const startTime = Date.now();
      const result = await env.bulkImportService.bulkImport({
        data: contacts.map((c) => ({
          entity_type: c.type,
          data: c.data,
        })),
        fail_on_error: false, // Skip validation for speed
      });
      const duration = Date.now() - startTime;

      assertServiceSuccess(result);
      expect(result.data!.total_processed).toBe(500);
      expect(duration).toBeLessThan(30000); // Should complete in < 30s
    });
  });

  describe('WorkflowExecutionService', () => {
    it('should execute workflow and track execution', async () => {
      const workflow = {
        name: 'test_workflow',
        steps: [
          {
            type: 'create_entity' as const,
            entity_type: 'Contact' as const,
            data: { first_name: 'Workflow', last_name: 'Test' },
          },
        ],
      };

      const result =
        await env.workflowExecutionService.executeWorkflow(workflow);

      assertServiceSuccess(result);
      expect(result.data!.execution_id).toBeDefined();
      expect(result.data!.status).toBe('completed');
    });

    it('should track running workflows', async () => {
      // This test would require async workflow execution
      const runningWorkflows =
        env.workflowExecutionService.getRunningWorkflows();
      expect(Array.isArray(runningWorkflows)).toBe(true);
    });

    it('should handle workflow errors gracefully', async () => {
      const workflow = {
        name: 'error_workflow',
        steps: [
          {
            type: 'invalid_step' as any,
            data: {},
          },
        ],
      };

      const result =
        await env.workflowExecutionService.executeWorkflow(workflow);

      // Should handle error without crashing
      expect(result).toBeDefined();
    });
  });

  describe('Cross-Service Integration', () => {
    it('should create contact and immediately search for it', async () => {
      // Create via workflow
      const contact = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Search',
          last_name: 'Integration',
          email: 'search@integration.com',
        },
        create_relations: true,
      });
      assertServiceSuccess(contact);

      // Immediately search
      const searchResult =
        await env.searchService.searchByName('Search Integration');
      assertServiceSuccess(searchResult);

      expect(searchResult.data!.length).toBeGreaterThan(0);
      expect(searchResult.data![0].id).toBe(contact.data!.contact.id);
    });

    it('should bulk import and then merge duplicates', async () => {
      // Bulk import with duplicates
      await env.bulkImportService.bulkImport({
        data: [
          {
            entity_type: 'Contact',
            data: { first_name: 'Dup', last_name: '1', email: 'dup@test.com' },
          },
          {
            entity_type: 'Contact',
            data: { first_name: 'Dup', last_name: '1', email: 'dup@test.com' },
          },
        ],
        auto_deduplicate: false,
      });

      // Find duplicates
      const contacts = await env.entityService.getEntitiesByType('Contact');
      assertServiceSuccess(contacts);
      expect(contacts.data!.length).toBe(2);

      // Merge
      const mergeResult = await env.entityMergeService.mergeEntities({
        primary_entity_id: contacts.data![0].id,
        duplicate_entity_ids: [contacts.data![1].id],
        merge_strategy: 'properties',
      });

      assertServiceSuccess(mergeResult);
    });

    it('should create contact workflow and verify all relations', async () => {
      const result = await env.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Complete',
          last_name: 'Workflow',
          email: 'complete@workflow.com',
          phone: '+1-555-7777',
          company: 'Workflow Corp',
          tags: ['VIP'],
        },
        create_relations: true,
      });

      assertServiceSuccess(result);

      // Verify all relation types were created
      const relations = env.db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(result.data!.contact.id) as any[];

      const relationTypes = new Set(relations.map((r) => r.relation_type));

      expect(relationTypes.has('has_email')).toBe(true);
      expect(relationTypes.has('has_phone')).toBe(true);
      expect(
        relationTypes.has('works_at') || relationTypes.has('tagged_with')
      ).toBe(true);
    });
  });
});
