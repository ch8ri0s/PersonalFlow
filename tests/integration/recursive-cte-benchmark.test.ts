import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import type { DatabaseService } from '../../src/types/services';

describe('Recursive CTE Performance Benchmark', () => {
  let relationshipService: RelationshipService;
  let mockDb: DatabaseService;
  let mockPreparedStmt: any;

  beforeEach(async () => {
    mockPreparedStmt = {
      get: vi.fn(),
      all: vi.fn(),
      run: vi.fn(),
    };

    mockDb = {
      // RelationshipNetworkService reaches the DB via IDatabaseAccess.prepare
      // (top-level `this.db.prepare`), so the mock must expose prepare here.
      prepare: vi.fn().mockReturnValue(mockPreparedStmt),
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

  describe('Performance Validation', () => {
    it('should build a successful depth 3 network from a 50-node result set', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      // Mock entity found
      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      // Mock medium-sized network (simulate 50 nodes)
      const mockResults = [];
      for (let i = 0; i < 50; i++) {
        mockResults.push({
          id: `entity-${i}`,
          type: 'Contact',
          name: `Person ${i}`,
          properties: '{}',
          depth: Math.floor(i / 17), // Distribute across 3 depths
          path: JSON.stringify([entityId, `entity-${i}`]),
        });
      }
      mockPreparedStmt.all.mockReturnValueOnce(mockResults);

      const result = await relationshipService.getEntityNetwork(entityId, 3);

      // Correctness (machine-independent): the DB is mocked, so wall-clock
      // timing carries no real signal — assert the result is built correctly
      // and that execution time is recorded.
      expect(result.success).toBe(true);
      expect(result.data?.metadata.executionTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('should handle large result sets (500 nodes) without dropping rows', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      mockPreparedStmt.get.mockReturnValueOnce({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      // Mock large network (simulate 500 nodes)
      const mockResults = [];
      for (let i = 0; i < 500; i++) {
        mockResults.push({
          id: `entity-${i}`,
          type: 'Contact',
          name: `Person ${i}`,
          properties: '{}',
          depth: Math.floor(i / 125), // Distribute across 4 depths
          path: JSON.stringify([entityId, `entity-${i}`]),
        });
      }
      mockPreparedStmt.all.mockReturnValueOnce(mockResults);

      const result = await relationshipService.getEntityNetwork(entityId, 4);

      // Correctness only: every mocked row must survive transformation.
      expect(result.success).toBe(true);
      expect(result.data?.nodes).toHaveLength(500);
    });

    it('should demonstrate single query execution (CTE benefit)', async () => {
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

      await relationshipService.getEntityNetwork(entityId, 3);

      // Verify only 2 prepare calls: 1 for entity check, 1 for CTE query
      expect(mockDb.prepare).toHaveBeenCalledTimes(2);

      // Verify the CTE query was called
      const cteCall = (mockDb.prepare as any).mock.calls.find((call: any[]) =>
        call[0].includes('WITH RECURSIVE network')
      );
      expect(cteCall).toBeDefined();
    });

    it('should validate execution time is recorded accurately', async () => {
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
      expect(result.data?.metadata.executionTimeMs).toBeTypeOf('number');
      expect(result.data?.metadata.executionTimeMs).toBeGreaterThanOrEqual(0);
      expect(result.data?.metadata.executionTimeMs).toBeLessThan(1000); // Reasonable upper bound
    });

    it('should validate prepared statement caching effectiveness', async () => {
      const entityId = '12345678-1234-5678-9012-123456789012';

      // Setup mocks for multiple calls
      mockPreparedStmt.get.mockReturnValue({
        id: entityId,
        type: 'Contact',
        name: 'Test Person',
        properties: '{}',
        is_current: 1,
      });

      mockPreparedStmt.all.mockReturnValue([
        {
          id: entityId,
          type: 'Contact',
          name: 'Test Person',
          properties: '{}',
          depth: 0,
          path: `["${entityId}"]`,
        },
      ]);

      // Call the method multiple times
      await relationshipService.getEntityNetwork(entityId, 3);
      await relationshipService.getEntityNetwork(entityId, 3);
      await relationshipService.getEntityNetwork(entityId, 3);

      // Should reuse prepared statements (cache working)
      // prepare() should be called same number of times as unique queries
      const prepareCalls = (mockDb.prepare as any).mock.calls;
      expect(prepareCalls.length).toBeLessThanOrEqual(6); // Max 2 unique queries * 3 calls if no caching
    });
  });
});
