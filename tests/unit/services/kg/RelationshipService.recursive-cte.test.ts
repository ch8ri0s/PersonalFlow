import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipService } from '../../../../src/services/kg/RelationshipService';
import type { DatabaseService } from '../../../../src/types/services';

describe('RelationshipService - Recursive CTE Network Traversal', () => {
  let relationshipService: RelationshipService;
  let mockDb: DatabaseService;
  let mockPreparedStmt: any;

  beforeEach(async () => {
    // Create mock prepared statement
    mockPreparedStmt = {
      get: vi.fn(),
      all: vi.fn(),
      run: vi.fn(),
    };

    // Create comprehensive mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue(mockPreparedStmt),
        transaction: vi.fn().mockImplementation((fn) => fn()),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn().mockResolvedValue(null),
    } as any;

    relationshipService = new RelationshipService(mockDb);
    await relationshipService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Input Validation', () => {
    it('should reject invalid entity ID', async () => {
      const result = await relationshipService.getEntityNetwork('', 3);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid entity ID provided');
    });

    it('should reject depth > 5', async () => {
      const result = await relationshipService.getEntityNetwork(
        'valid-uuid-1234-5678-9012-123456789012',
        6
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('Maximum depth exceeded');
    });

    it('should reject negative depth', async () => {
      const result = await relationshipService.getEntityNetwork(
        'valid-uuid-1234-5678-9012-123456789012',
        -1
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('Maximum depth exceeded');
    });

    it('should reject invalid UUID format', async () => {
      const result = await relationshipService.getEntityNetwork(
        'not-a-uuid',
        3
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid entity ID format');
    });
  });

  describe('Entity Existence Check', () => {
    it('should handle non-existent entity', async () => {
      // Mock empty result for entity lookup
      mockPreparedStmt.get.mockReturnValueOnce(null);

      const result = await relationshipService.getEntityNetwork(
        '12345678-1234-5678-9012-123456789012',
        3
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain('Entity not found');
    });

    it('should proceed with existing entity', async () => {
      // Mock entity found
      mockPreparedStmt.get.mockReturnValueOnce({
        id: '12345678-1234-5678-9012-123456789012',
        type: 'Contact',
        name: 'Test Person',
        properties: '{"first_name": "Test", "last_name": "Person"}',
        is_current: 1,
        created_at: new Date().toISOString(),
      });

      // Mock empty network (no relations)
      mockPreparedStmt.all.mockReturnValueOnce([
        {
          id: '12345678-1234-5678-9012-123456789012',
          type: 'Contact',
          name: 'Test Person',
          properties: '{"first_name": "Test", "last_name": "Person"}',
          is_current: 1,
          created_at: new Date().toISOString(),
          depth: 0,
          path: '["12345678-1234-5678-9012-123456789012"]',
        },
      ]);

      const result = await relationshipService.getEntityNetwork(
        '12345678-1234-5678-9012-123456789012',
        3
      );
      expect(result.success).toBe(true);
      expect(result.data?.nodes).toHaveLength(1);
    });
  });

  describe('Depth 0 Special Case', () => {
    it('should return only root entity for depth 0', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';
      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{"first_name": "Test", "last_name": "Person"}',
        is_current: 1,
        created_at: new Date().toISOString(),
      });

      const result = await relationshipService.getEntityNetwork(entityId, 0);

      expect(result.success).toBe(true);
      expect(result.data?.nodes).toHaveLength(1);
      expect(result.data?.edges).toHaveLength(0);
      expect(result.data?.metadata.maxDepth).toBe(0);
      expect(result.data?.nodes[0].depth).toBe(0);
      expect(result.data?.nodes[0].path).toEqual([entityId]);
    });
  });

  describe('CTE Query Construction', () => {
    it('should build proper CTE query with filters', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      // Mock entity found
      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      // Mock CTE query result
      mockPreparedStmt.all.mockReturnValueOnce([
        {
          id: entityId,
          type: 'Contact',
          name: 'Test Person',
          properties: '{}',
          depth: 0,
          path: `["${entityId}"]`,
        },
      ]);

      const result = await relationshipService.getEntityNetwork(entityId, 3, {
        relationTypes: ['has_email'],
        entityTypes: ['Contact', 'Email'],
      });

      expect(result.success).toBe(true);

      // Verify CTE query was called
      expect(mockDb.db.prepare).toHaveBeenCalled();
      const prepareCall = (mockDb.db.prepare as any).mock.calls.find(
        (call: any[]) => call[0].includes('WITH RECURSIVE network')
      );
      expect(prepareCall).toBeDefined();

      // Verify filters were applied
      const query = prepareCall[0];
      expect(query).toContain('r.relation_type IN (?)');
      expect(query).toContain('e.type IN (?,?)'); // Two entity types: Contact, Email
    });
  });

  describe('Cycle Detection', () => {
    it('should detect cycles in path', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      // Mock entity found
      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      // Mock CTE result with cycle (duplicate in path)
      mockPreparedStmt.all.mockReturnValueOnce([
        {
          id: entityId,
          type: 'Contact',
          name: 'Test Person',
          properties: '{}',
          depth: 0,
          path: `["${entityId}"]`,
        },
        {
          id: 'other-entity-id',
          type: 'Contact',
          name: 'Other Person',
          properties: '{}',
          depth: 1,
          path: `["${entityId}", "other-entity-id", "${entityId}"]`, // Cycle detected
        },
      ]);

      const result = await relationshipService.getEntityNetwork(entityId, 3);

      expect(result.success).toBe(true);
      expect(result.data?.metadata.cyclesDetected).toBeGreaterThan(0);
    });
  });

  describe('Performance Metadata', () => {
    it('should include execution time in metadata', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      mockPreparedStmt.all.mockReturnValueOnce([
        {
          id: entityId,
          type: 'Contact',
          name: 'Test Person',
          properties: '{}',
          depth: 0,
          path: `["${entityId}"]`,
        },
      ]);

      const result = await relationshipService.getEntityNetwork(entityId, 3);

      expect(result.success).toBe(true);
      expect(result.data?.metadata.executionTimeMs).toBeGreaterThanOrEqual(0);
      expect(result.data?.metadata.totalNodes).toBe(1);
      expect(result.data?.metadata.totalEdges).toBe(0);
      expect(result.data?.metadata.maxDepth).toBe(3);
    });
  });

  describe('Backward Compatibility', () => {
    it('should work with minimal parameters', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      mockPreparedStmt.all.mockReturnValueOnce([
        {
          id: entityId,
          type: 'Contact',
          name: 'Test Person',
          properties: '{}',
          depth: 0,
          path: `["${entityId}"]`,
        },
      ]);

      // Test with just entity ID (should use default depth 3)
      const result = await relationshipService.getEntityNetwork(entityId);

      expect(result.success).toBe(true);
      expect(result.data?.metadata.maxDepth).toBe(3);
    });

    it('should work with entity ID and depth only', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      mockPreparedStmt.all.mockReturnValueOnce([
        {
          id: entityId,
          type: 'Contact',
          name: 'Test Person',
          properties: '{}',
          depth: 0,
          path: `["${entityId}"]`,
        },
      ]);

      const result = await relationshipService.getEntityNetwork(entityId, 2);

      expect(result.success).toBe(true);
      expect(result.data?.metadata.maxDepth).toBe(2);
    });
  });

  describe('Edge Processing', () => {
    it('should process relationships into edges', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';
      const relatedId = '87654321-4321-8765-2109-876543210987';

      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      // Mock CTE result with relationship
      mockPreparedStmt.all.mockReturnValueOnce([
        {
          id: entityId,
          type: 'Contact',
          name: 'Test Person',
          properties: '{}',
          depth: 0,
          path: `["${entityId}"]`,
          relation_type: null,
          from_entity_id: null,
          to_entity_id: null,
          relation_properties: null,
        },
        {
          id: relatedId,
          type: 'Email',
          name: 'test@example.com',
          properties: '{"address": "test@example.com"}',
          depth: 1,
          path: `["${entityId}", "${relatedId}"]`,
          relation_type: 'has_email',
          from_entity_id: entityId,
          to_entity_id: relatedId,
          relation_properties: '{"is_primary": true}',
        },
      ]);

      const result = await relationshipService.getEntityNetwork(entityId, 3);

      expect(result.success).toBe(true);
      expect(result.data?.nodes).toHaveLength(2);
      expect(result.data?.edges).toHaveLength(1);
      expect(result.data?.edges[0]).toEqual({
        from: entityId,
        to: relatedId,
        relationType: 'has_email',
        properties: { is_primary: true },
      });
    });

    it('should handle edges without properties', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';
      const relatedId = '87654321-4321-8765-2109-876543210987';

      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      mockPreparedStmt.all.mockReturnValueOnce([
        {
          id: entityId,
          type: 'Contact',
          name: 'Test Person',
          properties: '{}',
          depth: 0,
          path: `["${entityId}"]`,
          relation_type: null,
          from_entity_id: null,
          to_entity_id: null,
          relation_properties: null,
        },
        {
          id: relatedId,
          type: 'Phone',
          name: '555-1234',
          properties: '{"number": "555-1234"}',
          depth: 1,
          path: `["${entityId}", "${relatedId}"]`,
          relation_type: 'has_phone',
          from_entity_id: entityId,
          to_entity_id: relatedId,
          relation_properties: null,
        },
      ]);

      const result = await relationshipService.getEntityNetwork(entityId, 3);

      expect(result.success).toBe(true);
      expect(result.data?.edges[0].properties).toBeUndefined();
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      mockPreparedStmt.get.mockImplementationOnce(() => {
        throw new Error('Database connection failed');
      });

      const result = await relationshipService.getEntityNetwork(
        '12345678-1234-5678-9012-123456789012',
        3
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection failed');
    });

    it('should handle malformed JSON in properties', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: 'invalid-json',
        is_current: 1,
      });

      const result = await relationshipService.getEntityNetwork(entityId, 3);

      // Should handle the error gracefully
      expect(result.success).toBe(false);
    });
  });
});
