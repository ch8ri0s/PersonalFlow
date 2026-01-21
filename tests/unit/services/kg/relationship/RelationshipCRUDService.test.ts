import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipCRUDService } from '../../../../../src/services/kg/relationship/RelationshipCRUDService';
import type { DatabaseService } from '../../../../../src/types/services';
import {
  createTestDatabaseService,
  createTestEntity,
  cleanTestDatabase,
} from '../../../../helpers/test-database';

// Unmock better-sqlite3 for these tests - we need real database
vi.unmock('better-sqlite3');

/**
 * RelationshipCRUDService Test Suite
 *
 * TDD RED PHASE: Tests for the specialized CRUD service extracted from RelationshipService.
 *
 * Test Coverage:
 * 1. Create operations with validation
 * 2. Read operations (single and batch)
 * 3. Update operations
 * 4. Delete operations (soft delete)
 * 5. Query operations with filtering
 * 6. Validation integration
 * 7. Event emission
 * 8. Error handling
 */
describe('RelationshipCRUDService', () => {
  let service: RelationshipCRUDService;
  let testDb: DatabaseService;

  beforeEach(async () => {
    testDb = createTestDatabaseService();
    service = new RelationshipCRUDService(testDb);
    await service.initialize();

    // Create test entities that relationships will reference
    createTestEntity(testDb, 'contact-1', 'Contact');
    createTestEntity(testDb, 'contact-2', 'Contact');
    createTestEntity(testDb, 'email-1', 'Email');
    createTestEntity(testDb, 'email-2', 'Email');
    createTestEntity(testDb, 'phone-1', 'Phone');
    createTestEntity(testDb, 'company-1', 'Company');
  });

  afterEach(() => {
    cleanTestDatabase(testDb);
    vi.clearAllMocks();
  });

  // ==========================================
  // CREATE OPERATIONS
  // ==========================================

  describe('Create Operations', () => {
    it('should create a basic relationship', async () => {
      const result = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
        properties: { is_primary: true },
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        from_entity_id: 'contact-1',
        to_entity_id: 'email-1',
        relation_type: 'has_email',
        properties: { is_primary: true },
      });
      expect(result.data?.id).toBeDefined();
      expect(result.data?.created_at).toBeDefined();
    });

    it('should create relationship with all optional fields', async () => {
      const result = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        properties: { title: 'Engineer', department: 'Engineering' },
        strength: 0.9,
        confidence: 0.95,
        source: 'linkedin',
        userId: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.strength).toBe(0.9);
      expect(result.data?.confidence).toBe(0.95);
      expect(result.data?.source).toBe('linkedin');
      expect(result.data?.created_by).toBe('user-1');
    });

    it('should enforce validation when enabled', async () => {
      service.setValidationEnabled(true);

      const result = await service.createRelation({
        from: '', // Invalid empty ID
        to: 'email-1',
        type: 'has_email',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should emit beforeCreate and afterCreate events', async () => {
      const beforeHandler = vi.fn();
      const afterHandler = vi.fn();

      service.getEventEmitter().on('beforeCreate', beforeHandler);
      service.getEventEmitter().on('afterCreate', afterHandler);

      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      expect(beforeHandler).toHaveBeenCalled();
      expect(afterHandler).toHaveBeenCalled();
    });

    it('should skip events when events disabled', async () => {
      service.setEventsEnabled(false);

      const handler = vi.fn();
      service.getEventEmitter().on('afterCreate', handler);

      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('should handle duplicate relationship creation gracefully', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const duplicate = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      // Should either succeed (creating another) or fail with clear error
      expect(duplicate).toBeDefined();
    });
  });

  // ==========================================
  // READ OPERATIONS
  // ==========================================

  describe('Read Operations', () => {
    it('should get relationship by ID', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const result = await service.getRelation(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe(created.data!.id);
      expect(result.data?.from_entity_id).toBe('contact-1');
    });

    it('should return null for non-existent relationship', async () => {
      const result = await service.getRelation('non-existent-id');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should get entity relationships by direction', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });
      await service.createRelation({
        from: 'contact-1',
        to: 'phone-1',
        type: 'has_phone',
      });

      const outgoing = await service.getEntityRelations('contact-1', 'outgoing');
      const incoming = await service.getEntityRelations('email-1', 'incoming');
      const both = await service.getEntityRelations('contact-1', 'both');

      expect(outgoing.success).toBe(true);
      expect(outgoing.data?.length).toBeGreaterThanOrEqual(2);

      expect(incoming.success).toBe(true);
      expect(incoming.data?.length).toBeGreaterThanOrEqual(1);

      expect(both.success).toBe(true);
    });

    it('should check if relationship exists', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const exists = await service.relationExists('contact-1', 'email-1', 'has_email');
      const notExists = await service.relationExists('contact-1', 'email-2', 'has_email');

      expect(exists.success).toBe(true);
      expect(exists.data).toBe(true);

      expect(notExists.success).toBe(true);
      expect(notExists.data).toBe(false);
    });

    it('should get batch relationships for multiple entities', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });
      await service.createRelation({
        from: 'contact-2',
        to: 'email-2',
        type: 'has_email',
      });

      const result = await service.getBatchRelationships(['contact-1', 'contact-2']);

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('contact-1');
      expect(result.data).toHaveProperty('contact-2');
      expect(result.data!['contact-1'].length).toBeGreaterThan(0);
    });

    it('should filter batch relationships by type', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });
      await service.createRelation({
        from: 'contact-1',
        to: 'phone-1',
        type: 'has_phone',
      });

      const result = await service.getBatchRelationships(['contact-1'], ['has_email']);

      expect(result.success).toBe(true);
      expect(result.data!['contact-1']).toBeDefined();
      const relations = result.data!['contact-1'];
      expect(relations.every((r) => r.relation_type === 'has_email')).toBe(true);
    });
  });

  // ==========================================
  // QUERY OPERATIONS
  // ==========================================

  describe('Query Operations', () => {
    it('should query relationships by type', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });
      await service.createRelation({
        from: 'contact-2',
        to: 'email-2',
        type: 'has_email',
      });

      const result = await service.queryRelations({
        type: 'has_email',
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThanOrEqual(2);
      expect(result.data?.every((r) => r.relation_type === 'has_email')).toBe(true);
    });

    it('should query relationships by from entity', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });
      await service.createRelation({
        from: 'contact-1',
        to: 'phone-1',
        type: 'has_phone',
      });

      const result = await service.queryRelations({
        from: 'contact-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThanOrEqual(2);
    });

    it('should query relationships by to entity', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });
      await service.createRelation({
        from: 'contact-2',
        to: 'company-1',
        type: 'works_at',
      });

      const result = await service.queryRelations({
        to: 'company-1',
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThanOrEqual(2);
    });

    it('should query with combined filters', async () => {
      await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      const result = await service.queryRelations({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeGreaterThanOrEqual(1);
    });

    it('should return empty array for no matches', async () => {
      const result = await service.queryRelations({
        type: 'non_existent_type',
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  // ==========================================
  // UPDATE OPERATIONS
  // ==========================================

  describe('Update Operations', () => {
    it('should update relationship properties', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
        properties: { is_primary: false },
      });

      const result = await service.updateRelation(created.data!.id, {
        properties: { is_primary: true },
      });

      expect(result.success).toBe(true);
      expect(result.data?.properties).toEqual({ is_primary: true });
    });

    it('should update relationship confidence', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
        confidence: 0.7,
      });

      const result = await service.updateRelation(created.data!.id, {
        confidence: 0.95,
      });

      expect(result.success).toBe(true);
      expect(result.data?.confidence).toBe(0.95);
    });

    it('should update valid_to for temporal relationships', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      const result = await service.updateRelation(created.data!.id, {
        valid_to: '2024-12-31',
      });

      expect(result.success).toBe(true);
      expect(result.data?.valid_to).toBe('2024-12-31');
    });

    it('should emit update events', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const beforeHandler = vi.fn();
      const afterHandler = vi.fn();

      service.getEventEmitter().on('beforeUpdate', beforeHandler);
      service.getEventEmitter().on('afterUpdate', afterHandler);

      await service.updateRelation(created.data!.id, {
        properties: { is_primary: true },
      });

      expect(beforeHandler).toHaveBeenCalled();
      expect(afterHandler).toHaveBeenCalled();
    });

    it('should handle update of non-existent relationship', async () => {
      const result = await service.updateRelation('non-existent-id', {
        properties: { test: true },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  // ==========================================
  // DELETE OPERATIONS
  // ==========================================

  describe('Delete Operations', () => {
    it('should soft delete relationship', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const deleteResult = await service.deleteRelation(created.data!.id, 'user-1');

      expect(deleteResult.success).toBe(true);

      // Verify it's deleted (soft delete - marked as not current)
      const getResult = await service.getRelation(created.data!.id);
      expect(getResult.data).toBeNull();
    });

    it('should emit delete events', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const beforeHandler = vi.fn();
      const afterHandler = vi.fn();

      service.getEventEmitter().on('beforeDelete', beforeHandler);
      service.getEventEmitter().on('afterDelete', afterHandler);

      await service.deleteRelation(created.data!.id, 'user-1');

      expect(beforeHandler).toHaveBeenCalled();
      expect(afterHandler).toHaveBeenCalled();
    });

    it('should be idempotent (deleting twice should not error)', async () => {
      const created = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const delete1 = await service.deleteRelation(created.data!.id);
      const delete2 = await service.deleteRelation(created.data!.id);

      expect(delete1.success).toBe(true);
      expect(delete2.success).toBe(true);
    });
  });

  // ==========================================
  // ERROR HANDLING
  // ==========================================

  describe('Error Handling', () => {
    it('should handle invalid entity IDs', async () => {
      const result = await service.createRelation({
        from: '',
        to: 'email-1',
        type: 'has_email',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle invalid relationship type', async () => {
      const result = await service.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: '', // Empty type
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle database errors gracefully', async () => {
      // This would require mocking database failure
      // For now, just ensure methods have error handling
      const result = await service.getRelation('malformed-id-with-special-chars-!!!');

      expect(result).toBeDefined();
      expect(result).toHaveProperty('success');
    });
  });

  // ==========================================
  // VALIDATOR INTEGRATION
  // ==========================================

  describe('Validator Integration', () => {
    it('should provide access to validator', () => {
      const validator = service.getValidator();

      expect(validator).toBeDefined();
      expect(validator).toHaveProperty('validateRelationship');
    });

    it('should allow enabling/disabling validation', () => {
      expect(() => {
        service.setValidationEnabled(true);
        service.setValidationEnabled(false);
      }).not.toThrow();
    });
  });

  // ==========================================
  // PERFORMANCE
  // ==========================================

  describe('Performance', () => {
    it('should handle batch operations efficiently', async () => {
      // Create entities for batch test (start at index 100 to avoid collisions)
      for (let i = 100; i < 110; i++) {
        createTestEntity(testDb, `contact-${i}`, 'Contact');
        createTestEntity(testDb, `email-${i}`, 'Email');
      }

      const creates = [];
      for (let i = 100; i < 110; i++) {
        creates.push(
          service.createRelation({
            from: `contact-${i}`,
            to: `email-${i}`,
            type: 'has_email',
          })
        );
      }

      const results = await Promise.all(creates);

      expect(results).toHaveLength(10);
      expect(results.every((r) => r.success)).toBe(true);
    });

    it('should cache prepared statements', () => {
      expect(() => service.clearStatementCache()).not.toThrow();
    });
  });
});
