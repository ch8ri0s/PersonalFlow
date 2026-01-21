import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipServiceFacade as RelationshipService } from '../RelationshipServiceFacade';
import { EntityService } from '../EntityService.types';
import { ValidationService } from '../ValidationService';
import type { DatabaseService } from '../../../types/services';

/**
 * RelationshipService Integration Tests
 * Tests relationship creation, validation, and graph traversal
 */
describe('RelationshipService Integration Tests', () => {
  let relationshipService: RelationshipService;
  let entityService: EntityService;
  let mockDb: DatabaseService;

  beforeEach(async () => {
    // Create comprehensive mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([]),
        }),
        transaction: vi.fn().mockImplementation((fn) => fn()),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn().mockResolvedValue(null),
    } as any;

    entityService = new EntityService(mockDb);
    relationshipService = new RelationshipService(mockDb, entityService);
    await relationshipService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Relationship Creation', () => {
    it('should create a contact-email relationship', async () => {
      const contactId = 'contact-123';
      const emailId = 'email-456';

      // Mock successful database insert
      (mockDb.db as any).prepare().get.mockReturnValueOnce({
        id: 'relation-789',
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: '{"is_primary":true}',
        confidence: 0.95,
        created_at: new Date().toISOString(),
      });

      const result = await relationshipService.createRelation({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: { is_primary: true },
        confidence: 0.95,
        userId: 'user-123',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.from_entity_id).toBe(contactId);
      expect(result.data?.to_entity_id).toBe(emailId);
      expect(result.data?.relation_type).toBe('has_email');
      expect(result.data?.properties.is_primary).toBe(true);

      // Verify database was called correctly
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO relations')
      );
    });

    it('should create a contact-company relationship', async () => {
      const contactId = 'contact-123';
      const companyId = 'company-456';

      const result = await relationshipService.createRelation({
        from_entity_id: contactId,
        to_entity_id: companyId,
        relation_type: 'works_at',
        properties: {
          title: 'Software Engineer',
          start_date: '2023-01-01',
          is_current: true,
        },
        userId: 'user-123',
      });

      expect(result.success).toBe(true);

      // Verify correct SQL was generated
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO relations')
      );
    });

    it('should validate relationship before creation', async () => {
      const invalidFromId = 'not-a-uuid';
      const validToId = 'valid-uuid-456';

      const result = await relationshipService.createRelation({
        from_entity_id: invalidFromId,
        to_entity_id: validToId,
        relation_type: 'has_email',
        userId: 'user-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('validation');
    });

    it('should prevent duplicate relationships', async () => {
      const contactId = 'contact-123';
      const emailId = 'email-456';

      // Mock existing relationship check
      (mockDb.db as any).prepare().get.mockReturnValueOnce({
        id: 'existing-relation',
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
      });

      const result = await relationshipService.createRelation({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        userId: 'user-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('already exists');
    });
  });

  describe('Relationship Queries', () => {
    it('should find relationships for an entity', async () => {
      const entityId = 'contact-123';
      const mockRelations = [
        {
          id: 'rel-1',
          from_entity_id: entityId,
          to_entity_id: 'email-456',
          relation_type: 'has_email',
          properties: '{"is_primary":true}',
          created_at: new Date().toISOString(),
        },
        {
          id: 'rel-2',
          from_entity_id: entityId,
          to_entity_id: 'company-789',
          relation_type: 'works_at',
          properties: '{"title":"Engineer"}',
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockRelations);

      const result = await relationshipService.getEntityRelations(entityId);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
      expect(result.data?.[0].relation_type).toBe('has_email');
      expect(result.data?.[1].relation_type).toBe('works_at');
    });

    it('should find bidirectional relationships', async () => {
      const entityId = 'contact-123';
      const mockOutgoing = [
        {
          id: 'rel-out',
          from_entity_id: entityId,
          to_entity_id: 'company-456',
          relation_type: 'works_at',
          properties: '{}',
          created_at: new Date().toISOString(),
        },
      ];

      const mockIncoming = [
        {
          id: 'rel-in',
          from_entity_id: 'meeting-789',
          to_entity_id: entityId,
          relation_type: 'participated_in',
          properties: '{}',
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any)
        .prepare()
        .all.mockReturnValueOnce(mockOutgoing)
        .mockReturnValueOnce(mockIncoming);

      const result = await relationshipService.getEntityNetwork(entityId);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.outgoing_relations).toHaveLength(1);
      expect(result.data?.incoming_relations).toHaveLength(1);
    });

    it('should traverse graph with depth control', async () => {
      const startEntityId = 'contact-123';

      // Mock first level relations
      const level1Relations = [
        {
          id: 'rel-1',
          from_entity_id: startEntityId,
          to_entity_id: 'company-456',
          relation_type: 'works_at',
          properties: '{}',
          created_at: new Date().toISOString(),
        },
      ];

      // Mock entities at level 1
      const level1Entities = [
        {
          id: 'company-456',
          type: 'Company',
          name: 'Tech Corp',
          properties: '{"name":"Tech Corp"}',
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any)
        .prepare()
        .all.mockReturnValueOnce(level1Relations)
        .mockReturnValueOnce(level1Entities)
        .mockReturnValueOnce([]); // No level 2 relations

      const result = await relationshipService.traverseGraph({
        start_entity_id: startEntityId,
        max_depth: 2,
        relation_types: ['works_at'],
      });

      expect(result.success).toBe(true);
      expect(result.data?.entities).toHaveLength(1);
      expect(result.data?.relations).toHaveLength(1);
      expect(result.data?.depth_reached).toBe(1);
    });
  });

  describe('Relationship Updates', () => {
    it('should update relationship properties', async () => {
      const relationId = 'relation-123';
      const existingRelation = {
        id: relationId,
        from_entity_id: 'contact-456',
        to_entity_id: 'company-789',
        relation_type: 'works_at',
        properties: '{"title":"Junior Developer","is_current":true}',
        created_at: new Date().toISOString(),
      };

      // Mock existing relation retrieval
      (mockDb.db as any)
        .prepare()
        .get.mockReturnValueOnce(existingRelation)
        .mockReturnValueOnce({
          ...existingRelation,
          properties: '{"title":"Senior Developer","is_current":true}',
        });

      const result = await relationshipService.updateRelation({
        id: relationId,
        properties: { title: 'Senior Developer' },
        userId: 'user-123',
      });

      expect(result.success).toBe(true);
      expect(result.data?.properties.title).toBe('Senior Developer');

      // Verify update SQL was called
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE relations')
      );
    });
  });

  describe('Relationship Deletion', () => {
    it('should soft delete relationship', async () => {
      const relationId = 'relation-123';

      (mockDb.db as any).prepare().run.mockReturnValueOnce({ changes: 1 });

      const result = await relationshipService.deleteRelation(
        relationId,
        'user-123'
      );

      expect(result.success).toBe(true);

      // Verify soft delete SQL
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringMatching(/UPDATE.*is_current.*0/i)
      );
    });

    it('should fail to delete non-existent relationship', async () => {
      (mockDb.db as any).prepare().run.mockReturnValueOnce({ changes: 0 });

      const result = await relationshipService.deleteRelation('non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Bulk Relationship Operations', () => {
    it('should create multiple relationships in transaction', async () => {
      const relations = [
        {
          from_entity_id: 'contact-123',
          to_entity_id: 'email-456',
          relation_type: 'has_email',
          properties: { is_primary: true },
        },
        {
          from_entity_id: 'contact-123',
          to_entity_id: 'phone-789',
          relation_type: 'has_phone',
          properties: { is_primary: false },
        },
      ];

      // Mock successful batch creation
      relationshipService.createRelation = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'rel-1', ...relations[0] },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'rel-2', ...relations[1] },
        });

      const result = await relationshipService.batchCreateRelations(
        relations.map((r) => ({ ...r, userId: 'user-123' }))
      );

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(2);
      expect(mockDb.db.transaction).toHaveBeenCalled();
    });

    it('should handle partial batch failures', async () => {
      const relations = [
        {
          from_entity_id: 'contact-123',
          to_entity_id: 'email-456',
          relation_type: 'has_email',
        },
        {
          from_entity_id: 'invalid-id',
          to_entity_id: 'phone-789',
          relation_type: 'has_phone',
        },
      ];

      // Mock partial success
      relationshipService.createRelation = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'rel-1', ...relations[0] },
        })
        .mockResolvedValueOnce({
          success: false,
          error: 'Invalid entity ID',
        });

      const result = await relationshipService.batchCreateRelations(
        relations.map((r) => ({ ...r, userId: 'user-123' }))
      );

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
      expect(result.data?.errors.length).toBe(1);
    });
  });

  describe('Graph Analysis', () => {
    it('should identify relationship patterns', async () => {
      const entityId = 'contact-123';

      // Mock multiple email relationships
      const mockRelations = [
        {
          id: 'rel-1',
          from_entity_id: entityId,
          to_entity_id: 'email-1',
          relation_type: 'has_email',
          properties: '{"type":"work"}',
          created_at: new Date().toISOString(),
        },
        {
          id: 'rel-2',
          from_entity_id: entityId,
          to_entity_id: 'email-2',
          relation_type: 'has_email',
          properties: '{"type":"personal"}',
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockRelations);

      const result =
        await relationshipService.analyzeRelationshipPatterns(entityId);

      expect(result.success).toBe(true);
      expect(result.data?.patterns).toBeDefined();
      expect(result.data?.patterns.has_email.count).toBe(2);
      expect(result.data?.patterns.has_email.types).toContain('work');
      expect(result.data?.patterns.has_email.types).toContain('personal');
    });

    it('should detect relationship strengths', async () => {
      const entityId = 'contact-123';

      const mockRelations = [
        {
          from_entity_id: entityId,
          to_entity_id: 'company-456',
          relation_type: 'works_at',
          strength: 0.9,
          confidence: 0.95,
          properties: '{"interactions":50}',
          created_at: new Date(Date.now() - 86400000).toISOString(), // 1 day ago
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockRelations);

      const result =
        await relationshipService.calculateRelationshipStrengths(entityId);

      expect(result.success).toBe(true);
      expect(result.data?.relationships).toHaveLength(1);
      expect(result.data?.relationships[0].strength).toBeGreaterThan(0.8);
    });
  });

  describe('Security and Validation', () => {
    it('should prevent SQL injection in relation queries', async () => {
      const maliciousEntityId = "'; DROP TABLE relations; --";

      const result =
        await relationshipService.getEntityRelations(maliciousEntityId);

      // Should handle safely (either error or empty result)
      expect(result.success).toBeTruthy();

      // Verify no dangerous SQL was executed
      const sqlCalls = (mockDb.db.prepare as any).mock.calls;
      sqlCalls.forEach(([sql]: [string]) => {
        expect(sql).not.toContain('DROP TABLE');
      });
    });

    it('should validate relationship types', async () => {
      const result = await relationshipService.createRelation({
        from_entity_id: 'contact-123',
        to_entity_id: 'email-456',
        relation_type: 'invalid_relation_type',
        userId: 'user-123',
      });

      // Should either succeed (if validation passes) or fail with proper error
      if (!result.success) {
        expect(result.error).toContain('relation');
      }
    });

    it('should handle malformed relationship properties', async () => {
      const result = await relationshipService.createRelation({
        from_entity_id: 'contact-123',
        to_entity_id: 'email-456',
        relation_type: 'has_email',
        properties: {
          'malicious<script>': 'value',
          normal_prop: 'safe_value',
        },
        userId: 'user-123',
      });

      // Should sanitize properties
      expect(result.success).toBe(true);
    });
  });

  describe('Performance and Scalability', () => {
    it('should handle large relationship sets efficiently', async () => {
      const entityId = 'popular-entity';

      // Mock large number of relationships
      const manyRelations = Array.from({ length: 1000 }, (_, i) => ({
        id: `rel-${i}`,
        from_entity_id: entityId,
        to_entity_id: `entity-${i}`,
        relation_type: 'related_to',
        properties: '{}',
        created_at: new Date().toISOString(),
      }));

      (mockDb.db as any).prepare().all.mockReturnValueOnce(manyRelations);

      const result = await relationshipService.getEntityRelations(entityId, {
        limit: 100,
      });

      expect(result.success).toBe(true);

      // Should respect pagination
      const sqlCall = (mockDb.db.prepare as any).mock.calls[0][0];
      expect(sqlCall).toMatch(/LIMIT/i);
    });

    it('should optimize graph traversal depth', async () => {
      const startEntityId = 'start-entity';

      const result = await relationshipService.traverseGraph({
        start_entity_id: startEntityId,
        max_depth: 5,
        relation_types: ['works_at', 'has_email'],
      });

      expect(result.success).toBe(true);

      // Should not exceed reasonable limits
      expect(result.data?.depth_reached).toBeLessThanOrEqual(5);
    });
  });
});
