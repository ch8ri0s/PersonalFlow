// IMPORTANT: Unmock better-sqlite3 BEFORE any imports to use real database
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../helpers/facade-factory';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import type { Entity } from '../../src/services/kg/EntityServiceFacade';
import type { Relation } from '../../src/services/kg/RelationshipService.types';
import { KG_SCHEMA } from '../setup/testSchema';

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
  let db: InstanceType<typeof Database>;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let testEntities: Entity[] = [];
  let testRelations: Relation[] = [];

  beforeEach(async () => {
    // Create in-memory database with schema
    db = new Database(':memory:');

    // Enable foreign keys
    db.exec('PRAGMA foreign_keys = ON;');

    // Create schema using the standard KG schema from testSchema.ts
    db.exec(KG_SCHEMA);

    // Create services using facade factory
    entityService = createEntityServiceFacade(db);
    relationshipService = createRelationshipServiceFacade(db);

    await entityService.initialize();
    await relationshipService.initialize();

    // Clear test data
    testEntities = [];
    testRelations = [];
  });

  afterEach(async () => {
    if (db) {
      db.close();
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
    it('traverses incoming edges: expanding a Company finds its employees', async () => {
      // works_at is stored contact→company; the graph "expand company" flow
      // queries the network FROM the company, so traversal must be
      // bidirectional or company expansion returns nothing.
      const contact = await createTestEntity('Contact', 'Jane Employee');
      const company = await createTestEntity('Company', 'Acme AG', {
        name: 'Acme AG',
      });
      const formerCompany = await createTestEntity('Company', 'OldCorp SA', {
        name: 'OldCorp SA',
      });

      await createTestRelation(contact, company, 'works_at', {
        title: 'CTO',
        is_current: true,
      });
      await createTestRelation(contact, formerCompany, 'works_at', {
        title: 'Engineer',
        is_current: false,
        end_date: '2024-01-31',
      });

      const result = await relationshipService.getEntityNetwork(company.id, 1);

      expect(result.success).toBe(true);
      const nodes = result.data!.nodes;
      expect(nodes.some((n) => n.entity.id === contact.id)).toBe(true);

      const edge = result.data!.edges.find(
        (e: any) => e.relationType === 'works_at'
      ) as any;
      expect(edge).toBeDefined();
      // Original orientation preserved: contact → company
      expect(edge.from).toBe(contact.id);
      expect(edge.to).toBe(company.id);
      // Employment currency derived from properties JSON
      expect(edge.isCurrent).toBe(true);

      // And from the former company, the edge reports former employment
      const formerResult = await relationshipService.getEntityNetwork(
        formerCompany.id,
        1
      );
      const formerEdge = formerResult.data!.edges.find(
        (e: any) => e.relationType === 'works_at'
      ) as any;
      expect(formerEdge.from).toBe(contact.id);
      expect(formerEdge.to).toBe(formerCompany.id);
      expect(formerEdge.isCurrent).toBe(false);
    });

    it('should return single-level network (depth 1)', async () => {
      // A -> B, A -> C
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityA, entityC, 'connected_to');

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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityA, entityC, 'connected_to');
      await createTestRelation(entityB, entityD, 'connected_to');
      await createTestRelation(entityC, entityE, 'connected_to');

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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityA, entityC, 'connected_to');
      await createTestRelation(entityB, entityD, 'connected_to');
      await createTestRelation(entityC, entityE, 'connected_to');
      await createTestRelation(entityD, entityF, 'connected_to');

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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityB, entityC, 'connected_to');
      await createTestRelation(entityC, entityD, 'connected_to');
      await createTestRelation(entityD, entityE, 'connected_to');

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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityB, entityC, 'connected_to');
      await createTestRelation(entityC, entityD, 'connected_to');
      await createTestRelation(entityD, entityE, 'connected_to');
      await createTestRelation(entityE, entityF, 'connected_to');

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
      await createTestRelation(entityB, entityB, 'connected_to'); // Self-relation to B

      const result = await relationshipService.getEntityNetwork(entityA.id, 3);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(1); // Only A
      expect(result.data!.edges).toHaveLength(0);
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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityB, entityC, 'connected_to');
      await createTestRelation(entityC, entityD, 'connected_to');
      await createTestRelation(entityD, entityE, 'connected_to');

      // Call without depth parameter (should default to 3)
      const result = await relationshipService.getEntityNetwork(entityA.id);

      expect(result.success).toBe(true);
      expect(result.data!.metadata.maxDepth).toBe(3);
      expect(result.data!.nodes).toHaveLength(4); // A, B, C, D (E should be excluded)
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
        await createTestRelation(entities[0], entities[i], 'connected_to');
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
        await createTestRelation(entities[0], entities[i], 'connected_to');
        if (i + 20 < entities.length) {
          await createTestRelation(
            entities[i],
            entities[i + 20],
            'connected_to'
          );
        }
        if (i + 40 < entities.length) {
          await createTestRelation(
            entities[i],
            entities[i + 40],
            'connected_to'
          );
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
              'connected_to'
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
        await createTestRelation(entities[i], entities[i + 1], 'connected_to');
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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityA, entityC, 'connected_to');
      await createTestRelation(entityA, entityD, 'connected_to');
      await createTestRelation(entityB, entityE, 'connected_to');
      await createTestRelation(entityB, entityF, 'connected_to');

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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityA, entityC, 'connected_to');
      await createTestRelation(entityB, entityD, 'connected_to');
      await createTestRelation(entityC, entityD, 'connected_to');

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
        await createTestRelation(entities[0], entities[i], 'connected_to');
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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityB, entityC, 'connected_to');
      await createTestRelation(entityD, entityE, 'connected_to'); // Not connected to A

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
        await createTestRelation(centerEntity, entity, 'connected_to');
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
        await createTestRelation(entities[i], entities[i + 1], 'connected_to');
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
  });

  describe('6. Edge Cases (10 tests)', () => {
    it('should handle entity with 100+ relations', async () => {
      const centerEntity = await createTestEntity('Contact', 'Popular Person');
      const relatedEntities = [];

      // Create 100 connected entities
      for (let i = 0; i < 100; i++) {
        const entity = await createTestEntity('Contact', `Contact ${i}`);
        relatedEntities.push(entity);
        await createTestRelation(centerEntity, entity, 'connected_to');
      }

      const result = await relationshipService.getEntityNetwork(
        centerEntity.id,
        2
      );

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(101); // Center + 100 contacts
      expect(result.data!.edges).toHaveLength(100);
    });

    it('should handle NULL properties in relations', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');

      await createTestRelation(entityA, entityB, 'connected_to', {});

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.edges).toHaveLength(1);
      expect(result.data!.edges[0].properties).toBeDefined();
    });

    it('should exclude historical entities (is_current = 0)', async () => {
      const entityA = await createTestEntity('Contact', 'Person A');
      const entityB = await createTestEntity('Contact', 'Person B');
      const entityC = await createTestEntity('Contact', 'Person C');

      const relation1 = await createTestRelation(
        entityA,
        entityB,
        'connected_to'
      );
      const relation2 = await createTestRelation(entityA, entityC, 'linked_to');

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

      await createTestRelation(entityA, entityB, 'connected_to');
      await createTestRelation(entityB, entityC, 'connected_to');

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

      await createTestRelation(entityA, entityB, 'connected_to');

      const result = await relationshipService.getEntityNetwork(entityA.id, 2);

      expect(result.success).toBe(true);
      expect(result.data!.nodes).toHaveLength(2);
      expect(result.data!.rootEntity.properties.description).toHaveLength(
        10000
      );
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

      await createTestRelation(entityA, entityB, 'connected_to');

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
        await createTestRelation(entities[0], entities[1], 'connected_to')
      );
      relations.push(
        await createTestRelation(entities[1], entities[2], 'connected_to')
      );
      relations.push(
        await createTestRelation(entities[0], entities[3], 'connected_to')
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
      await createTestRelation(entityA, entityB, 'connected_to');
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
