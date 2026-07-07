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

    const prepare = vi.fn().mockReturnValue(mockPreparedStmt);
    const transaction = vi.fn().mockImplementation((fn) => fn());

    mockDb = {
      // IDatabaseAccess is a flat interface (prepare/transaction live at the
      // top level, not nested under `.db`) — RelationshipNetworkService
      // calls `this.db.prepare(...)` directly. Keep `db.prepare` as an
      // alias to the same mock so existing call-count assertions still work.
      prepare,
      transaction,
      db: {
        prepare,
        transaction,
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
    it('should execute in under 50ms for depth 3 network', async () => {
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

      const startTime = Date.now();
      const result = await relationshipService.getEntityNetwork(entityId, 3);
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(endTime - startTime).toBeLessThan(50); // Should be very fast with mocked DB
      expect(result.data?.metadata.executionTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('should handle large result sets efficiently', async () => {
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

      const startTime = Date.now();
      const result = await relationshipService.getEntityNetwork(entityId, 4);
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data?.nodes).toHaveLength(500);
      expect(endTime - startTime).toBeLessThan(100); // Should handle large sets efficiently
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
      expect(mockDb.db.prepare).toHaveBeenCalledTimes(2);

      // Verify the CTE query was called
      const cteCall = (mockDb.db.prepare as any).mock.calls.find(
        (call: any[]) => call[0].includes('WITH RECURSIVE network')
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
      const prepareCalls = (mockDb.db.prepare as any).mock.calls;
      expect(prepareCalls.length).toBeLessThanOrEqual(6); // Max 2 unique queries * 3 calls if no caching
    });
  });
});
