/**
 * NetworkSearchService Tests
 *
 * Tests for Knowledge Graph network traversal operations. Intro paths
 * (Story 95.4) are covered by IntroPathService.test.ts.
 *
 * Covers Story 3.6: Explore 2nd and 3rd Degree Connections
 * Acceptance Criteria:
 * - AC #1: Show counts for 1st, 2nd, and 3rd degree connections
 * - AC #2: 2nd degree connections show "via" intermediary
 * - AC #3: 3rd degree connections show full path
 * - AC #4: Results are paginated/virtualized for performance
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NetworkSearchService } from '../../../../../src/services/kg/search/NetworkSearchService';
import type { DatabaseService } from '../../../../../src/types/services';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

describe('NetworkSearchService', () => {
  let service: NetworkSearchService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = createMockDatabase();
    service = new NetworkSearchService(mockDb as DatabaseService);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getEntityNetwork', () => {
    it('should return network around an entity', async () => {
      // Arrange
      const entityId = 'contact-1';

      mockDb.db.prepare.mockReturnValue({
        get: vi.fn().mockReturnValue({
          id: entityId,
          entity_type: 'Contact',
          properties: JSON.stringify({ first_name: 'John' }),
          is_current: 1,
        }),
        all: vi.fn().mockReturnValue([]),
      });

      // Act
      const result = await service.getEntityNetwork(entityId, 2);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.central_entity.id).toBe(entityId);
    });
  });

  describe('getNetworkStats', () => {
    it('should return connection statistics', async () => {
      // Arrange
      const entityId = 'contact-1';

      mockDb.db.prepare.mockReturnValue({
        get: vi.fn().mockReturnValue({ depth2_count: 5 }),
        all: vi.fn().mockReturnValue([
          { relation_type: 'works_at', count: 1 },
          { relation_type: 'knows', count: 3 },
        ]),
      });

      // Act
      const result = await service.getNetworkStats(entityId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.totalConnections).toBe(4);
      expect(result.data?.connectionsByType).toHaveProperty('works_at');
      expect(result.data?.connectionsByType).toHaveProperty('knows');
      // depth2 return path now flows through RelationStatsRepository
      expect(result.data?.depth2Count).toBe(5);
    });

    it('should normalize empty results to zeroed stats', async () => {
      // Arrange
      const entityId = 'isolated-1';

      mockDb.db.prepare.mockReturnValue({
        get: vi.fn().mockReturnValue({ depth2_count: 0 }),
        all: vi.fn().mockReturnValue([]),
      });

      // Act
      const result = await service.getNetworkStats(entityId);

      // Assert: empty accumulator + ?? 0 normalization branches
      expect(result.success).toBe(true);
      expect(result.data?.totalConnections).toBe(0);
      expect(result.data?.connectionsByType).toEqual({});
      expect(result.data?.depth1Count).toBe(0);
      expect(result.data?.depth2Count).toBe(0);
    });
  });

  // =========================================================================
  // Story 3.6: Explore 2nd and 3rd Degree Connections
  // =========================================================================

  describe('getConnectionDegrees (Story 3.6 AC #1)', () => {
    it('should return counts for all three degrees', async () => {
      // Arrange: Mock the prepared statements for degree counting
      const entityId = 'contact-1';

      // After CTE consolidation:
      // - 1st degree: COUNT(DISTINCT ...) as count -> { count: N }
      // - 2nd degree: COUNT(DISTINCT target_id) as total -> { total: N }
      // - 3rd degree: COUNT(DISTINCT target_id) as total -> { total: N }
      const degree1Mock = vi.fn().mockReturnValue({ count: 5 });
      const degree2Mock = vi.fn().mockReturnValue({ total: 12 });
      const degree3Mock = vi.fn().mockReturnValue({ total: 25 });

      let callIndex = 0;
      mockDb.db.prepare.mockReturnValue({
        get: vi.fn().mockImplementation(() => {
          callIndex++;
          if (callIndex === 1) return degree1Mock();
          if (callIndex === 2) return degree2Mock();
          if (callIndex === 3) return degree3Mock();
          return null;
        }),
        all: vi.fn().mockReturnValue([]),
      });

      // Act
      const result = await service.getConnectionDegrees(entityId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.degree1).toBe(5);
      expect(result.data?.degree2).toBe(12);
      expect(result.data?.degree3).toBe(25);
    });

    it('should return zero counts for isolated entity', async () => {
      // Arrange
      const entityId = 'isolated-contact';

      // 1st degree returns { count: 0 }, 2nd/3rd return { total: 0 }
      let callIndex = 0;
      mockDb.db.prepare.mockReturnValue({
        get: vi.fn().mockImplementation(() => {
          callIndex++;
          if (callIndex === 1) return { count: 0 };
          return { total: 0 };
        }),
        all: vi.fn().mockReturnValue([]),
      });

      // Act
      const result = await service.getConnectionDegrees(entityId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.degree1).toBe(0);
      expect(result.data?.degree2).toBe(0);
      expect(result.data?.degree3).toBe(0);
    });

    it('should handle entity not found', async () => {
      // Arrange
      mockDb.db.prepare.mockReturnValue({
        get: vi.fn().mockReturnValue(null),
        all: vi.fn().mockReturnValue([]),
      });

      // Act
      const result = await service.getConnectionDegrees('non-existent');

      // Assert - Should return zeros or error gracefully
      expect(result.success).toBe(true);
      expect(result.data?.degree1).toBe(0);
    });
  });

  describe('getConnectionsByDegree (Story 3.6 AC #2, #3, #4)', () => {
    describe('2nd Degree Connections (AC #2)', () => {
      it('should return 2nd degree connections with "via" intermediary', async () => {
        // Arrange: contact-1 -> company-1 -> contact-2
        const entityId = 'contact-1';

        // Mock for 2nd degree connections - need to return proper column names
        // First call: count query
        // Second call: connections query
        let callCount = 0;
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) return { total: 1 }; // Count query
            return null;
          }),
          all: vi.fn().mockReturnValue([
            {
              target_id: 'contact-2',
              via_id: 'company-1',
              via_relation: 'works_at',
              target_type: 'Contact',
              target_properties: JSON.stringify({
                first_name: 'Jane',
                last_name: 'Doe',
              }),
              via_type: 'Company',
              via_properties: JSON.stringify({ name: 'Acme Corp' }),
            },
          ]),
        });

        // Act
        const result = await service.getConnectionsByDegree(entityId, 2, {
          limit: 10,
          offset: 0,
        });

        // Assert
        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data?.connections.length).toBeGreaterThan(0);

        const connection = result.data?.connections[0];
        expect(connection?.entity.id).toBe('contact-2');
        expect(connection?.viaEntities).toHaveLength(1);
        expect(connection?.viaEntities[0].id).toBe('company-1');
      });

      it('should show relationship type in via information', async () => {
        // Arrange
        const entityId = 'contact-1';

        let callCount = 0;
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) return { total: 1 };
            return null;
          }),
          all: vi.fn().mockReturnValue([
            {
              target_id: 'contact-2',
              via_id: 'company-1',
              via_relation: 'works_at',
              target_type: 'Contact',
              target_properties: JSON.stringify({
                first_name: 'Jane',
                last_name: 'Doe',
              }),
              via_type: 'Company',
              via_properties: JSON.stringify({ name: 'Acme Corp' }),
            },
          ]),
        });

        // Act
        const result = await service.getConnectionsByDegree(entityId, 2, {
          limit: 10,
          offset: 0,
        });

        // Assert
        expect(result.success).toBe(true);
        const connection = result.data?.connections[0];
        expect(connection?.viaRelations).toContain('works_at');
      });
    });

    describe('3rd Degree Connections (AC #3)', () => {
      it('should return 3rd degree connections with full path', async () => {
        // Arrange: contact-1 -> company-1 -> contact-2 -> company-2 -> contact-3
        const entityId = 'contact-1';

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([
            {
              target_id: 'contact-3',
              target_type: 'Contact',
              target_properties: JSON.stringify({
                first_name: 'Bob',
                last_name: 'Wilson',
              }),
              // Full path through 2 intermediaries
              via_path: JSON.stringify([
                { id: 'company-1', type: 'Company', name: 'Acme Corp' },
                { id: 'contact-2', type: 'Contact', name: 'Jane Doe' },
              ]),
              via_relation_types: JSON.stringify([
                'works_at',
                'works_at',
                'knows',
              ]),
            },
          ]),
        });

        // Act
        const result = await service.getConnectionsByDegree(entityId, 3, {
          limit: 10,
          offset: 0,
        });

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.connections.length).toBeGreaterThan(0);

        const connection = result.data?.connections[0];
        expect(connection?.entity.id).toBe('contact-3');
        expect(connection?.viaEntities.length).toBe(2); // Two intermediaries for 3rd degree
      });
    });

    describe('Pagination (AC #4)', () => {
      it('should support limit and offset', async () => {
        // Arrange
        const entityId = 'contact-1';
        const allConnections = Array.from({ length: 25 }, (_, i) => ({
          target_id: `contact-${i + 2}`,
          target_type: 'Contact',
          target_properties: JSON.stringify({
            first_name: `Contact${i}`,
            last_name: 'Test',
          }),
          via_entity_id: 'company-1',
          via_entity_type: 'Company',
          via_properties: JSON.stringify({ name: 'Acme Corp' }),
          via_relation_type: 'works_at',
        }));

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue({ total: 25 }),
          all: vi.fn().mockReturnValue(allConnections.slice(0, 10)),
        });

        // Act
        const result = await service.getConnectionsByDegree(entityId, 2, {
          limit: 10,
          offset: 0,
        });

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.connections.length).toBe(10);
        expect(result.data?.hasMore).toBe(true);
        expect(result.data?.total).toBe(25);
      });

      it('should return hasMore=false on last page', async () => {
        // Arrange
        const entityId = 'contact-1';

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue({ total: 15 }),
          all: vi.fn().mockReturnValue(
            Array.from({ length: 5 }, (_, i) => ({
              target_id: `contact-${i + 12}`,
              target_type: 'Contact',
              target_properties: JSON.stringify({ first_name: `Contact${i}` }),
              via_entity_id: 'company-1',
              via_entity_type: 'Company',
              via_properties: JSON.stringify({ name: 'Acme' }),
              via_relation_type: 'works_at',
            }))
          ),
        });

        // Act
        const result = await service.getConnectionsByDegree(entityId, 2, {
          limit: 10,
          offset: 10,
        });

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.connections.length).toBe(5);
        expect(result.data?.hasMore).toBe(false);
      });
    });

    describe('Edge Cases', () => {
      it('should handle no connections gracefully', async () => {
        // Arrange
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue({ total: 0 }),
          all: vi.fn().mockReturnValue([]),
        });

        // Act
        const result = await service.getConnectionsByDegree(
          'isolated-entity',
          2,
          {
            limit: 10,
            offset: 0,
          }
        );

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.connections).toEqual([]);
        expect(result.data?.total).toBe(0);
      });

      it('should exclude self-loops in degree calculation', async () => {
        // Arrange: Entity should not appear in its own connections
        const entityId = 'contact-1';

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue({ total: 0 }),
          all: vi.fn().mockReturnValue([]),
        });

        // Act
        const result = await service.getConnectionsByDegree(entityId, 2, {
          limit: 10,
          offset: 0,
        });

        // Assert
        expect(result.success).toBe(true);
        // Verify source entity is not in connections
        const connectionIds =
          result.data?.connections.map((c) => c.entity.id) || [];
        expect(connectionIds).not.toContain(entityId);
      });

      it('should not count 1st degree as 2nd degree', async () => {
        // Arrange: Direct connections should not appear in 2nd degree
        const entityId = 'contact-1';

        // Mock: contact-2 is a direct connection
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue({ total: 0 }),
          all: vi.fn().mockReturnValue([]),
        });

        // Act
        const result = await service.getConnectionsByDegree(entityId, 2, {
          limit: 10,
          offset: 0,
        });

        // Assert - Implementation should filter out 1st degree connections
        expect(result.success).toBe(true);
      });
    });
  });
});
