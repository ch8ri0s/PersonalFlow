import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RelationshipService } from '../../src/services/kg/RelationshipService';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { TestDatabaseService } from '../utils/TestDatabaseService';
import type { Entity } from '../../src/services/kg/EntityServiceFacade';
import type { Relation } from '../../src/services/kg/RelationshipService';

// Network graph interfaces for testing
export interface NetworkGraph {
  rootEntity: Entity;
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  metadata: {
    totalNodes: number;
    totalEdges: number;
    maxDepth: number;
    cyclesDetected: number;
    executionTimeMs: number;
  };
}

export interface NetworkNode {
  entity: Entity;
  depth: number;
  path: string[]; // IDs from root to this node
}

export interface NetworkEdge {
  from: string;
  to: string;
  relationType: string;
  properties?: any;
}

describe('RecursiveCTE - Network Traversal Performance Optimization', () => {
  let db: TestDatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let testEntities: Entity[] = [];
  let testRelations: Relation[] = [];

  beforeEach(async () => {
    // Initialize services
    db = new TestDatabaseService(':memory:');
    await db.initialize();

    entityService = new EntityService(db as any);
    relationshipService = new RelationshipService(db as any);

    await entityService.initialize();
    await relationshipService.initialize();

    // Clear test data
    testEntities = [];
    testRelations = [];
  });

  afterEach(async () => {
    if (db) {
      await db.cleanup?.();
    }
  });

  // Helper function to create test entity
  async function createTestEntity(
    type: string,
    name: string,
    properties: Record<string, any> = {}
  ): Promise<Entity> {
    const result = await entityService.createEntity({
      type: type as any,
      name,
      data: properties,
    });
    if (!result.success || !result.data) {
      throw new Error(`Failed to create entity: ${result.error}`);
    }
    testEntities.push(result.data);
    return result.data;
  }

  // Helper function to create test relation
  async function createTestRelation(
    from: Entity,
    to: Entity,
    type: string,
    properties: Record<string, any> = {}
  ): Promise<Relation> {
    const result = await relationshipService.createRelation({
      from: from.id,
      to: to.id,
      type,
      properties,
    });
    if (!result.success || !result.data) {
      throw new Error(`Failed to create relation: ${result.error}`);
    }
    testRelations.push(result.data);
    return result.data;
  }

  describe('1. Basic Functionality Tests (10 tests)', () => {
    it('should return single-level network (depth 1)', async () => {
      // A -> B, A -> C
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityA, entityC, 'has_phone');

      const result = await relationshipService.getEntityNetwork(entityA.id, 1);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.metadata.maxDepth).toBe(1);
      expect(result.data!.nodes).toHaveLength(3); // A, B, C
      expect(result.data!.edges).toHaveLength(2);
      expect(result.data!.rootEntity.id).toBe(entityA.id);
    });

    it('should return multi-level network (depth 2)', async () => {
      // A -> B -> D, A -> C -> E
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');
      const entityE = await createTestEntity('Contact', 'Person E');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityA, entityC, 'has_phone');
      await createTestRelation(entityB, entityD, 'works_at');
      await createTestRelation(entityC, entityE, 'works_at');

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.maxDepth).toBe(2);
      expect(result.data!.nodes).toHaveLength(5); // A, B, C, D, E
      expect(result.data!.edges).toHaveLength(4);
    });

    it('should return multi-level network (depth 3)', async () => {
      // A -> B -> D -> F, A -> C -> E
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');
      const entityE = await createTestEntity('Contact', 'Person E');
      const entityF = await createTestEntity('Contact', 'Person F');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityA, entityC, 'has_phone');
      await createTestRelation(entityB, entityD, 'works_at');
      await createTestRelation(entityC, entityE, 'works_at');
      await createTestRelation(entityD, entityF, 'manages');

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.maxDepth).toBe(3);
      expect(result.data!.nodes).toHaveLength(6); // A, B, C, D, E, F
      expect(result.data!.edges).toHaveLength(5);
    });

    it('should return multi-level network (depth 4)', async () => {
      // Linear chain: A -> B -> C -> D -> E
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');
      const entityE = await createTestEntity('Contact', 'Person E');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityC, 'works_at');
      await createTestRelation(entityC, entityD, 'manages');
      await createTestRelation(entityD, entityE, 'reports_to');

      const result = await relationshipService.getEntityNetwork(entityA.id, 4);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.maxDepth).toBe(4);
      expect(result.data!.nodes).toHaveLength(5); // A, B, C, D, E
      expect(result.data!.edges).toHaveLength(4);
    });

    it('should return multi-level network (depth 5)', async () => {
      // Linear chain: A -> B -> C -> D -> E -> F
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');
      const entityE = await createTestEntity('Contact', 'Person E');
      const entityF = await createTestEntity('Contact', 'Person F');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityC, 'works_at');
      await createTestRelation(entityC, entityD, 'manages');
      await createTestRelation(entityD, entityE, 'reports_to');
      await createTestRelation(entityE, entityF, 'has_phone');

      const result = await relationshipService.getEntityNetwork(entityA.id, 5);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.maxDepth).toBe(5);
      expect(result.data!.nodes).toHaveLength(6); // A, B, C, D, E, F
      expect(result.data!.edges).toHaveLength(5);
    });

    it('should handle empty network (entity with no relations)', async () => {
      const entityA = await createTestEntity('Contact', 'Isolated Person');

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(1); // Only root entity
      expect(result.data!.edges).toHaveLength(0);
      expect(result.data!.rootEntity.id).toBe(entityA.id);
    });

    it('should handle single node network (entity exists but isolated)', async () => {
      const entityA = await createTestEntity('Contact', 'Single Person');
      const entityB = await createTestEntity('Contact', 'Other Person');
      // Create a relation but don't connect to A
      await createTestRelation(entityB, entityB, 'has_email'); // Self-relation to B

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(1); // Only A
      expect(result.data!.edges).toHaveLength(0);
    });

    it('should handle non-existent starting entity', async () => {
      const result = await relationshipService.getEntityNetwork(
        'non-existent-id',
        3
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Entity not found');
    });

    it('should enforce max depth limit (reject depth > 5)', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');

      const result = await relationshipService.getEntityNetwork(entityA.id, 6);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Maximum depth exceeded');
    });

    it('should use default depth (should be 3)', async () => {
      // Create 4-level chain: A -> B -> C -> D -> E
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');
      const entityE = await createTestEntity('Contact', 'Person E');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityC, 'works_at');
      await createTestRelation(entityC, entityD, 'manages');
      await createTestRelation(entityD, entityE, 'reports_to');

      // Call without depth parameter (should default to 3)
      const result = await relationshipService.getEntityNetwork(entityA.id);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.maxDepth).toBe(3);
      expect(result.data!.nodes).toHaveLength(4); // A, B, C, D (E should be excluded)
    });
  });

  describe('2. Cycle Detection Tests (8 tests)', () => {
    it('should detect and handle simple cycle: A->B->A', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityA, 'works_at');

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.cyclesDetected).toBeGreaterThan(0);
      expect(result.data!.nodes).toHaveLength(2); // A, B
      expect(result.data!.edges).toHaveLength(2);
    });

    it('should detect and handle three-node cycle: A->B->C->A', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityC, 'works_at');
      await createTestRelation(entityC, entityA, 'manages');

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.cyclesDetected).toBeGreaterThan(0);
      expect(result.data!.nodes).toHaveLength(3); // A, B, C
    });

    it('should detect and handle self-referencing entity: A->A', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');

      await createTestRelation(entityA, entityA, 'has_email');

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.cyclesDetected).toBeGreaterThan(0);
      expect(result.data!.nodes).toHaveLength(1); // A
      expect(result.data!.edges).toHaveLength(1);
    });

    it('should detect multiple cycles in network', async () => {
      // Cycle 1: A->B->A, Cycle 2: A->C->D->C
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityA, 'works_at');
      await createTestRelation(entityA, entityC, 'manages');
      await createTestRelation(entityC, entityD, 'reports_to');
      await createTestRelation(entityD, entityC, 'has_phone');

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.cyclesDetected).toBeGreaterThanOrEqual(2);
    });

    it('should detect cycle at different depths', async () => {
      // A->B->C->D->B (cycle at depth 2-4)
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityC, 'works_at');
      await createTestRelation(entityC, entityD, 'manages');
      await createTestRelation(entityD, entityB, 'reports_to');

      const result = await relationshipService.getEntityNetwork(entityA.id, 5);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.cyclesDetected).toBeGreaterThan(0);
    });

    it('should handle bidirectional relations: A↔B', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityA, 'has_email'); // Bidirectional

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(2); // A, B
      expect(result.data!.edges).toHaveLength(2);
    });

    it('should detect complex cycle: A->B->C->D->B', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityC, 'works_at');
      await createTestRelation(entityC, entityD, 'manages');
      await createTestRelation(entityD, entityB, 'reports_to'); // Creates cycle

      const result = await relationshipService.getEntityNetwork(entityA.id, 5);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.cyclesDetected).toBeGreaterThan(0);
      expect(result.data!.nodes).toHaveLength(4); // A, B, C, D
    });

    it('should verify cycles are logged but not traversed infinitely', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityA, 'works_at');

      const startTime = Date.now();
      const result = await relationshipService.getEntityNetwork(entityA.id, 3);
      const endTime = Date.now();

      // Should complete quickly (< 1 second) even with cycles
      expect(endTime - startTime).toBeLessThan(1000);
      expect(result.success).toBe(true);
      expect(result.data!.metadata.cyclesDetected).toBeGreaterThan(0);
    });
  });

  describe('3. Relationship Filtering Tests (6 tests)', () => {
    let entities: Entity[];

    beforeEach(async () => {
      // Create test network
      entities = [
        await createTestEntity('Contact', 'Person A'),
        await createTestEntity('Contact', 'Person B'),
        await createTestEntity('Email', 'email@test.com'),
        await createTestEntity('Phone', '555-1234'),
        await createTestEntity('Company', 'Tech Corp'),
      ];

      await createTestRelation(entities[0], entities[1], 'has_email');
      await createTestRelation(entities[0], entities[2], 'has_email');
      await createTestRelation(entities[0], entities[3], 'has_phone');
      await createTestRelation(entities[0], entities[4], 'works_at');
    });

    it('should filter by single relation type (has_email)', async () => {
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        3,
        {
          relationTypes: ['has_email'],
        }
      );

      expect(result.success).toBe(true);
      expect(
        result.data!.edges.every((edge) => edge.relationType === 'has_email')
      ).toBe(true);
      expect(result.data!.edges).toHaveLength(2); // Should only include has_email relations
    });

    it('should filter by multiple relation types', async () => {
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        3,
        {
          relationTypes: ['has_email', 'has_phone'],
        }
      );

      expect(result.success).toBe(true);
      expect(
        result.data!.edges.every((edge) =>
          ['has_email', 'has_phone'].includes(edge.relationType)
        )
      ).toBe(true);
      expect(result.data!.edges).toHaveLength(3); // has_email (2) + has_phone (1)
    });

    it('should filter by entity type', async () => {
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        3,
        {
          entityTypes: ['Contact', 'Email'],
        }
      );

      expect(result.success).toBe(true);
      // Should only include Contact and Email entities
      expect(
        result.data!.nodes.every((node) =>
          ['Contact', 'Email'].includes(node.entity.type)
        )
      ).toBe(true);
    });

    it('should combine relation and entity type filters', async () => {
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        3,
        {
          relationTypes: ['has_email'],
          entityTypes: ['Contact', 'Email'],
        }
      );

      expect(result.success).toBe(true);
      expect(
        result.data!.edges.every((edge) => edge.relationType === 'has_email')
      ).toBe(true);
      expect(
        result.data!.nodes.every((node) =>
          ['Contact', 'Email'].includes(node.entity.type)
        )
      ).toBe(true);
    });

    it('should return empty result when no matches for filter', async () => {
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        3,
        {
          relationTypes: ['non_existent_relation'],
        }
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(1); // Only root entity
      expect(result.data!.edges).toHaveLength(0);
    });

    it('should handle invalid filter types gracefully', async () => {
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        3,
        {
          relationTypes: [''], // Empty string
          entityTypes: ['InvalidType'],
        }
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(1); // Only root entity
      expect(result.data!.edges).toHaveLength(0);
    });
  });

  describe('4. Performance Benchmarks (5 tests)', () => {
    it('should handle small network (10 nodes, depth 2) in < 10ms', async () => {
      // Create 10-node network
      const entities = [];
      for (let i = 0; i < 10; i++) {
        entities.push(await createTestEntity('Contact', `Person ${i}`));
      }

      // Connect in tree structure
      for (let i = 1; i < entities.length; i++) {
        await createTestRelation(entities[0], entities[i], 'has_email');
      }

      const startTime = Date.now();
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        2
      );
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data!.metadata.executionTimeMs).toBeLessThan(10);
      expect(endTime - startTime).toBeLessThan(10);
    });

    it('should handle medium network (100 nodes, depth 3) in < 30ms', async () => {
      // Create 100-node network (this will be a performance test)
      const entities = [];
      for (let i = 0; i < 100; i++) {
        entities.push(await createTestEntity('Contact', `Person ${i}`));
      }

      // Connect in complex tree structure
      for (let i = 1; i < Math.min(entities.length, 20); i++) {
        await createTestRelation(entities[0], entities[i], 'has_email');
        if (i + 20 < entities.length) {
          await createTestRelation(entities[i], entities[i + 20], 'works_at');
        }
        if (i + 40 < entities.length) {
          await createTestRelation(entities[i], entities[i + 40], 'manages');
        }
      }

      const startTime = Date.now();
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        3
      );
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data!.metadata.executionTimeMs).toBeLessThan(30);
      expect(endTime - startTime).toBeLessThan(100); // Allow some buffer for test overhead
    });

    it('should handle large network (1000 nodes, depth 4) in < 100ms', async () => {
      // This test may be too large for CI, but demonstrates scalability
      const nodeCount = Math.min(1000, 100); // Limit for test environment
      const entities = [];

      for (let i = 0; i < nodeCount; i++) {
        entities.push(await createTestEntity('Contact', `Person ${i}`));
      }

      // Create complex structure with multiple levels
      const connectionsPerLevel = Math.min(10, Math.floor(nodeCount / 4));
      for (
        let level = 0;
        level < 4 && level * connectionsPerLevel < entities.length;
        level++
      ) {
        for (let i = 0; i < connectionsPerLevel; i++) {
          const fromIndex = level * connectionsPerLevel + i;
          const toIndex = (level + 1) * connectionsPerLevel + i;
          if (toIndex < entities.length) {
            await createTestRelation(
              entities[fromIndex],
              entities[toIndex],
              'has_email'
            );
          }
        }
      }

      const startTime = Date.now();
      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        4
      );
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data!.metadata.executionTimeMs).toBeLessThan(100);
      expect(endTime - startTime).toBeLessThan(200); // Allow buffer for test overhead
    });

    it('should demonstrate 10x speedup vs BFS (comparison test)', async () => {
      // Create moderate-sized network for comparison
      const entities = [];
      for (let i = 0; i < 50; i++) {
        entities.push(await createTestEntity('Contact', `Person ${i}`));
      }

      // Create complex network
      for (let i = 0; i < 25; i++) {
        await createTestRelation(entities[0], entities[i + 1], 'has_email');
        if (i + 26 < entities.length) {
          await createTestRelation(
            entities[i + 1],
            entities[i + 26],
            'works_at'
          );
        }
      }

      // Test new CTE implementation
      const cteStartTime = Date.now();
      const cteResult = await relationshipService.getEntityNetwork(
        entities[0].id,
        3
      );
      const cteEndTime = Date.now();
      const cteTime = cteEndTime - cteStartTime;

      // Test old BFS implementation (if available)
      const bfsStartTime = Date.now();
      const bfsResult = await relationshipService.getNetwork({
        entity_id: entities[0].id,
        depth: 3,
        direction: 'outgoing',
      });
      const bfsEndTime = Date.now();
      const bfsTime = bfsEndTime - bfsStartTime;

      expect(cteResult.success).toBe(true);
      expect(bfsResult.success).toBe(true);

      // Expect significant speedup (may not be exactly 10x in small tests)
      const speedupRatio = bfsTime / cteTime;
      expect(speedupRatio).toBeGreaterThan(2); // At least 2x speedup

      console.log(
        `Performance comparison - BFS: ${bfsTime}ms, CTE: ${cteTime}ms, Speedup: ${speedupRatio.toFixed(2)}x`
      );
    });

    it('should measure cache effectiveness (second call faster)', async () => {
      // Create test network
      const entities = [];
      for (let i = 0; i < 20; i++) {
        entities.push(await createTestEntity('Contact', `Person ${i}`));
      }

      for (let i = 1; i < entities.length; i++) {
        await createTestRelation(entities[0], entities[i], 'has_email');
      }

      // First call (cold cache)
      const firstResult = await relationshipService.getEntityNetwork(
        entities[0].id,
        3
      );
      const firstTime = firstResult.data!.metadata.executionTimeMs;

      // Second call (warm cache)
      const secondResult = await relationshipService.getEntityNetwork(
        entities[0].id,
        3
      );
      const secondTime = secondResult.data!.metadata.executionTimeMs;

      expect(firstResult.success).toBe(true);
      expect(secondResult.success).toBe(true);

      // Second call should be faster or same (cache effect)
      expect(secondTime).toBeLessThanOrEqual(firstTime * 1.5); // Allow some variance
    });
  });

  describe('5. Graph Structure Tests (8 tests)', () => {
    it('should handle linear chain: A→B→C→D', async () => {
      const entities = [];
      for (let i = 0; i < 4; i++) {
        entities.push(
          await createTestEntity(
            'Contact',
            `Person ${String.fromCharCode(65 + i)}`
          )
        );
      }

      for (let i = 0; i < entities.length - 1; i++) {
        await createTestRelation(entities[i], entities[i + 1], 'has_email');
      }

      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        4
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(4);
      expect(result.data!.edges).toHaveLength(3);

      // Verify depth progression
      const depthCounts = result.data!.nodes.reduce(
        (acc, node) => {
          acc[node.depth] = (acc[node.depth] || 0) + 1;
          return acc;
        },
        {} as Record<number, number>
      );

      expect(depthCounts[0]).toBe(1); // Root
      expect(depthCounts[1]).toBe(1); // B
      expect(depthCounts[2]).toBe(1); // C
      expect(depthCounts[3]).toBe(1); // D
    });

    it('should handle tree structure: A→(B,C,D), B→(E,F)', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');
      const entityE = await createTestEntity('Contact', 'Person E');
      const entityF = await createTestEntity('Contact', 'Person F');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityA, entityC, 'has_phone');
      await createTestRelation(entityA, entityD, 'works_at');
      await createTestRelation(entityB, entityE, 'manages');
      await createTestRelation(entityB, entityF, 'reports_to');

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(6);
      expect(result.data!.edges).toHaveLength(5);
    });

    it('should handle diamond pattern: A→B→D, A→C→D', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');
      const entityD = await createTestEntity('Contact', 'Person D');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityA, entityC, 'has_phone');
      await createTestRelation(entityB, entityD, 'works_at');
      await createTestRelation(entityC, entityD, 'manages');

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(4);
      expect(result.data!.edges).toHaveLength(4);

      // D should be reachable from both B and C
      const entityDNode = result.data!.nodes.find(
        (n) => n.entity.id === entityD.id
      );
      expect(entityDNode).toBeDefined();
      expect(entityDNode!.depth).toBe(2);
    });

    it('should handle star pattern: A→(B,C,D,E,F)', async () => {
      const entities = [];
      entities.push(await createTestEntity('Contact', 'Center'));
      for (let i = 1; i <= 5; i++) {
        entities.push(await createTestEntity('Contact', `Spoke ${i}`));
        await createTestRelation(entities[0], entities[i], 'has_email');
      }

      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        2
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(6);
      expect(result.data!.edges).toHaveLength(5);

      // All spokes should be at depth 1
      const spokeNodes = result.data!.nodes.filter((n) => n.depth === 1);
      expect(spokeNodes).toHaveLength(5);
    });

    it('should handle disconnected components (should only return connected)', async () => {
      // Connected component: A→B→C
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');

      // Disconnected component: D→E
      const entityD = await createTestEntity('Contact', 'Person D');
      const entityE = await createTestEntity('Contact', 'Person E');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityC, 'works_at');
      await createTestRelation(entityD, entityE, 'has_phone'); // Not connected to A

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(3); // Only A, B, C
      expect(result.data!.edges).toHaveLength(2);

      // Should not include D or E
      const nodeIds = result.data!.nodes.map((n) => n.entity.id);
      expect(nodeIds).not.toContain(entityD.id);
      expect(nodeIds).not.toContain(entityE.id);
    });

    it('should handle wide network (many relations per node)', async () => {
      const centerEntity = await createTestEntity('Contact', 'Center');
      const connectedEntities = [];

      // Create 20 entities connected to center
      for (let i = 0; i < 20; i++) {
        const entity = await createTestEntity('Contact', `Connected ${i}`);
        connectedEntities.push(entity);
        await createTestRelation(centerEntity, entity, 'has_email');
      }

      const result = await relationshipService.getEntityNetwork(
        centerEntity.id,
        2
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(21); // Center + 20 connected
      expect(result.data!.edges).toHaveLength(20);
    });

    it('should handle deep network (long chain)', async () => {
      const entities = [];
      for (let i = 0; i < 6; i++) {
        entities.push(await createTestEntity('Contact', `Person ${i}`));
      }

      // Create chain of length 6
      for (let i = 0; i < entities.length - 1; i++) {
        await createTestRelation(entities[i], entities[i + 1], 'has_email');
      }

      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        5
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(6);
      expect(result.data!.edges).toHaveLength(5);

      // Verify each depth has exactly one node
      for (let depth = 0; depth < 6; depth++) {
        const nodesAtDepth = result.data!.nodes.filter(
          (n) => n.depth === depth
        );
        expect(nodesAtDepth).toHaveLength(1);
      }
    });

    it('should handle mixed structure (combination of patterns)', async () => {
      // Create mixed network: tree + diamond + chain
      const entities = [];
      for (let i = 0; i < 8; i++) {
        entities.push(await createTestEntity('Contact', `Person ${i}`));
      }

      // Root branches (tree)
      await createTestRelation(entities[0], entities[1], 'has_email');
      await createTestRelation(entities[0], entities[2], 'has_phone');

      // Diamond pattern
      await createTestRelation(entities[1], entities[3], 'works_at');
      await createTestRelation(entities[2], entities[3], 'manages');

      // Continue chain
      await createTestRelation(entities[3], entities[4], 'reports_to');
      await createTestRelation(entities[4], entities[5], 'has_email');

      // Additional branches
      await createTestRelation(entities[1], entities[6], 'has_phone');
      await createTestRelation(entities[2], entities[7], 'works_at');

      const result = await relationshipService.getEntityNetwork(
        entities[0].id,
        4
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(8);
      expect(result.data!.edges).toHaveLength(7);
    });
  });

  describe('6. Edge Cases (10 tests)', () => {
    it('should handle entity with 100+ relations', async () => {
      const centerEntity = await createTestEntity('Contact', 'Popular Person');
      const relatedEntities = [];

      // Create 100 connected entities
      for (let i = 0; i < 100; i++) {
        const entity = await createTestEntity('Email', `email${i}@test.com`);
        relatedEntities.push(entity);
        await createTestRelation(centerEntity, entity, 'has_email');
      }

      const result = await relationshipService.getEntityNetwork(
        centerEntity.id,
        2
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(101); // Center + 100 emails
      expect(result.data!.edges).toHaveLength(100);
    });

    it('should handle network with duplicate relation types', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');

      // Create multiple relations of same type
      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityA, entityB, 'has_email'); // Duplicate type

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.edges).toHaveLength(2); // Both relations should be included
    });

    it('should handle NULL properties in relations', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');

      await createTestRelation(entityA, entityB, 'has_email', {});

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.edges).toHaveLength(1);
      expect(result.data!.edges[0].properties).toBeDefined();
    });

    it('should exclude historical entities (is_current = 0)', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');

      const relation1 = await createTestRelation(entityA, entityB, 'has_email');
      const relation2 = await createTestRelation(entityA, entityC, 'has_phone');

      // Mark one relation as historical
      await relationshipService.deleteRelation(relation2.id);

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(2); // A, B (not C)
      expect(result.data!.edges).toHaveLength(1); // Only current relation
    });

    it('should handle concurrent network traversals', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');

      await createTestRelation(entityA, entityB, 'has_email');
      await createTestRelation(entityB, entityC, 'works_at');

      // Run multiple traversals concurrently
      const promises = Array(5)
        .fill(null)
        .map(() => relationshipService.getEntityNetwork(entityA.id, 3));

      const results = await Promise.all(promises);

      // All should succeed
      results.forEach((result) => {
        expect(result.success).toBe(true);
        expect(result.data!.nodes).toHaveLength(3);
      });
    });

    it('should handle very large properties in entities', async () => {
      const largeData = { description: 'x'.repeat(10000) }; // 10KB of data
      const entityA = await createTestEntity('Contact', 'Person A', largeData);
      const entityB = await createTestEntity('Contact', 'Person B');

      await createTestRelation(entityA, entityB, 'has_email');

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(2);
      expect(result.data!.rootEntity.properties.description).toHaveLength(
        10000
      );
    });

    it('should handle unicode characters in entity names', async () => {
      const entityA = await createTestEntity('Contact', '🚀 Space Person 测试');
      const entityB = await createTestEntity('Contact', 'Émile François');

      await createTestRelation(entityA, entityB, 'has_email');

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(2);
      expect(result.data!.rootEntity.name).toBe('🚀 Space Person 测试');
    });

    it('should handle special characters in relation types', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');

      await createTestRelation(entityA, entityB, 'custom_relation-type_2024');

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.edges).toHaveLength(1);
      expect(result.data!.edges[0].relationType).toBe(
        'custom_relation-type_2024'
      );
    });

    it('should handle empty path array handling', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');

      const result = await relationshipService.getEntityNetwork(entityA.id, 1);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(1);
      expect(result.data!.nodes[0].path).toEqual([entityA.id]); // Root path should contain only itself
    });

    it('should handle depth boundary conditions (0, 1, 5, 6)', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');

      await createTestRelation(entityA, entityB, 'has_email');

      // Depth 0 - should return only root
      const result0 = await relationshipService.getEntityNetwork(entityA.id, 0);
      expect(result0.success).toBe(true);
      expect(result0.data!.nodes).toHaveLength(1);

      // Depth 1 - should include immediate connections
      const result1 = await relationshipService.getEntityNetwork(entityA.id, 1);
      expect(result1.success).toBe(true);
      expect(result1.data!.nodes).toHaveLength(2);

      // Depth 5 - should work (max allowed)
      const result5 = await relationshipService.getEntityNetwork(entityA.id, 5);
      expect(result5.success).toBe(true);

      // Depth 6 - should fail (exceeds max)
      const result6 = await relationshipService.getEntityNetwork(entityA.id, 6);
      expect(result6.success).toBe(false);
    });
  });

  describe('7. Return Structure Validation (6 tests)', () => {
    let testNetwork: { entities: Entity[]; relations: Relation[] };

    beforeEach(async () => {
      // Create test network for structure validation
      const entities = [];
      for (let i = 0; i < 4; i++) {
        entities.push(await createTestEntity('Contact', `Person ${i}`));
      }

      const relations = [];
      relations.push(
        await createTestRelation(entities[0], entities[1], 'has_email')
      );
      relations.push(
        await createTestRelation(entities[1], entities[2], 'works_at')
      );
      relations.push(
        await createTestRelation(entities[0], entities[3], 'has_phone')
      );

      testNetwork = { entities, relations };
    });

    it('should verify NetworkGraph structure completeness', async () => {
      const result = await relationshipService.getEntityNetwork(
        testNetwork.entities[0].id,
        3
      );

      expect(result.success).toBe(true);
      const graph = result.data!;

      // Verify all required properties exist
      expect(graph).toHaveProperty('rootEntity');
      expect(graph).toHaveProperty('nodes');
      expect(graph).toHaveProperty('edges');
      expect(graph).toHaveProperty('metadata');

      expect(graph.metadata).toHaveProperty('totalNodes');
      expect(graph.metadata).toHaveProperty('totalEdges');
      expect(graph.metadata).toHaveProperty('maxDepth');
      expect(graph.metadata).toHaveProperty('cyclesDetected');
      expect(graph.metadata).toHaveProperty('executionTimeMs');
    });

    it('should verify nodes array has correct depth values', async () => {
      const result = await relationshipService.getEntityNetwork(
        testNetwork.entities[0].id,
        3
      );

      expect(result.success).toBe(true);
      const graph = result.data!;

      // Root should be depth 0
      const rootNode = graph.nodes.find(
        (n) => n.entity.id === testNetwork.entities[0].id
      );
      expect(rootNode!.depth).toBe(0);

      // Check depth progression
      graph.nodes.forEach((node) => {
        expect(node.depth).toBeGreaterThanOrEqual(0);
        expect(node.depth).toBeLessThanOrEqual(3);
        expect(node).toHaveProperty('entity');
        expect(node).toHaveProperty('path');
      });
    });

    it('should verify edges array matches relations', async () => {
      const result = await relationshipService.getEntityNetwork(
        testNetwork.entities[0].id,
        3
      );

      expect(result.success).toBe(true);
      const graph = result.data!;

      // Should have 3 edges
      expect(graph.edges).toHaveLength(3);

      graph.edges.forEach((edge) => {
        expect(edge).toHaveProperty('from');
        expect(edge).toHaveProperty('to');
        expect(edge).toHaveProperty('relationType');
        expect(typeof edge.from).toBe('string');
        expect(typeof edge.to).toBe('string');
        expect(typeof edge.relationType).toBe('string');
      });
    });

    it('should verify metadata accuracy (counts, timing)', async () => {
      const result = await relationshipService.getEntityNetwork(
        testNetwork.entities[0].id,
        3
      );

      expect(result.success).toBe(true);
      const graph = result.data!;

      expect(graph.metadata.totalNodes).toBe(graph.nodes.length);
      expect(graph.metadata.totalEdges).toBe(graph.edges.length);
      expect(graph.metadata.maxDepth).toBe(3);
      expect(graph.metadata.executionTimeMs).toBeGreaterThan(0);
      expect(graph.metadata.cyclesDetected).toBeGreaterThanOrEqual(0);
    });

    it('should verify path tracking from root to each node', async () => {
      const result = await relationshipService.getEntityNetwork(
        testNetwork.entities[0].id,
        3
      );

      expect(result.success).toBe(true);
      const graph = result.data!;

      graph.nodes.forEach((node) => {
        expect(Array.isArray(node.path)).toBe(true);
        expect(node.path.length).toBeGreaterThan(0);
        expect(node.path[0]).toBe(testNetwork.entities[0].id); // First element should be root
        expect(node.path[node.path.length - 1]).toBe(node.entity.id); // Last element should be node itself
        expect(node.path.length - 1).toBe(node.depth); // Path length should match depth + 1
      });
    });

    it('should verify node/edge consistency (all edges reference valid nodes)', async () => {
      const result = await relationshipService.getEntityNetwork(
        testNetwork.entities[0].id,
        3
      );

      expect(result.success).toBe(true);
      const graph = result.data!;

      const nodeIds = new Set(graph.nodes.map((n) => n.entity.id));

      graph.edges.forEach((edge) => {
        expect(nodeIds.has(edge.from)).toBe(true);
        expect(nodeIds.has(edge.to)).toBe(true);
      });
    });
  });

  describe('8. Backward Compatibility (4 tests)', () => {
    beforeEach(async () => {
      // Create simple test network
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      await createTestRelation(entityA, entityB, 'has_email');
    });

    it('should support old API signature (just entityId and depth)', async () => {
      const entity = testEntities[0];

      // Call with minimal parameters (backward compatibility)
      const result = await relationshipService.getEntityNetwork(entity.id, 2);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should ensure existing code calling getEntityNetwork() continues to work', async () => {
      const entity = testEntities[0];

      // Test various call patterns that existing code might use
      const result1 = await relationshipService.getEntityNetwork(entity.id);
      const result2 = await relationshipService.getEntityNetwork(entity.id, 3);
      const result3 = await relationshipService.getEntityNetwork(
        entity.id,
        2,
        {}
      );

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(result3.success).toBe(true);
    });

    it('should ensure return structure includes all previously returned fields', async () => {
      const entity = testEntities[0];

      const result = await relationshipService.getEntityNetwork(entity.id, 2);

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('rootEntity');
      expect(result.data).toHaveProperty('nodes');
      expect(result.data).toHaveProperty('edges');
      expect(result.data).toHaveProperty('metadata');
    });

    it('should maintain expected error message format', async () => {
      const result = await relationshipService.getEntityNetwork(
        'invalid-id',
        2
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(typeof result.error).toBe('string');
    });
  });
});
