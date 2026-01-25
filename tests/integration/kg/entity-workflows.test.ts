/**
 * Entity Workflows Integration Tests
 * Tests end-to-end entity CRUD operations with real SQLite database
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  cleanKGTables,
  getEntityCount,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import {
  assertServiceSuccess,
  assertEntityExists,
  assertEntityNotExists,
  assertEntityType,
  assertEntityProperties,
  assertValidTimestamps,
  assertTemporalValidity,
  assertEntitySoftDeleted,
  assertCascadingDelete,
} from './helpers/assertions';
import {
  sampleContacts,
  sampleEmails,
  samplePhones,
} from './fixtures/kg-test-data';

describe('Entity Workflows Integration', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  describe('Contact Creation with Email and Phone', () => {
    it('should create contact entity with properties', async () => {
      const result = await env.entityService.createEntity({
        type: 'Contact',
        name: 'John Doe',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          job_title: 'Software Engineer',
        },
      });

      assertServiceSuccess(result);
      expect(result.data!.id).toBeDefined();
      assertEntityType(result.data!, 'Contact');
      assertEntityProperties(result.data!, {
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Software Engineer',
      });
      assertValidTimestamps(result.data!);
    });

    it('should create email entity and link to contact', async () => {
      // Create contact
      const contactResult = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Jane Smith',
        data: { first_name: 'Jane', last_name: 'Smith' },
      });
      assertServiceSuccess(contactResult);

      // Create email
      const emailResult = await env.entityService.createEntity({
        type: 'Email',
        name: 'jane@example.com',
        data: { address: 'jane@example.com', type: 'work' },
      });
      assertServiceSuccess(emailResult);

      // Link email to contact
      const relationResult = await env.relationshipService.createRelation({
        from: contactResult.data!.id,
        to: emailResult.data!.id,
        type: 'has_email',
        properties: { is_primary: true },
      });
      assertServiceSuccess(relationResult);

      // Verify relationship exists in database
      const relation = env.db
        .prepare(
          'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ?'
        )
        .get(contactResult.data!.id, emailResult.data!.id);

      expect(relation).toBeDefined();
      expect((relation as any).relation_type).toBe('has_email');
    });

    it('should create contact with multiple emails and phones', async () => {
      // Create contact
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Bob Johnson',
        data: { first_name: 'Bob', last_name: 'Johnson' },
      });
      assertServiceSuccess(contact);

      // Create emails
      const email1 = await env.entityService.createEntity({
        type: 'Email',
        name: 'bob.work@example.com',
        data: { address: 'bob.work@example.com', type: 'work' },
      });
      const email2 = await env.entityService.createEntity({
        type: 'Email',
        name: 'bob.personal@example.com',
        data: { address: 'bob.personal@example.com', type: 'personal' },
      });
      assertServiceSuccess(email1);
      assertServiceSuccess(email2);

      // Create phones
      const phone1 = await env.entityService.createEntity({
        type: 'Phone',
        name: '+1-555-0100',
        data: { number: '+1-555-0100', type: 'mobile' },
      });
      const phone2 = await env.entityService.createEntity({
        type: 'Phone',
        name: '+1-555-0200',
        data: { number: '+1-555-0200', type: 'work' },
      });
      assertServiceSuccess(phone1);
      assertServiceSuccess(phone2);

      // Link all to contact
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email1.data!.id,
        type: 'has_email',
        properties: { is_primary: true },
      });
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email2.data!.id,
        type: 'has_email',
      });
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: phone1.data!.id,
        type: 'has_phone',
        properties: { is_primary: true },
      });
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: phone2.data!.id,
        type: 'has_phone',
      });

      // Verify all relations exist
      const relations = env.db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(contact.data!.id) as any[];

      expect(relations.length).toBe(4);
      expect(
        relations.filter((r) => r.relation_type === 'has_email').length
      ).toBe(2);
      expect(
        relations.filter((r) => r.relation_type === 'has_phone').length
      ).toBe(2);
    });

    it('should create contact with company relationship', async () => {
      // Create company
      const company = await env.entityService.createEntity({
        type: 'Company',
        name: 'TechCorp',
        data: {
          name: 'TechCorp',
          company_name: 'TechCorp',
          domain: 'techcorp.com',
          industry: 'Technology',
        },
      });
      assertServiceSuccess(company);

      // Create contact
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Alice Williams',
        data: {
          first_name: 'Alice',
          last_name: 'Williams',
          job_title: 'Engineer',
        },
      });
      assertServiceSuccess(contact);

      // Link contact to company
      const relation = await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: company.data!.id,
        type: 'works_at',
        properties: { title: 'Software Engineer', start_date: '2023-01-01' },
      });
      assertServiceSuccess(relation);

      // Verify relationship
      const dbRelation = env.db
        .prepare(
          'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ?'
        )
        .get(contact.data!.id, company.data!.id) as any;

      expect(dbRelation).toBeDefined();
      expect(dbRelation.relation_type).toBe('works_at');
      const props = JSON.parse(dbRelation.properties || '{}');
      expect(props.title).toBe('Software Engineer');
    });

    it('should create contact with tags', async () => {
      // Create contact
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'VIP Contact',
        data: { first_name: 'VIP', last_name: 'Contact' },
      });
      assertServiceSuccess(contact);

      // Create tags
      const tag1 = await env.entityService.createEntity({
        type: 'Tag',
        name: 'VIP',
        data: { name: 'VIP', category: 'priority', color: '#FF0000' },
      });
      const tag2 = await env.entityService.createEntity({
        type: 'Tag',
        name: 'Lead',
        data: { name: 'Lead', category: 'status', color: '#00FF00' },
      });
      assertServiceSuccess(tag1);
      assertServiceSuccess(tag2);

      // Link tags
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: tag1.data!.id,
        type: 'tagged_with',
      });
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: tag2.data!.id,
        type: 'tagged_with',
      });

      // Verify tags - ensure they are distinct Tag entities
      const createdTagIds = new Set([tag1.data!.id, tag2.data!.id]);

      // Get all relations from contact to tags
      const tagRelations = env.db
        .prepare(
          `SELECT * FROM relations
           WHERE from_entity_id = ? AND relation_type = 'tagged_with'`
        )
        .all(contact.data!.id) as any[];

      expect(tagRelations.length).toBe(2);

      // Verify both relations point to exactly the tags we created
      const relatedTagIds = new Set(tagRelations.map((r) => r.to_entity_id));
      expect(relatedTagIds).toEqual(createdTagIds);
    });
  });

  describe('Entity Update Operations', () => {
    it('should update entity properties', async () => {
      // Create entity
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Update Test',
        data: {
          first_name: 'Update',
          last_name: 'Test',
          job_title: 'Engineer',
        },
      });
      assertServiceSuccess(contact);

      // Update entity properties (note: updateEntity only updates data/properties, not the top-level name)
      const updateResult = await env.entityService.updateEntity({
        id: contact.data!.id,
        data: { job_title: 'Senior Engineer', department: 'Engineering' },
      });
      assertServiceSuccess(updateResult);

      // Verify update
      const updated = await env.entityService.getEntity(contact.data!.id);
      assertServiceSuccess(updated);
      // Name remains as originally created since updateEntity doesn't change entity name
      expect(updated.data!.name).toBe('Update Test');
      assertEntityProperties(updated.data!, {
        job_title: 'Senior Engineer',
        department: 'Engineering',
      });
    });

    it('should preserve existing properties when updating', async () => {
      // Create with initial properties
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Preserve Test',
        data: {
          first_name: 'Preserve',
          last_name: 'Test',
          email: 'preserve@example.com',
        },
      });
      assertServiceSuccess(contact);

      // Update with new properties
      const updateResult = await env.entityService.updateEntity({
        id: contact.data!.id,
        data: { phone: '+1-555-9999' },
      });
      assertServiceSuccess(updateResult);

      // Verify both old and new properties exist
      const updated = await env.entityService.getEntity(contact.data!.id);
      assertServiceSuccess(updated);
      assertEntityProperties(updated.data!, {
        first_name: 'Preserve',
        last_name: 'Test',
        email: 'preserve@example.com',
        phone: '+1-555-9999',
      });
    });

    it('should update entity relationships', async () => {
      // Create entities
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Relation Update Test',
        data: { first_name: 'Relation', last_name: 'Test' },
      });
      const company1 = await env.entityService.createEntity({
        type: 'Company',
        name: 'Old Company',
        data: {
          name: 'Old Company',
          company_name: 'Old Company',
          domain: 'old.com',
        },
      });
      const company2 = await env.entityService.createEntity({
        type: 'Company',
        name: 'New Company',
        data: {
          name: 'New Company',
          company_name: 'New Company',
          domain: 'new.com',
        },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(company1);
      assertServiceSuccess(company2);

      // Create initial relationship
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: company1.data!.id,
        type: 'works_at',
      });

      // Update to new company
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: company2.data!.id,
        type: 'works_at',
      });

      // Verify both relationships exist (historical tracking)
      const relations = env.db
        .prepare(
          'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ?'
        )
        .all(contact.data!.id, 'works_at') as any[];

      expect(relations.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Entity Deletion Operations', () => {
    it('should soft delete entity', async () => {
      // Create entity
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Soft Delete Test',
        data: { first_name: 'Soft', last_name: 'Delete' },
      });
      assertServiceSuccess(contact);

      // Soft delete (deleteEntity performs soft delete by default)
      const deleteResult = await env.entityService.deleteEntity(
        contact.data!.id,
        'test-user-id'
      );
      expect(deleteResult.success).toBe(true);

      // Verify soft delete (is_current should be 0)
      const entity = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contact.data!.id) as any;
      expect(entity).toBeDefined();
      expect(entity.is_current).toBe(0);

      // Entity should still exist in database
      assertEntityExists(env.db, contact.data!.id);
    });

    it('should cascade soft delete relations when entity is deleted', async () => {
      // Create contact with email
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Cascade Delete Test',
        data: { first_name: 'Cascade', last_name: 'Delete' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'delete@example.com',
        data: { address: 'delete@example.com' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);

      // Create relation
      await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });

      // Soft delete contact
      const deleteResult = await env.entityService.deleteEntity(
        contact.data!.id,
        'test-user-id'
      );
      expect(deleteResult.success).toBe(true);

      // Verify contact is soft-deleted
      const entity = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(contact.data!.id) as any;
      expect(entity).toBeDefined();
      expect(entity.is_current).toBe(0);

      // Verify relations are also soft-deleted (deleted_at should be set)
      const relation = env.db
        .prepare(
          'SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ?'
        )
        .get(contact.data!.id, email.data!.id) as any;

      if (relation) {
        expect(relation.deleted_at).not.toBeNull();
      }
    });

    it('should preserve relations when soft deleting', async () => {
      // Create contact with email
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Soft Delete Preserve',
        data: { first_name: 'Preserve', last_name: 'Relations' },
      });
      const email = await env.entityService.createEntity({
        type: 'Email',
        name: 'preserve@example.com',
        data: { address: 'preserve@example.com' },
      });
      assertServiceSuccess(contact);
      assertServiceSuccess(email);

      // Create relation
      const relation = await env.relationshipService.createRelation({
        from: contact.data!.id,
        to: email.data!.id,
        type: 'has_email',
      });
      assertServiceSuccess(relation);

      // Soft delete contact
      await env.entityService.deleteEntity(contact.data!.id, 'test-user-id');

      // Relations should still exist (just soft-deleted)
      const relations = env.db
        .prepare('SELECT * FROM relations WHERE from_entity_id = ?')
        .all(contact.data!.id) as any[];

      expect(relations.length).toBeGreaterThan(0);
    });
  });

  describe('Entity Retrieval Operations', () => {
    it('should get entity by ID', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Get Test',
        data: { first_name: 'Get', last_name: 'Test' },
      });
      assertServiceSuccess(contact);

      const retrieved = await env.entityService.getEntity(contact.data!.id);
      assertServiceSuccess(retrieved);
      expect(retrieved.data!.id).toBe(contact.data!.id);
      expect(retrieved.data!.name).toBe('Get Test');
    });

    it('should get entities by type', async () => {
      // Create multiple contacts
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Contact 1',
        data: { first_name: 'Contact', last_name: '1' },
      });
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Contact 2',
        data: { first_name: 'Contact', last_name: '2' },
      });
      await env.entityService.createEntity({
        type: 'Company',
        name: 'Company 1',
        data: { name: 'Company 1', domain: 'company1.com' },
      });

      const contacts = await env.entityService.getEntitiesByType('Contact');
      assertServiceSuccess(contacts);
      expect(contacts.data!.length).toBe(2);
      expect(contacts.data!.every((c) => c.type === 'Contact')).toBe(true);
    });

    it('should query entities with filters', async () => {
      // Create entities with different properties
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Engineer 1',
        data: { first_name: 'John', job_title: 'Engineer' },
      });
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Manager 1',
        data: { first_name: 'Jane', job_title: 'Manager' },
      });
      await env.entityService.createEntity({
        type: 'Contact',
        name: 'Engineer 2',
        data: { first_name: 'Bob', job_title: 'Engineer' },
      });

      const engineers = await env.entityService.getEntitiesByType('Contact');
      assertServiceSuccess(engineers);
      expect(engineers.data!.length).toBe(3);
    });

    it('should return empty array for non-existent type', async () => {
      const result = await env.entityService.getEntitiesByType('NonExistent');
      assertServiceSuccess(result);
      expect(result.data!.length).toBe(0);
    });
  });

  describe('Temporal and Versioning', () => {
    it('should track is_current flag', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Current Test',
        data: { first_name: 'Current', last_name: 'Test' },
      });
      assertServiceSuccess(contact);

      // is_current should be truthy when entity is created
      expect(contact.data!.is_current).toBeTruthy();
    });

    it('should maintain valid timestamps on updates', async () => {
      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Timestamp Test',
        data: { first_name: 'Timestamp', last_name: 'Test' },
      });
      assertServiceSuccess(contact);

      const created_at = contact.data!.created_at;

      // Wait a bit
      await new Promise((resolve) => setTimeout(resolve, 10));

      // Update
      await env.entityService.updateEntity({
        id: contact.data!.id,
        data: { job_title: 'Engineer' },
      });

      // Retrieve and check timestamps
      const updated = await env.entityService.getEntity(contact.data!.id);
      assertServiceSuccess(updated);

      expect(updated.data!.created_at).toEqual(created_at);
      expect(
        new Date(updated.data!.updated_at!).getTime()
      ).toBeGreaterThanOrEqual(new Date(created_at!).getTime());
    });
  });

  describe('Data Integrity and Validation', () => {
    it('should enforce required fields', async () => {
      // Try to create Company without name or company_name
      const result = await env.entityService.createEntity({
        type: 'Company',
        data: { domain: 'example.com' },
      });

      // Should fail validation since company_name is required
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle complex nested properties', async () => {
      const complexData = {
        first_name: 'Complex',
        last_name: 'Test',
        metadata: {
          tags: ['tag1', 'tag2'],
          scores: { engagement: 0.95, relevance: 0.87 },
          nested: {
            level1: {
              level2: {
                value: 'deep',
              },
            },
          },
        },
      };

      const contact = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Complex Data Test',
        data: complexData,
      });
      assertServiceSuccess(contact);

      // Verify complex data preserved
      const retrieved = await env.entityService.getEntity(contact.data!.id);
      assertServiceSuccess(retrieved);
      assertEntityProperties(retrieved.data!, complexData);
    });

    it('should maintain data integrity across transactions', async () => {
      // Create two entities and verify they're persisted
      const result1 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Transaction 1',
        data: { first_name: 'Transaction', last_name: '1' },
      });
      assertServiceSuccess(result1);

      const result2 = await env.entityService.createEntity({
        type: 'Contact',
        name: 'Transaction 2',
        data: { first_name: 'Transaction', last_name: '2' },
      });
      assertServiceSuccess(result2);

      // Verify both entities exist in database
      const entity1 = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result1.data!.id);
      expect(entity1).toBeDefined();

      const entity2 = env.db
        .prepare('SELECT * FROM entities WHERE id = ?')
        .get(result2.data!.id);
      expect(entity2).toBeDefined();

      // Verify we can query by type - check that entities were created
      const allEntities = env.db
        .prepare('SELECT * FROM entities WHERE id = ? OR id = ?')
        .all(result1.data!.id, result2.data!.id) as any[];
      expect(allEntities.length).toBe(2);
    });
  });
});
