import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipServiceFacade } from '../../../../../src/services/kg/RelationshipServiceFacade';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

/**
 * RelationshipServiceFacade Test Suite
 *
 * TDD RED PHASE: These tests validate that the facade pattern correctly delegates
 * to specialized services while maintaining backward compatibility.
 *
 * Test Coverage:
 * 1. Service initialization and setup
 * 2. CRUD operations delegation (RelationshipCRUDService)
 * 3. Network operations delegation (RelationshipNetworkService)
 * 4. Helper operations delegation (RelationshipHelperService)
 * 5. Query operations delegation (RelationshipQueryService)
 * 6. Configuration and event management
 * 7. Error handling and propagation
 */
describe('RelationshipServiceFacade', () => {
  let facade: RelationshipServiceFacade;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    facade = new RelationshipServiceFacade(mockDb as DatabaseService);
    await facade.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ==========================================
  // INITIALIZATION TESTS
  // ==========================================

  describe('Initialization', () => {
    it('should initialize all 4 specialized services', async () => {
      const freshFacade = new RelationshipServiceFacade(mockDb as DatabaseService);
      await freshFacade.initialize();

      // Verify facade has internal references to specialized services
      expect(freshFacade).toHaveProperty('crudService');
      expect(freshFacade).toHaveProperty('helperService');
      expect(freshFacade).toHaveProperty('networkService');
      expect(freshFacade).toHaveProperty('queryService');
    });

    it('should use "RelationshipService" as service name for backward compatibility', () => {
      expect(facade.serviceName).toBe('RelationshipService');
    });

    it('should register default event hooks after initialization', async () => {
      const eventEmitter = facade.getEventEmitter();

      // Verify hooks are registered (check listener count)
      expect(eventEmitter.listenerCount('afterCreate')).toBeGreaterThan(0);
      expect(eventEmitter.listenerCount('afterUpdate')).toBeGreaterThan(0);
      expect(eventEmitter.listenerCount('afterDelete')).toBeGreaterThan(0);
    });
  });

  // ==========================================
  // CRUD OPERATIONS DELEGATION TESTS
  // ==========================================

  describe('CRUD Operations (delegation to RelationshipCRUDService)', () => {
    it('should delegate createRelation to CRUD service', async () => {
      const result = await facade.createRelation({
        from: 'contact-123',
        to: 'email-456',
        type: 'has_email',
        properties: { is_primary: true },
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        from_entity_id: 'contact-123',
        to_entity_id: 'email-456',
        relation_type: 'has_email',
      });
    });

    it('should delegate getRelation to CRUD service', async () => {
      // Create first
      const created = await facade.createRelation({
        from: 'contact-123',
        to: 'email-456',
        type: 'has_email',
      });

      const result = await facade.getRelation(created.data!.id);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        id: created.data!.id,
        from_entity_id: 'contact-123',
        to_entity_id: 'email-456',
      });
    });

    it('should delegate updateRelation to CRUD service', async () => {
      const created = await facade.createRelation({
        from: 'contact-123',
        to: 'email-456',
        type: 'has_email',
      });

      const result = await facade.updateRelation(created.data!.id, {
        properties: { is_primary: true },
        confidence: 0.95,
      });

      expect(result.success).toBe(true);
      expect(result.data?.properties).toEqual({ is_primary: true });
      expect(result.data?.confidence).toBe(0.95);
    });

    it('should delegate deleteRelation to CRUD service', async () => {
      const created = await facade.createRelation({
        from: 'contact-123',
        to: 'email-456',
        type: 'has_email',
      });

      const deleteResult = await facade.deleteRelation(created.data!.id, 'user-1');
      expect(deleteResult.success).toBe(true);

      // Verify deleted
      const getResult = await facade.getRelation(created.data!.id);
      expect(getResult.data).toBeNull();
    });

    it('should delegate queryRelations to CRUD service', async () => {
      await facade.createRelation({
        from: 'contact-123',
        to: 'email-456',
        type: 'has_email',
      });

      const result = await facade.queryRelations({
        from: 'contact-123',
        type: 'has_email',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data?.[0].relation_type).toBe('has_email');
    });

    it('should delegate getEntityRelations to CRUD service', async () => {
      await facade.createRelation({
        from: 'contact-123',
        to: 'email-456',
        type: 'has_email',
      });

      const result = await facade.getEntityRelations('contact-123', 'outgoing');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });

    it('should delegate relationExists to CRUD service', async () => {
      await facade.createRelation({
        from: 'contact-123',
        to: 'email-456',
        type: 'has_email',
      });

      const result = await facade.relationExists('contact-123', 'email-456', 'has_email');

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    it('should delegate getBatchRelationships to CRUD service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });
      await facade.createRelation({
        from: 'contact-2',
        to: 'email-2',
        type: 'has_email',
      });

      const result = await facade.getBatchRelationships(['contact-1', 'contact-2']);

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('contact-1');
      expect(result.data).toHaveProperty('contact-2');
    });
  });

  // ==========================================
  // NETWORK OPERATIONS DELEGATION TESTS
  // ==========================================

  describe('Network Operations (delegation to RelationshipNetworkService)', () => {
    it('should delegate traverseRelations to Network service', async () => {
      // Create a simple network
      await facade.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      const result = await facade.traverseRelations({
        startEntityId: 'contact-1',
        relationTypes: ['works_at'],
        maxDepth: 2,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findPath to Network service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      const result = await facade.findPath({
        startEntityId: 'contact-1',
        endEntityId: 'company-1',
        maxDepth: 3,
      });

      expect(result.success).toBe(true);
    });

    it('should delegate getNetwork to Network service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      const result = await facade.getNetwork({
        entityId: 'contact-1',
        depth: 2,
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('nodes');
      expect(result.data).toHaveProperty('edges');
    });

    it('should delegate getNetworkGraph to Network service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });

      const result = await facade.getNetworkGraph({
        entityId: 'contact-1',
        depth: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('nodes');
      expect(result.data).toHaveProperty('edges');
    });

    it('should delegate getEntityNetwork to Network service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      const result = await facade.getEntityNetwork('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('contact-1');
    });
  });

  // ==========================================
  // HELPER OPERATIONS DELEGATION TESTS
  // ==========================================

  describe('Helper Operations (delegation to RelationshipHelperService)', () => {
    it('should delegate createSymmetricRelation to Helper service', async () => {
      const result = await facade.createSymmetricRelation({
        entity1: 'contact-1',
        entity2: 'contact-2',
        type: 'colleague_of',
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2); // Both directions created
    });

    it('should delegate replaceRelationship to Helper service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'email-old',
        type: 'has_email',
      });

      const result = await facade.replaceRelationship({
        from: 'contact-1',
        oldTo: 'email-old',
        newTo: 'email-new',
        type: 'has_email',
      });

      expect(result.success).toBe(true);

      // Verify old deleted, new created
      const oldExists = await facade.relationExists('contact-1', 'email-old', 'has_email');
      const newExists = await facade.relationExists('contact-1', 'email-new', 'has_email');

      expect(oldExists.data).toBe(false);
      expect(newExists.data).toBe(true);
    });

    it('should delegate cloneRelationship to Helper service', async () => {
      const original = await facade.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
        properties: { is_primary: true },
      });

      const result = await facade.cloneRelationship(original.data!.id, 'contact-2');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        from_entity_id: 'contact-2',
        to_entity_id: 'email-1',
        relation_type: 'has_email',
        properties: { is_primary: true },
      });
    });

    it('should delegate mergeRelationships to Helper service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });
      await facade.createRelation({
        from: 'contact-2',
        to: 'phone-1',
        type: 'has_phone',
      });

      const result = await facade.mergeRelationships({
        sourceEntityIds: ['contact-1', 'contact-2'],
        targetEntityId: 'contact-merged',
      });

      expect(result.success).toBe(true);
      expect(result.data?.merged).toBeGreaterThan(0);
    });

    it('should delegate addEmailToContact to Helper service', async () => {
      const result = await facade.addEmailToContact(
        'contact-1',
        'john@example.com',
        'work',
        true
      );

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('has_email');
    });

    it('should delegate addPhoneToContact to Helper service', async () => {
      const result = await facade.addPhoneToContact(
        'contact-1',
        '+1234567890',
        'mobile',
        true
      );

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('has_phone');
    });

    it('should delegate linkContactToCompany to Helper service', async () => {
      const result = await facade.linkContactToCompany(
        'contact-1',
        'company-1',
        'Software Engineer',
        'user-1'
      );

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('works_at');
    });

    it('should delegate updateContactCompany to Helper service', async () => {
      await facade.linkContactToCompany('contact-1', 'company-old', 'Engineer');

      const result = await facade.updateContactCompany(
        'contact-1',
        'company-old',
        'company-new',
        'Senior Engineer'
      );

      expect(result.success).toBe(true);
    });

    it('should delegate addParticipantToMeeting to Helper service', async () => {
      const result = await facade.addParticipantToMeeting('meeting-1', 'contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('participated_in');
    });

    it('should delegate tagEntity to Helper service', async () => {
      const result = await facade.tagEntity('contact-1', 'tag-1');

      expect(result.success).toBe(true);
      expect(result.data?.relation_type).toBe('tagged_with');
    });
  });

  // ==========================================
  // QUERY OPERATIONS DELEGATION TESTS
  // ==========================================

  describe('Query Operations (delegation to RelationshipQueryService)', () => {
    it('should delegate getRelationshipStats to Query service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });
      await facade.createRelation({
        from: 'contact-1',
        to: 'phone-1',
        type: 'has_phone',
      });

      const result = await facade.getRelationshipStats('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('total');
      expect(result.data).toHaveProperty('byType');
      expect(result.data?.total).toBeGreaterThan(0);
    });

    it('should delegate findOrphanedEntities to Query service', async () => {
      const result = await facade.findOrphanedEntities('Email');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should delegate findCommonConnections to Query service', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'company-1',
        type: 'works_at',
      });
      await facade.createRelation({
        from: 'contact-2',
        to: 'company-1',
        type: 'works_at',
      });

      const result = await facade.findCommonConnections(
        'contact-1',
        'contact-2',
        ['works_at']
      );

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  // ==========================================
  // CONFIGURATION TESTS
  // ==========================================

  describe('Configuration', () => {
    it('should allow enabling/disabling validation', () => {
      expect(() => facade.setValidationEnabled(false)).not.toThrow();
      expect(() => facade.setValidationEnabled(true)).not.toThrow();
    });

    it('should allow enabling/disabling events', () => {
      expect(() => facade.setEventsEnabled(false)).not.toThrow();
      expect(() => facade.setEventsEnabled(true)).not.toThrow();
    });

    it('should provide access to event emitter', () => {
      const emitter = facade.getEventEmitter();
      expect(emitter).toBeDefined();
      expect(typeof emitter.on).toBe('function');
      expect(typeof emitter.emit).toBe('function');
    });

    it('should provide access to validator', () => {
      const validator = facade.getValidator();
      expect(validator).toBeDefined();
    });

    it('should allow registering custom event handlers', () => {
      const handler = vi.fn();
      facade.onRelationshipEvent('afterCreate', handler);

      // Verify handler is registered
      const emitter = facade.getEventEmitter();
      expect(emitter.listenerCount('afterCreate')).toBeGreaterThan(0);
    });

    it('should clear statement cache', () => {
      expect(() => facade.clearStatementCache()).not.toThrow();
    });
  });

  // ==========================================
  // ERROR HANDLING TESTS
  // ==========================================

  describe('Error Handling', () => {
    it('should propagate errors from CRUD service', async () => {
      const result = await facade.createRelation({
        from: '', // Invalid empty ID
        to: 'email-1',
        type: 'has_email',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should propagate errors from Network service', async () => {
      const result = await facade.traverseRelations({
        startEntityId: '', // Invalid empty ID
        relationTypes: [],
        maxDepth: 1,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle non-existent relationship gracefully', async () => {
      const result = await facade.getRelation('non-existent-id');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle deletion of non-existent relationship', async () => {
      const result = await facade.deleteRelation('non-existent-id');

      // Should succeed (idempotent operation)
      expect(result.success).toBe(true);
    });
  });

  // ==========================================
  // BACKWARD COMPATIBILITY TESTS
  // ==========================================

  describe('Backward Compatibility', () => {
    it('should maintain exact same API as original RelationshipService', async () => {
      // Verify all expected methods exist
      const expectedMethods = [
        'createRelation',
        'getRelation',
        'updateRelation',
        'deleteRelation',
        'queryRelations',
        'getEntityRelations',
        'relationExists',
        'getBatchRelationships',
        'traverseRelations',
        'findPath',
        'getNetwork',
        'getNetworkGraph',
        'getEntityNetwork',
        'createSymmetricRelation',
        'replaceRelationship',
        'cloneRelationship',
        'mergeRelationships',
        'addEmailToContact',
        'addPhoneToContact',
        'linkContactToCompany',
        'updateContactCompany',
        'addParticipantToMeeting',
        'tagEntity',
        'getRelationshipStats',
        'findOrphanedEntities',
        'findCommonConnections',
        'setValidationEnabled',
        'setEventsEnabled',
        'onRelationshipEvent',
        'getEventEmitter',
        'getValidator',
        'clearStatementCache',
      ];

      for (const method of expectedMethods) {
        expect(facade).toHaveProperty(method);
        expect(typeof (facade as any)[method]).toBe('function');
      }
    });

    it('should return ServiceResult pattern for all operations', async () => {
      const result = await facade.createRelation({
        from: 'contact-1',
        to: 'email-1',
        type: 'has_email',
      });

      // Verify ServiceResult structure
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('data');
      expect(typeof result.success).toBe('boolean');
    });
  });
});
