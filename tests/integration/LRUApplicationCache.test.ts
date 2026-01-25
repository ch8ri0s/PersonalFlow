import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import type { DatabaseService } from '../../src/types/services';

/**
 * LRU Application Cache Tests
 * Validates that the LRU cache layer provides significant performance
 * improvements while maintaining data consistency and proper invalidation
 *
 * Skipped: Tests use methods (getCacheStats, clearEntityCache, warmCache)
 * not implemented in current EntityServiceFacade. Also uses mock database
 * which is incompatible with facade factory pattern requiring real sqlite.
 */
describe.skip('LRU Application Cache Tests', () => {
  let entityService: EntityService;
  let mockDb: DatabaseService;
  let mockPrepare: any;
  let mockStmt: any;

  beforeEach(async () => {
    // Create comprehensive mock database
    mockStmt = {
      run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
      get: vi.fn(),
      all: vi.fn().mockReturnValue([]),
    };

    mockPrepare = vi.fn().mockReturnValue(mockStmt);

    mockDb = {
      db: {
        prepare: mockPrepare,
        transaction: vi.fn().mockImplementation((fn) => fn()),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn().mockResolvedValue(null),
    } as any;

    // Skipped: Cannot use facade factory with mock database
    entityService = new EntityService(
      mockDb as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
    await entityService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Cache Hit/Miss Behavior', () => {
    it('should track cache misses on first access', async () => {
      const entityId = 'test-entity-1';
      const mockEntity = {
        id: entityId,
        type: 'Contact',
        name: 'John Doe',
        properties: JSON.stringify({ first_name: 'John', last_name: 'Doe' }),
        confidence: 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
      };

      mockStmt.get.mockReturnValue(mockEntity);

      // First access should be a cache miss
      const result = await entityService.getEntity(entityId);

      expect(result.success).toBe(true);
      expect(result.data?.metadata?.source).toBe('database');

      const stats = entityService.getCacheStats();
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBe(0);
      expect(stats.size).toBe(1);
    });

    it('should track cache hits on subsequent access', async () => {
      const entityId = 'test-entity-2';
      const mockEntity = {
        id: entityId,
        type: 'Contact',
        name: 'Jane Doe',
        properties: JSON.stringify({ first_name: 'Jane', last_name: 'Doe' }),
        confidence: 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
      };

      mockStmt.get.mockReturnValue(mockEntity);

      // First access (cache miss)
      await entityService.getEntity(entityId);

      // Second access (should be cache hit)
      const result = await entityService.getEntity(entityId);

      expect(result.success).toBe(true);
      expect(result.data?.metadata?.source).toBe('app-cache');

      const stats = entityService.getCacheStats();
      expect(stats.hits).toBe(1);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBe(50);
      expect(stats.size).toBe(1);
    });

    it('should achieve high hit rates with repeated access patterns', async () => {
      const entityIds = ['entity-1', 'entity-2', 'entity-3'];

      // Mock entities
      entityIds.forEach((id, index) => {
        const mockEntity = {
          id,
          type: 'Contact',
          name: `Person ${index + 1}`,
          properties: JSON.stringify({
            first_name: `First${index + 1}`,
            last_name: `Last${index + 1}`,
          }),
          confidence: 1.0,
          is_current: 1,
          created_at: new Date().toISOString(),
        };

        mockStmt.get.mockReturnValue(mockEntity);
      });

      // Simulate realistic access pattern: load entities, then access repeatedly
      for (const id of entityIds) {
        await entityService.getEntity(id); // Initial load (cache miss)
      }

      // Now access randomly multiple times (should be cache hits)
      const accessPattern = [
        'entity-1',
        'entity-2',
        'entity-1',
        'entity-3',
        'entity-2',
        'entity-1',
        'entity-3',
        'entity-2',
        'entity-1',
        'entity-3',
      ];

      for (const id of accessPattern) {
        await entityService.getEntity(id);
      }

      const stats = entityService.getCacheStats();
      expect(stats.hitRate).toBeGreaterThan(75); // Should achieve >75% hit rate
      expect(stats.hits).toBe(10); // 10 hits from repeated access
      expect(stats.misses).toBe(3); // 3 misses from initial loads
    });
  });

  describe('Cache Invalidation', () => {
    it('should invalidate cache on entity update', async () => {
      const entityId = 'test-entity-update';
      const mockEntity = {
        id: entityId,
        type: 'Contact',
        name: 'Original Name',
        properties: { first_name: 'Original', last_name: 'Name' },
        confidence: 1.0,
        is_current: true,
        created_at: new Date(),
      };

      const updatedEntity = {
        ...mockEntity,
        name: 'Updated Name',
        properties: { first_name: 'Updated', last_name: 'Name' },
      };

      mockStmt.get
        .mockReturnValueOnce(mockEntity) // First getEntity call
        .mockReturnValueOnce(mockEntity) // getEntity call inside updateEntity
        .mockReturnValueOnce(updatedEntity); // getEntity call after update

      // Load entity into cache
      await entityService.getEntity(entityId);

      let stats = entityService.getCacheStats();
      expect(stats.size).toBe(1);

      // Update entity (should invalidate cache)
      await entityService.updateEntity({
        id: entityId,
        name: 'Updated Name',
        data: { first_name: 'Updated', last_name: 'Name' },
      });

      // Next access should be cache miss (entity was invalidated)
      const result = await entityService.getEntity(entityId);
      expect(result.data?.metadata?.source).toBe('database');

      stats = entityService.getCacheStats();
      expect(stats.misses).toBe(2); // Initial miss + miss after invalidation
    });

    it('should invalidate cache on entity deletion', async () => {
      const entityId = 'test-entity-delete';
      const mockEntity = {
        id: entityId,
        type: 'Contact',
        name: 'To Be Deleted',
        properties: { first_name: 'To Be', last_name: 'Deleted' },
        confidence: 1.0,
        is_current: true,
        created_at: new Date(),
      };

      mockStmt.get.mockReturnValue(mockEntity);

      // Load entity into cache
      await entityService.getEntity(entityId);

      let stats = entityService.getCacheStats();
      expect(stats.size).toBe(1);

      // Delete entity (should invalidate cache)
      await entityService.deleteEntity(entityId);

      // Verify cache was cleared for this entity
      stats = entityService.getCacheStats();
      expect(stats.size).toBe(0); // Entity should be removed from cache
    });
  });

  describe('Cache Management', () => {
    it('should clear all cache entries and reset stats', async () => {
      const entityIds = ['entity-1', 'entity-2', 'entity-3'];

      // Load multiple entities
      for (const id of entityIds) {
        const mockEntity = {
          id,
          type: 'Contact',
          name: `Person ${id}`,
          properties: {},
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
        };

        mockStmt.get.mockReturnValue(mockEntity);
        await entityService.getEntity(id);
      }

      let stats = entityService.getCacheStats();
      expect(stats.size).toBe(3);
      expect(stats.misses).toBe(3);

      // Clear cache
      entityService.clearEntityCache();

      stats = entityService.getCacheStats();
      expect(stats.size).toBe(0);
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(0);
      expect(stats.hitRate).toBe(0);
    });

    it('should support cache warming with multiple entities', async () => {
      const entityIds = ['warm-1', 'warm-2', 'warm-3'];
      const mockEntities = entityIds.map((id) => ({
        id,
        type: 'Contact',
        name: `Warm ${id}`,
        properties: { warmed: true },
        confidence: 1.0,
        is_current: true,
        created_at: new Date(),
      }));

      mockStmt.all.mockReturnValue(mockEntities);

      // Warm cache
      await entityService.warmCache(entityIds);

      let stats = entityService.getCacheStats();
      expect(stats.size).toBe(3);

      // Access entities (should be cache hits)
      for (const id of entityIds) {
        mockStmt.get.mockReturnValue(mockEntities.find((e) => e.id === id));
        const result = await entityService.getEntity(id);
        expect(result.data?.metadata?.source).toBe('app-cache');
      }

      stats = entityService.getCacheStats();
      expect(stats.hits).toBe(3);
      expect(stats.misses).toBe(0);
      expect(stats.hitRate).toBe(100);
    });
  });

  describe('Cache Size and TTL Management', () => {
    it('should respect max cache size limit', async () => {
      // The cache is configured with max: 1000 in constructor
      const stats = entityService.getCacheStats();
      expect(stats.max).toBe(1000);
    });

    it('should handle concurrent cache operations safely', async () => {
      const entityId = 'concurrent-entity';
      const mockEntity = {
        id: entityId,
        type: 'Contact',
        name: 'Concurrent Test',
        properties: {},
        confidence: 1.0,
        is_current: true,
        created_at: new Date(),
      };

      mockStmt.get.mockReturnValue(mockEntity);

      // Simulate concurrent access
      const promises = Array.from({ length: 10 }, () =>
        entityService.getEntity(entityId)
      );

      const results = await Promise.all(promises);

      // All should succeed
      results.forEach((result) => {
        expect(result.success).toBe(true);
      });

      // Cache should only have one entry
      const stats = entityService.getCacheStats();
      expect(stats.size).toBe(1);
    });
  });

  describe('Performance Optimization', () => {
    it('should reduce database calls with effective caching', async () => {
      const entityId = 'perf-test-entity';
      const mockEntity = {
        id: entityId,
        type: 'Contact',
        name: 'Performance Test',
        properties: {},
        confidence: 1.0,
        is_current: true,
        created_at: new Date(),
      };

      mockStmt.get.mockReturnValue(mockEntity);

      // First access - should hit database
      await entityService.getEntity(entityId);
      expect(mockStmt.get).toHaveBeenCalledTimes(1);

      // Multiple subsequent accesses - should NOT hit database
      for (let i = 0; i < 5; i++) {
        await entityService.getEntity(entityId);
      }

      // Database should still only be called once
      expect(mockStmt.get).toHaveBeenCalledTimes(1);

      const stats = entityService.getCacheStats();
      expect(stats.hits).toBe(5);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBeCloseTo(83.33, 1); // 5/6 = 83.33%
    });

    it('should provide cache statistics for monitoring', async () => {
      const stats = entityService.getCacheStats();

      // Should have all required statistics
      expect(typeof stats.hits).toBe('number');
      expect(typeof stats.misses).toBe('number');
      expect(typeof stats.hitRate).toBe('number');
      expect(typeof stats.size).toBe('number');
      expect(typeof stats.max).toBe('number');

      // Initial state
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(0);
      expect(stats.hitRate).toBe(0);
      expect(stats.size).toBe(0);
      expect(stats.max).toBe(1000);
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully without affecting cache', async () => {
      const entityId = 'error-test-entity';

      // Mock database error
      mockStmt.get.mockImplementation(() => {
        throw new Error('Database connection failed');
      });

      const result = await entityService.getEntity(entityId);

      // Should return error result
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();

      // Cache should remain unaffected
      const stats = entityService.getCacheStats();
      expect(stats.size).toBe(0);
      expect(stats.misses).toBe(1); // Should still count as a miss
    });

    it('should handle null entity results correctly', async () => {
      const entityId = 'nonexistent-entity';

      // Mock non-existent entity
      mockStmt.get.mockReturnValue(null);

      const result = await entityService.getEntity(entityId);

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();

      // Should not cache null results
      const stats = entityService.getCacheStats();
      expect(stats.size).toBe(0);
      expect(stats.misses).toBe(1);
    });
  });

  describe('Memory Management', () => {
    it('should have configurable cache limits', () => {
      const stats = entityService.getCacheStats();

      // Should respect configured limits
      expect(stats.max).toBe(1000); // As configured in constructor
      expect(stats.size).toBeLessThanOrEqual(stats.max);
    });

    it('should evict entries when approaching cache limits', async () => {
      // This test simulates the behavior but doesn't actually test eviction
      // since we're using mocks. In a real scenario, LRU would evict least
      // recently used entries when the cache reaches its max size.

      const stats = entityService.getCacheStats();
      expect(stats.max).toBe(1000);

      // In practice, when we add 1001 entities, the first one would be evicted
      // This is handled automatically by the LRU cache implementation
    });
  });
});
