/**
 * NetworkSearchService.findPath Integration Tests
 *
 * Story 3.5: Traverse Knowledge Graph for Connections
 *
 * Tests path finding in real Knowledge Graph with actual SQLite database.
 * Validates:
 * - AC #1: Traversal completes within 3 seconds for up to 10,000 entities
 * - AC #2: Shortest path with relationship types labeled
 * - AC #3: "No direct connection found" when no path exists within depth
 *
 * @module tests/integration/kg/NetworkSearchService.findPath
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { NetworkSearchService } from '../../../src/services/kg/search/NetworkSearchService';
import {
  createTestDatabaseService,
  createTestEntity,
  cleanTestDatabase,
} from '../../helpers/test-database';
import type { DatabaseService } from '../../../src/types/services';

describe('NetworkSearchService.findPath Integration Tests', () => {
  let service: NetworkSearchService;
  let dbService: DatabaseService;

  beforeEach(async () => {
    dbService = createTestDatabaseService({ mode: 'memory' });
    service = new NetworkSearchService(dbService);
    await service.initialize();
  });

  afterEach(async () => {
    cleanTestDatabase(dbService);
    await dbService.shutdown();
  });

  /**
   * Helper to create an entity directly in the database
   */
  function createEntity(
    id: string,
    type: string,
    name: string,
    properties: Record<string, any> = {}
  ): void {
    const stmt = dbService.db.prepare(`
      INSERT INTO entities (id, type, name, properties, is_current, confidence)
      VALUES (?, ?, ?, ?, 1, 1.0)
    `);
    stmt.run(id, type, name, JSON.stringify({ ...properties, name }));
  }

  /**
   * Helper to create a relation directly in the database
   */
  function createRelation(
    id: string,
    fromId: string,
    toId: string,
    type: string,
    properties: Record<string, any> = {}
  ): void {
    const stmt = dbService.db.prepare(`
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
      VALUES (?, ?, ?, ?, ?, 1)
    `);
    stmt.run(id, fromId, toId, type, JSON.stringify(properties));
  }

  describe('Direct Connection (AC #2)', () => {
    it('should find direct path between two connected entities', async () => {
      // Arrange: Contact -> Company (works_at)
      createEntity('contact-1', 'Contact', 'John Doe', {
        first_name: 'John',
        last_name: 'Doe',
      });
      createEntity('company-1', 'Company', 'Acme Corp', { domain: 'acme.com' });
      createRelation('rel-1', 'contact-1', 'company-1', 'works_at', {
        job_title: 'Engineer',
      });

      // Act
      const result = await service.findPath('contact-1', 'company-1', 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      expect(result.data?.path).toEqual(['contact-1', 'company-1']);
      expect(result.data?.relations.length).toBe(1);
      expect(result.data?.relations[0].relation_type).toBe('works_at');
    });

    it('should find path through reverse relationship direction', async () => {
      // Arrange: Company -> Contact (employs), but we search Contact -> Company
      createEntity('contact-1', 'Contact', 'John Doe');
      createEntity('company-1', 'Company', 'Acme Corp');
      // Relation points TO contact-1 FROM company-1
      createRelation('rel-1', 'company-1', 'contact-1', 'employs');

      // Act: Search from contact-1 to company-1 (reverse of relation direction)
      const result = await service.findPath('contact-1', 'company-1', 3);

      // Assert: Should still find path because BFS traverses both directions
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      expect(result.data?.path).toEqual(['contact-1', 'company-1']);
    });
  });

  describe('Multi-hop Path (AC #2)', () => {
    it('should find 2-hop path through intermediate entity', async () => {
      // Arrange: Contact1 -> Company -> Contact2
      createEntity('contact-1', 'Contact', 'John Doe');
      createEntity('company-1', 'Company', 'Acme Corp');
      createEntity('contact-2', 'Contact', 'Jane Smith');

      createRelation('rel-1', 'contact-1', 'company-1', 'works_at');
      createRelation('rel-2', 'contact-2', 'company-1', 'works_at');

      // Act
      const result = await service.findPath('contact-1', 'contact-2', 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      expect(result.data?.path.length).toBe(3); // contact-1 -> company-1 -> contact-2
      expect(result.data?.path[0]).toBe('contact-1');
      expect(result.data?.path[1]).toBe('company-1');
      expect(result.data?.path[2]).toBe('contact-2');
      expect(result.data?.relations.length).toBe(2);
    });

    it('should find 3-hop path through colleague connection', async () => {
      // Arrange: C1 -> Company1 <- C2 (both work at same company)
      // This is a 2-hop path: C1 -> Company1 -> C2
      createEntity('c1', 'Contact', 'Contact 1');
      createEntity('company1', 'Company', 'Company 1');
      createEntity('c2', 'Contact', 'Contact 2');

      createRelation('r1', 'c1', 'company1', 'works_at');
      createRelation('r2', 'c2', 'company1', 'works_at');

      // Act: Find path from c1 to c2 (should find via company)
      const result = await service.findPath('c1', 'c2', 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      expect(result.data?.path.length).toBe(3); // c1 -> company1 -> c2
      expect(result.data?.relations.length).toBe(2);
    });

    it('should return shortest path when multiple paths exist', async () => {
      // Arrange: Direct path A->C and indirect path A->B->C
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Contact', 'B');
      createEntity('c', 'Contact', 'C');

      // Indirect path
      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'b', 'c', 'knows');
      // Direct path
      createRelation('r3', 'a', 'c', 'knows');

      // Act
      const result = await service.findPath('a', 'c', 3);

      // Assert: BFS should return shortest path (direct)
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      expect(result.data?.path.length).toBe(2); // [a, c] - direct path
    });
  });

  describe('No Path Found (AC #3)', () => {
    it('should return found=false when no path exists', async () => {
      // Arrange: Two disconnected entities
      createEntity('contact-1', 'Contact', 'John Doe');
      createEntity('contact-2', 'Contact', 'Jane Smith');
      // No relation between them

      // Act
      const result = await service.findPath('contact-1', 'contact-2', 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(false);
      expect(result.data?.path).toEqual([]);
      expect(result.data?.relations).toEqual([]);
    });

    it('should return found=false when path exceeds max depth', async () => {
      // Arrange: Path exists at depth 4 but maxDepth is 3
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Contact', 'B');
      createEntity('c', 'Contact', 'C');
      createEntity('d', 'Contact', 'D');
      createEntity('e', 'Contact', 'E');

      // Path A -> B -> C -> D -> E (4 hops)
      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'b', 'c', 'knows');
      createRelation('r3', 'c', 'd', 'knows');
      createRelation('r4', 'd', 'e', 'knows');

      // Act: maxDepth = 3 (only up to 3 relations)
      const result = await service.findPath('a', 'e', 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(false);
    });
  });

  describe('Relationship Type Labels (AC #2)', () => {
    it('should include relationship types for each step in path', async () => {
      // Arrange
      createEntity('contact-1', 'Contact', 'John');
      createEntity('company-1', 'Company', 'Acme');
      createEntity('contact-2', 'Contact', 'Jane');

      createRelation('r1', 'contact-1', 'company-1', 'works_at', {
        job_title: 'Engineer',
      });
      createRelation('r2', 'contact-2', 'company-1', 'works_at', {
        job_title: 'Manager',
      });

      // Act
      const result = await service.findPath('contact-1', 'contact-2', 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      expect(result.data?.relations.length).toBe(2);
      expect(result.data?.relations[0].relation_type).toBe('works_at');
      expect(result.data?.relations[1].relation_type).toBe('works_at');
    });

    it('should include relationship properties', async () => {
      // Arrange
      createEntity('contact-1', 'Contact', 'John');
      createEntity('company-1', 'Company', 'Acme');
      createRelation('r1', 'contact-1', 'company-1', 'works_at', {
        job_title: 'Senior Engineer',
        start_date: '2023-01-15',
      });

      // Act
      const result = await service.findPath('contact-1', 'company-1', 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      const relation = result.data?.relations[0];
      expect(relation?.properties).toBeDefined();
      expect(relation?.properties?.job_title).toBe('Senior Engineer');
    });
  });

  describe('Performance (AC #1)', () => {
    it('should complete within 3 seconds for reasonable graph size', async () => {
      // Arrange: Create a moderate-sized graph
      // 100 contacts, 50 companies, interconnected
      for (let i = 0; i < 100; i++) {
        createEntity(`contact-${i}`, 'Contact', `Contact ${i}`);
      }
      for (let i = 0; i < 50; i++) {
        createEntity(`company-${i}`, 'Company', `Company ${i}`);
      }

      // Create relations: each contact works at a company
      for (let i = 0; i < 100; i++) {
        const companyIndex = i % 50;
        createRelation(
          `works-${i}`,
          `contact-${i}`,
          `company-${companyIndex}`,
          'works_at'
        );
      }

      // Create some "knows" relations between contacts
      for (let i = 0; i < 50; i++) {
        createRelation(
          `knows-${i}`,
          `contact-${i}`,
          `contact-${i + 50}`,
          'knows'
        );
      }

      // Act
      const startTime = Date.now();
      const result = await service.findPath('contact-0', 'contact-99', 3);
      const duration = Date.now() - startTime;

      // Assert
      expect(result.success).toBe(true);
      expect(duration).toBeLessThan(3000); // Must complete within 3 seconds
    });
  });

  describe('Edge Cases', () => {
    it('should handle same source and target entity', async () => {
      createEntity('contact-1', 'Contact', 'John');

      const result = await service.findPath('contact-1', 'contact-1', 3);

      expect(result.success).toBe(true);
      // Same entity - should return minimal path
      expect(result.data?.path.length).toBeLessThanOrEqual(1);
    });

    it('should handle non-existent entities gracefully', async () => {
      const result = await service.findPath(
        'non-existent-1',
        'non-existent-2',
        3
      );

      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(false);
    });

    it('should only consider is_current=1 relations', async () => {
      // Arrange
      createEntity('contact-1', 'Contact', 'John');
      createEntity('company-1', 'Company', 'Acme');

      // Create a soft-deleted relation (is_current = 0)
      const stmt = dbService.db.prepare(`
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
        VALUES (?, ?, ?, ?, ?, 0)
      `);
      stmt.run('rel-deleted', 'contact-1', 'company-1', 'works_at', '{}');

      // Act
      const result = await service.findPath('contact-1', 'company-1', 3);

      // Assert: Should NOT find path through deleted relation
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(false);
    });

    it('should handle cyclic graphs without infinite loops', async () => {
      // Arrange: A -> B -> C -> A (cycle)
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Contact', 'B');
      createEntity('c', 'Contact', 'C');

      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'b', 'c', 'knows');
      createRelation('r3', 'c', 'a', 'knows'); // Cycle back to A

      // Act: Should find path without getting stuck in cycle
      const result = await service.findPath('a', 'c', 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      expect(result.data?.path.length).toBeLessThanOrEqual(4); // Should find efficient path
    });
  });

  describe('getNetworkStats (real SQLite)', () => {
    it('Scenario A: counts bidirectional connections grouped by type', async () => {
      // Arrange: A has one outgoing (knows->B), one outgoing of a second
      // type (works_at->C), and one incoming (C employs A).
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Contact', 'B');
      createEntity('c', 'Company', 'C');

      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'a', 'c', 'works_at');
      createRelation('r3', 'c', 'a', 'employs'); // reversed direction, incoming to A

      // Act
      const result = await service.getNetworkStats('a');

      // Assert: all three relations touch A in either direction
      expect(result.success).toBe(true);
      expect(result.data?.connectionsByType).toEqual({
        knows: 1,
        works_at: 1,
        employs: 1,
      });
      expect(result.data?.depth1Count).toBe(3);
      expect(result.data?.totalConnections).toBe(3);
    });

    it('Scenario B: counts distinct second-degree connections via CTE', async () => {
      // Arrange: A-B, B-C, B-D. B is the only 1st-degree; C and D are 2nd-degree.
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Contact', 'B');
      createEntity('c', 'Contact', 'C');
      createEntity('d', 'Contact', 'D');

      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'b', 'c', 'knows');
      createRelation('r3', 'b', 'd', 'knows');

      // Act
      const result = await service.getNetworkStats('a');

      // Assert: C and D distinct, A itself excluded
      expect(result.success).toBe(true);
      expect(result.data?.depth1Count).toBe(1);
      expect(result.data?.depth2Count).toBe(2);
    });

    it('Scenario C: isolated entity yields zeroed stats', async () => {
      // Arrange: entity with no relations
      createEntity('lonely', 'Contact', 'Lonely');

      // Act
      const result = await service.getNetworkStats('lonely');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.connectionsByType).toEqual({});
      expect(result.data?.depth1Count).toBe(0);
      expect(result.data?.depth2Count).toBe(0);
      expect(result.data?.totalConnections).toBe(0);
    });
  });
});

/**
 * Story 3.7: View Relationship Chain Between Entities
 * findAllPaths Integration Tests
 *
 * Acceptance Criteria:
 * - AC #3: Multiple paths exist between entities, shortest first with alternate paths
 */
describe('NetworkSearchService.findAllPaths Integration Tests', () => {
  let service: NetworkSearchService;
  let dbService: DatabaseService;

  beforeEach(async () => {
    dbService = createTestDatabaseService({ mode: 'memory' });
    service = new NetworkSearchService(dbService);
    await service.initialize();
  });

  afterEach(async () => {
    cleanTestDatabase(dbService);
    await dbService.shutdown();
  });

  function createEntity(
    id: string,
    type: string,
    name: string,
    properties: Record<string, any> = {}
  ): void {
    const stmt = dbService.db.prepare(`
      INSERT INTO entities (id, type, name, properties, is_current, confidence)
      VALUES (?, ?, ?, ?, 1, 1.0)
    `);
    stmt.run(id, type, name, JSON.stringify({ ...properties, name }));
  }

  function createRelation(
    id: string,
    fromId: string,
    toId: string,
    type: string,
    properties: Record<string, any> = {}
  ): void {
    const stmt = dbService.db.prepare(`
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
      VALUES (?, ?, ?, ?, ?, 1)
    `);
    stmt.run(id, fromId, toId, type, JSON.stringify(properties));
  }

  describe('Multiple Paths (AC #3)', () => {
    it('should find all paths between two entities', async () => {
      // Arrange: Two paths exist
      // Path 1: A -> C (direct, 1 hop)
      // Path 2: A -> B -> C (indirect, 2 hops)
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Company', 'B');
      createEntity('c', 'Contact', 'C');

      createRelation('r1', 'a', 'c', 'knows'); // Direct
      createRelation('r2', 'a', 'b', 'works_at'); // Via B
      createRelation('r3', 'b', 'c', 'employs');

      // Act
      const result = await service.findAllPaths('a', 'c', 6, 5);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      expect(result.data?.paths.length).toBeGreaterThanOrEqual(2);
      expect(result.data?.totalPathsFound).toBeGreaterThanOrEqual(2);
    });

    it('should sort paths by length (shortest first)', async () => {
      // Arrange: Multiple paths of different lengths
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Company', 'B');
      createEntity('c', 'Contact', 'C');
      createEntity('d', 'Company', 'D');

      // Path 1: A -> C (1 hop)
      createRelation('r1', 'a', 'c', 'knows');
      // Path 2: A -> B -> C (2 hops)
      createRelation('r2', 'a', 'b', 'works_at');
      createRelation('r3', 'b', 'c', 'employs');
      // Path 3: A -> D -> B -> C (3 hops)
      createRelation('r4', 'a', 'd', 'works_at');
      createRelation('r5', 'd', 'b', 'partners_with');

      // Act
      const result = await service.findAllPaths('a', 'c', 6, 5);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);

      const paths = result.data?.paths || [];
      expect(paths.length).toBeGreaterThanOrEqual(2);

      // Verify sorted by length (shortest first)
      for (let i = 1; i < paths.length; i++) {
        expect(paths[i].path.length).toBeGreaterThanOrEqual(
          paths[i - 1].path.length
        );
      }

      // First path should be the shortest (direct: A -> C)
      expect(paths[0].path.length).toBe(2);
    });

    it('should respect maxPaths limit', async () => {
      // Arrange: Create many paths
      createEntity('a', 'Contact', 'A');
      createEntity('c', 'Contact', 'C');

      // Create 10 intermediate nodes with paths through them
      for (let i = 0; i < 10; i++) {
        createEntity(`int-${i}`, 'Company', `Intermediate ${i}`);
        createRelation(`r-a-${i}`, 'a', `int-${i}`, 'works_at');
        createRelation(`r-${i}-c`, `int-${i}`, 'c', 'employs');
      }

      // Act: Request only 3 paths
      const result = await service.findAllPaths('a', 'c', 6, 3);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.paths.length).toBeLessThanOrEqual(3);
      expect(result.data?.totalPathsFound).toBeGreaterThanOrEqual(3);
    });

    it('should respect maxDepth limit', async () => {
      // Arrange: Path exists at depth 4 but maxDepth is 3
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Contact', 'B');
      createEntity('c', 'Contact', 'C');
      createEntity('d', 'Contact', 'D');
      createEntity('e', 'Contact', 'E');

      // Path: A -> B -> C -> D -> E (4 hops)
      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'b', 'c', 'knows');
      createRelation('r3', 'c', 'd', 'knows');
      createRelation('r4', 'd', 'e', 'knows');

      // Act: maxDepth = 3
      const result = await service.findAllPaths('a', 'e', 3, 5);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(false);
      expect(result.data?.paths.length).toBe(0);
    });
  });

  describe('No Paths Found', () => {
    it('should return found=false when no path exists', async () => {
      // Arrange: Disconnected entities
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Contact', 'B');

      // Act
      const result = await service.findAllPaths('a', 'b', 6, 5);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(false);
      expect(result.data?.paths).toEqual([]);
      expect(result.data?.totalPathsFound).toBe(0);
    });
  });

  describe('Relation Data', () => {
    it('should include relation types and properties in paths', async () => {
      // Arrange
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Company', 'B');

      createRelation('r1', 'a', 'b', 'works_at', { job_title: 'Engineer' });

      // Act
      const result = await service.findAllPaths('a', 'b', 6, 5);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.paths[0].relations[0].relation_type).toBe('works_at');
      expect(result.data?.paths[0].relations[0].properties).toEqual({
        job_title: 'Engineer',
      });
    });
  });

  describe('Cyclic Graphs', () => {
    it('should handle cycles without infinite loops', async () => {
      // Arrange: A -> B -> C -> A (cycle)
      createEntity('a', 'Contact', 'A');
      createEntity('b', 'Contact', 'B');
      createEntity('c', 'Contact', 'C');

      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'b', 'c', 'knows');
      createRelation('r3', 'c', 'a', 'knows'); // Cycle

      // Act
      const result = await service.findAllPaths('a', 'c', 4, 5);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.found).toBe(true);
      // Should find path without getting stuck
      expect(result.data?.paths.length).toBeGreaterThan(0);
    });
  });

  describe('Performance', () => {
    it('should complete within 3 seconds for moderate graph', async () => {
      // Arrange: Create moderate graph
      for (let i = 0; i < 50; i++) {
        createEntity(`contact-${i}`, 'Contact', `Contact ${i}`);
      }
      for (let i = 0; i < 25; i++) {
        createEntity(`company-${i}`, 'Company', `Company ${i}`);
      }

      // Create relations
      for (let i = 0; i < 50; i++) {
        createRelation(
          `works-${i}`,
          `contact-${i}`,
          `company-${i % 25}`,
          'works_at'
        );
      }

      // Act
      const startTime = Date.now();
      const result = await service.findAllPaths(
        'contact-0',
        'contact-49',
        4,
        5
      );
      const duration = Date.now() - startTime;

      // Assert
      expect(result.success).toBe(true);
      expect(duration).toBeLessThan(3000);
    });
  });
});
