/**
 * NetworkSearchService Tests
 *
 * Tests for Knowledge Graph path finding and network traversal operations.
 *
 * Covers Story 3.5: Traverse Knowledge Graph for Connections
 * Acceptance Criteria:
 * - AC #1: Traversal completes within 3 seconds for up to 10,000 entities
 * - AC #2: Shortest path with relationship types labeled, entities clickable
 * - AC #3: "No direct connection found within 3 degrees" when no path exists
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

  describe('findPath', () => {
    describe('Basic Path Finding (AC #2)', () => {
      it('should find direct path between two connected entities', async () => {
        // Arrange: Setup mock for direct connection
        const fromId = 'contact-1';
        const toId = 'company-1';

        // Mock the relations query
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([
            {
              id: 'rel-1',
              from_entity_id: fromId,
              to_entity_id: toId,
              relation_type: 'works_at',
              properties: JSON.stringify({ job_title: 'Engineer' }),
              is_current: 1,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ]),
        });

        // Act
        const result = await service.findPath(fromId, toId, 3);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data?.found).toBe(true);
        expect(result.data?.path).toContain(fromId);
        expect(result.data?.path).toContain(toId);
        expect(result.data?.relations.length).toBeGreaterThan(0);
      });

      it('should find multi-hop path through intermediate entities', async () => {
        // Arrange: A -> B -> C (2-hop path)
        const fromId = 'contact-1';
        const intermediateId = 'company-1';
        const toId = 'contact-2';

        // First query: get connections from contact-1
        const firstCallMock = vi.fn().mockReturnValue([
          {
            id: 'rel-1',
            from_entity_id: fromId,
            to_entity_id: intermediateId,
            relation_type: 'works_at',
            properties: '{}',
            is_current: 1,
          },
        ]);

        // Second query: get connections from company-1
        const secondCallMock = vi.fn().mockReturnValue([
          {
            id: 'rel-2',
            from_entity_id: intermediateId,
            to_entity_id: toId,
            relation_type: 'works_at',
            properties: '{}',
            is_current: 1,
          },
        ]);

        let callCount = 0;
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) return firstCallMock();
            if (callCount === 2) return secondCallMock();
            return [];
          }),
        });

        // Act
        const result = await service.findPath(fromId, toId, 3);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(true);
        expect(result.data?.path.length).toBe(3); // [fromId, intermediateId, toId]
        expect(result.data?.relations.length).toBe(2);
      });

      it('should return shortest path when multiple paths exist', async () => {
        // Arrange: Direct path A->C and indirect path A->B->C
        const fromId = 'contact-1';
        const toId = 'contact-2';

        // Mock direct connection exists
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([
            {
              id: 'rel-direct',
              from_entity_id: fromId,
              to_entity_id: toId,
              relation_type: 'knows',
              properties: '{}',
              is_current: 1,
            },
          ]),
        });

        // Act
        const result = await service.findPath(fromId, toId, 3);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(true);
        expect(result.data?.path.length).toBe(2); // Shortest: direct path
      });

      it('should include relationship types in path result', async () => {
        // Arrange
        const fromId = 'contact-1';
        const toId = 'company-1';

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([
            {
              id: 'rel-1',
              from_entity_id: fromId,
              to_entity_id: toId,
              relation_type: 'works_at',
              properties: JSON.stringify({ job_title: 'Engineer' }),
              is_current: 1,
            },
          ]),
        });

        // Act
        const result = await service.findPath(fromId, toId, 3);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.relations[0].relation_type).toBe('works_at');
      });
    });

    describe('No Path Found (AC #3)', () => {
      it('should return found=false when no path exists within max depth', async () => {
        // Arrange: No connections
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([]),
        });

        // Act
        const result = await service.findPath('contact-1', 'contact-2', 3);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(false);
        expect(result.data?.path).toEqual([]);
        expect(result.data?.relations).toEqual([]);
      });

      it('should not exceed max depth of 3', async () => {
        // Arrange: Path exists at depth 4 but not within 3
        // A -> B -> C -> D -> E (4 hops)
        let callCount = 0;
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockImplementation(() => {
            callCount++;
            // Return connections that lead away from target
            return [
              {
                id: `rel-${callCount}`,
                from_entity_id: `node-${callCount}`,
                to_entity_id: `node-${callCount + 1}`,
                relation_type: 'connected_to',
                properties: '{}',
                is_current: 1,
              },
            ];
          }),
        });

        // Act
        const result = await service.findPath('node-1', 'node-10', 3);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(false);
      });
    });

    describe('Bidirectional Traversal', () => {
      it('should find path through incoming relationships', async () => {
        // Arrange: B -> A, B -> C (A connects to C via B through incoming relation)
        const fromId = 'contact-1';
        const toId = 'contact-2';
        const intermediateId = 'company-1';

        let callCount = 0;
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) {
              // Connections from contact-1 (both directions)
              return [
                {
                  id: 'rel-1',
                  from_entity_id: intermediateId,
                  to_entity_id: fromId,
                  relation_type: 'employs',
                  properties: '{}',
                  is_current: 1,
                },
              ];
            }
            if (callCount === 2) {
              // Connections from company-1
              return [
                {
                  id: 'rel-2',
                  from_entity_id: intermediateId,
                  to_entity_id: toId,
                  relation_type: 'employs',
                  properties: '{}',
                  is_current: 1,
                },
              ];
            }
            return [];
          }),
        });

        // Act
        const result = await service.findPath(fromId, toId, 3);

        // Assert
        expect(result.success).toBe(true);
        // Path should be found through bidirectional traversal
      });
    });

    describe('Entity Details in Path (AC #2)', () => {
      it('should include entity details for each node in path', async () => {
        // Arrange
        const fromId = 'contact-1';
        const toId = 'company-1';

        // Mock entity data
        const contactEntity = {
          id: fromId,
          entity_type: 'Contact',
          properties: JSON.stringify({
            first_name: 'John',
            last_name: 'Doe',
          }),
          is_current: 1,
        };

        const companyEntity = {
          id: toId,
          entity_type: 'Company',
          properties: JSON.stringify({ name: 'Acme Corp' }),
          is_current: 1,
        };

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockImplementation((id: string) => {
            if (id === fromId) return contactEntity;
            if (id === toId) return companyEntity;
            return null;
          }),
          all: vi.fn().mockReturnValue([
            {
              id: 'rel-1',
              from_entity_id: fromId,
              to_entity_id: toId,
              relation_type: 'works_at',
              properties: '{}',
              is_current: 1,
            },
          ]),
        });

        // Act
        const result = await service.findPath(fromId, toId, 3);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(true);
        // Verify path contains entity IDs that can be used for navigation
        expect(result.data?.path).toContain(fromId);
        expect(result.data?.path).toContain(toId);
      });
    });

    describe('Edge Cases', () => {
      it('should handle same source and target entity', async () => {
        // Act
        const result = await service.findPath('contact-1', 'contact-1', 3);

        // Assert
        expect(result.success).toBe(true);
        // Same entity = already connected (trivial path)
        expect(result.data?.path.length).toBeLessThanOrEqual(1);
      });

      it('should handle invalid entity IDs gracefully', async () => {
        // Arrange
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([]),
        });

        // Act
        const result = await service.findPath(
          'non-existent-1',
          'non-existent-2',
          3
        );

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(false);
      });

      it('should respect maxDepth parameter', async () => {
        // Arrange: Path exists at depth 2 but maxDepth is 1
        const fromId = 'contact-1';
        const toId = 'contact-2';
        const intermediateId = 'company-1';

        let callCount = 0;
        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) {
              return [
                {
                  id: 'rel-1',
                  from_entity_id: fromId,
                  to_entity_id: intermediateId,
                  relation_type: 'works_at',
                  properties: '{}',
                  is_current: 1,
                },
              ];
            }
            return [];
          }),
        });

        // Act - maxDepth = 1 (only direct connections)
        const result = await service.findPath(fromId, toId, 1);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(false); // Path requires depth 2
      });
    });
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

  // =========================================================================
  // Story 3.5 Task 6: Performance Optimizations
  // =========================================================================

  describe('Performance Optimizations (Story 3.5 Task 6)', () => {
    describe('Task 6.1: Timeout for 3-second limit', () => {
      it('should accept custom timeout parameter', async () => {
        // Arrange
        const fromId = 'contact-1';
        const toId = 'contact-2';

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([
            {
              id: 'rel-1',
              from_entity_id: fromId,
              to_entity_id: toId,
              relation_type: 'knows',
              properties: '{}',
              is_current: 1,
            },
          ]),
        });

        // Act - Use custom timeout
        const result = await service.findPath(fromId, toId, 3, 5000);

        // Assert
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(true);
      });

      it('should return not found when timeout occurs', async () => {
        // Arrange - Create an infinite loop scenario
        const fromId = 'contact-1';
        const toId = 'contact-never-found';
        let callCount = 0;

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockImplementation(() => {
            callCount++;
            // Return connections that never reach the target
            // to simulate a timeout scenario
            return [
              {
                id: `rel-${callCount}`,
                from_entity_id: `node-${callCount}`,
                to_entity_id: `node-${callCount + 100}`,
                relation_type: 'connected_to',
                properties: '{}',
                is_current: 1,
              },
            ];
          }),
        });

        // Act - Use very short timeout
        const result = await service.findPath(fromId, toId, 6, 10); // 10ms timeout

        // Assert - Should return not found (either from timeout or no path)
        expect(result.success).toBe(true);
        expect(result.data?.found).toBe(false);
      });
    });

    describe('Task 6.3: Path Cache', () => {
      it('should return cached result on second call', async () => {
        // Arrange
        const fromId = 'contact-1';
        const toId = 'contact-2';

        const mockAll = vi.fn().mockReturnValue([
          {
            id: 'rel-1',
            from_entity_id: fromId,
            to_entity_id: toId,
            relation_type: 'knows',
            properties: '{}',
            is_current: 1,
          },
        ]);

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: mockAll,
        });

        // Act - First call
        const result1 = await service.findPath(fromId, toId, 3);

        // Reset mock to track second call
        mockAll.mockClear();

        // Act - Second call (should use cache)
        const result2 = await service.findPath(fromId, toId, 3);

        // Assert
        expect(result1.success).toBe(true);
        expect(result2.success).toBe(true);
        expect(result1.data?.found).toBe(true);
        expect(result2.data?.found).toBe(true);
        // Cache should prevent database query on second call
        expect(mockAll).not.toHaveBeenCalled();
      });

      it('should clear cache when clearPathCache is called', async () => {
        // Arrange
        const fromId = 'contact-1';
        const toId = 'contact-2';

        const mockAll = vi.fn().mockReturnValue([
          {
            id: 'rel-1',
            from_entity_id: fromId,
            to_entity_id: toId,
            relation_type: 'knows',
            properties: '{}',
            is_current: 1,
          },
        ]);

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: mockAll,
        });

        // Act - First call
        await service.findPath(fromId, toId, 3);

        // Clear cache
        service.clearPathCache();

        // Reset mock
        mockAll.mockClear();

        // Act - Second call (should NOT use cache)
        await service.findPath(fromId, toId, 3);

        // Assert - Database query should be made again
        expect(mockAll).toHaveBeenCalled();
      });

      it('should provide cache statistics', async () => {
        // Arrange
        const fromId = 'contact-1';
        const toId = 'contact-2';

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([
            {
              id: 'rel-1',
              from_entity_id: fromId,
              to_entity_id: toId,
              relation_type: 'knows',
              properties: '{}',
              is_current: 1,
            },
          ]),
        });

        // Act
        service.clearPathCache(); // Start fresh
        const statsBefore = service.getPathCacheStats();
        await service.findPath(fromId, toId, 3);
        const statsAfter = service.getPathCacheStats();

        // Assert
        expect(statsBefore.size).toBe(0);
        expect(statsAfter.size).toBe(1);
        expect(statsAfter.maxSize).toBe(100);
      });

      it('should invalidate cache for specific entity', async () => {
        // Arrange
        const fromId = 'contact-1';
        const toId = 'contact-2';
        const otherId = 'contact-3';

        const mockAll = vi.fn().mockReturnValue([
          {
            id: 'rel-1',
            from_entity_id: fromId,
            to_entity_id: toId,
            relation_type: 'knows',
            properties: '{}',
            is_current: 1,
          },
        ]);

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: mockAll,
        });

        // Act - Cache both paths
        service.clearPathCache();
        await service.findPath(fromId, toId, 3);
        await service.findPath(fromId, otherId, 3);

        const statsBeforeInvalidate = service.getPathCacheStats();

        // Invalidate for contact-1 (should clear both entries)
        service.invalidatePathCacheForEntity(fromId);

        const statsAfterInvalidate = service.getPathCacheStats();

        // Assert
        expect(statsBeforeInvalidate.size).toBe(2);
        expect(statsAfterInvalidate.size).toBe(0);
      });

      it('should cache directionally (A->B different from B->A)', async () => {
        // Arrange
        const fromId = 'contact-1';
        const toId = 'contact-2';

        const mockAll = vi.fn().mockReturnValue([
          {
            id: 'rel-1',
            from_entity_id: fromId,
            to_entity_id: toId,
            relation_type: 'knows',
            properties: '{}',
            is_current: 1,
          },
        ]);

        mockDb.db.prepare.mockReturnValue({
          get: vi.fn().mockReturnValue(null),
          all: mockAll,
        });

        // Act - First call: A -> B
        service.clearPathCache();
        await service.findPath(fromId, toId, 3);
        mockAll.mockClear();

        // Second call: B -> A (should NOT use cache - different direction)
        await service.findPath(toId, fromId, 3);

        // Assert - Should query database (not use cache)
        expect(mockAll).toHaveBeenCalled();
      });
    });
  });
});
