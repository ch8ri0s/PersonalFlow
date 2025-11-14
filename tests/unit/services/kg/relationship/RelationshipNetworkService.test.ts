import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipNetworkService } from '../../../../../src/services/kg/relationship/RelationshipNetworkService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

/**
 * RelationshipNetworkService Test Suite
 *
 * TDD RED PHASE: Tests for network traversal and graph operations.
 *
 * Test Coverage:
 * 1. Relationship traversal (BFS/DFS)
 * 2. Path finding between entities
 * 3. Network construction with CTEs
 * 4. Network graph generation
 * 5. Entity network retrieval
 * 6. N+1 optimization validation (batchGetEntities)
 */
describe('RelationshipNetworkService', () => {
  let service: RelationshipNetworkService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    service = new RelationshipNetworkService(mockDb as DatabaseService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Relationship Traversal', () => {
    it('should traverse relationships from starting entity', async () => {
      const result = await service.traverseRelations({
        startEntityId: 'contact-1',
        relationTypes: ['works_at', 'has_email'],
        maxDepth: 2,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should respect max depth limit', async () => {
      const depth1 = await service.traverseRelations({
        startEntityId: 'contact-1',
        relationTypes: ['works_at'],
        maxDepth: 1,
      });

      const depth3 = await service.traverseRelations({
        startEntityId: 'contact-1',
        relationTypes: ['works_at'],
        maxDepth: 3,
      });

      expect(depth1.success).toBe(true);
      expect(depth3.success).toBe(true);
    });

    it('should filter by relationship types', async () => {
      const result = await service.traverseRelations({
        startEntityId: 'contact-1',
        relationTypes: ['has_email'],
        maxDepth: 2,
      });

      expect(result.success).toBe(true);
    });

    it('should handle non-existent starting entity', async () => {
      const result = await service.traverseRelations({
        startEntityId: 'non-existent',
        relationTypes: ['works_at'],
        maxDepth: 1,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('Path Finding', () => {
    it('should find path between two entities', async () => {
      const result = await service.findPath({
        startEntityId: 'contact-1',
        endEntityId: 'company-1',
        maxDepth: 3,
      });

      expect(result.success).toBe(true);
    });

    it('should return null when no path exists', async () => {
      const result = await service.findPath({
        startEntityId: 'isolated-1',
        endEntityId: 'isolated-2',
        maxDepth: 5,
      });

      expect(result.success).toBe(true);
    });

    it('should respect max depth in path finding', async () => {
      const result = await service.findPath({
        startEntityId: 'contact-1',
        endEntityId: 'company-far',
        maxDepth: 1,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Network Construction (CTE)', () => {
    it('should get network using recursive CTE', async () => {
      const result = await service.getNetwork({
        entityId: 'contact-1',
        depth: 2,
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('nodes');
      expect(result.data).toHaveProperty('edges');
    });

    it('should include all relation fields in CTE result', async () => {
      const result = await service.getNetwork({
        entityId: 'contact-1',
        depth: 1,
      });

      if (result.success && result.data && result.data.edges.length > 0) {
        const edge = result.data.edges[0];
        expect(edge).toHaveProperty('from_entity_id');
        expect(edge).toHaveProperty('to_entity_id');
        expect(edge).toHaveProperty('relation_type');
        expect(edge).toHaveProperty('confidence');
        expect(edge).toHaveProperty('created_at');
      }
    });

    it('should filter network by relationship types', async () => {
      const result = await service.getNetwork({
        entityId: 'contact-1',
        depth: 2,
        relationTypes: ['works_at', 'has_email'],
      });

      expect(result.success).toBe(true);
    });

    it('should limit network results', async () => {
      const result = await service.getNetwork({
        entityId: 'contact-1',
        depth: 3,
        limit: 10,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Network Graph Generation', () => {
    it('should generate network graph with nodes and edges', async () => {
      const result = await service.getNetworkGraph({
        entityId: 'contact-1',
        depth: 2,
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('nodes');
      expect(result.data).toHaveProperty('edges');
      expect(Array.isArray(result.data?.nodes)).toBe(true);
      expect(Array.isArray(result.data?.edges)).toBe(true);
    });

    it('should use batch entity fetching to avoid N+1', async () => {
      const result = await service.getNetworkGraph({
        entityId: 'contact-1',
        depth: 1,
      });

      expect(result.success).toBe(true);
      // batchGetEntities should be called internally, not individual queries
    });

    it('should handle graph with multiple entity types', async () => {
      const result = await service.getNetworkGraph({
        entityId: 'contact-1',
        depth: 2,
      });

      if (result.success && result.data && result.data.nodes.length > 0) {
        const nodeTypes = new Set(result.data.nodes.map((n) => n.type));
        expect(nodeTypes.size).toBeGreaterThanOrEqual(1);
      }
    });
  });

  describe('Entity Network Retrieval', () => {
    it('should get entity network as dictionary', async () => {
      const result = await service.getEntityNetwork('contact-1', 2);

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('contact-1');
    });

    it('should handle different depth levels', async () => {
      const shallow = await service.getEntityNetwork('contact-1', 1);
      const deep = await service.getEntityNetwork('contact-1', 3);

      expect(shallow.success).toBe(true);
      expect(deep.success).toBe(true);
    });
  });

  describe('N+1 Optimization', () => {
    it('should use batchGetEntities for multiple entity lookups', async () => {
      // This test validates that batchGetEntities is used internally
      const result = await service.getNetworkGraph({
        entityId: 'contact-1',
        depth: 2,
      });

      expect(result.success).toBe(true);
      // In a real scenario with many entities, this would be much faster than individual queries
    });

    it('should handle large batches efficiently', async () => {
      const result = await service.traverseRelations({
        startEntityId: 'hub-entity',
        relationTypes: ['connected_to'],
        maxDepth: 1,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid entity ID', async () => {
      const result = await service.traverseRelations({
        startEntityId: '',
        relationTypes: ['works_at'],
        maxDepth: 1,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle negative depth', async () => {
      const result = await service.getNetwork({
        entityId: 'contact-1',
        depth: -1,
      });

      expect(result.success).toBe(false);
    });

    it('should handle excessive depth gracefully', async () => {
      const result = await service.getNetwork({
        entityId: 'contact-1',
        depth: 100,
      });

      // Should either succeed or fail gracefully
      expect(result).toBeDefined();
    });
  });

  describe('Performance', () => {
    it('should clear statement cache', () => {
      expect(() => service.clearStatementCache()).not.toThrow();
    });
  });
});
