/**
 * M9 (AC-208): Task entities and `task_for` relations must never surface in
 * graph views, path finding, dedup candidates or global search.
 *
 * Fixture: contacts Anna (A) and Ben (B); a Task T "Call Anna on Friday" with
 * task_for T->A and T->B. The ONLY route between A and B is through T, so any
 * traversal that sees task_for would connect them.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { KG_SCHEMA } from '../../setup/testSchema';
import {
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../../helpers/facade-factory';
import { FullTextSearchService } from '../../../src/services/kg/search/FullTextSearchService';
import { RelationRepository } from '../../../src/repositories/RelationRepository';
import { GraphConnectionRepository } from '../../../src/repositories/GraphConnectionRepository';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const T = '33333333-3333-4333-8333-333333333333';

describe('Task exclusion from graph, paths, dedup and search (AC-208)', () => {
  let db: InstanceType<typeof Database>;
  let rel: RelationshipServiceFacade;
  let search: SearchServiceFacade;

  function insertEntity(id: string, type: string, name: string) {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, confidence)
       VALUES (?, ?, ?, ?, 1, 1.0)`
    ).run(id, type, name, JSON.stringify({ name }));
  }

  function insertRelation(id: string, from: string, to: string, type: string) {
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
       VALUES (?, ?, ?, ?, '{}', 1)`
    ).run(id, from, to, type);
  }

  beforeEach(async () => {
    db = new Database(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(KG_SCHEMA);
    insertEntity(A, 'Contact', 'Anna Smith');
    insertEntity(B, 'Contact', 'Ben Jones');
    insertEntity(T, 'Task', 'Call Anna on Friday');
    insertRelation('r-ta', T, A, 'task_for');
    insertRelation('r-tb', T, B, 'task_for');

    rel = createRelationshipServiceFacade(db);
    await rel.initialize();
    search = createSearchServiceFacade(db);
    await search.initialize();
    await new FullTextSearchService(createDatabaseWrapper(db)).initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('graph views', () => {
    it('getNetwork (CTE) does not follow task_for', async () => {
      const result = await rel.getNetwork({
        entity_id: A,
        depth: 3,
        direction: 'both',
      });
      expect(result.success).toBe(true);
      expect([...result.data!.entities]).toEqual([A]);
      expect(result.data!.relations).toHaveLength(0);
    });

    it('RelationshipService.getEntityNetwork (recursive CTE) has no Task node', async () => {
      const result = await rel.getEntityNetwork(A, 3);
      expect(result.success).toBe(true);
      expect(result.data!.nodes.map((n) => n.entity.id)).not.toContain(T);
      expect(result.data!.nodes.map((n) => n.entity.id)).not.toContain(B);
      expect(result.data!.edges).toHaveLength(0);
    });

    it('getGraphEdges omits task_for edges', async () => {
      const result = await rel.getGraphEdges([A, B, T]);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('traverseRelations returns no Task neighbours', async () => {
      const result = await rel.traverseRelations(A, 1, undefined, 'both');
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('SearchService.getEntityNetwork around a contact has no Task', async () => {
      const result = await search.getEntityNetwork(A, 3);
      expect(result.success).toBe(true);
      expect(result.data!.connected_entities).toEqual([]);
      expect(result.data!.relations).toEqual([]);
    });

    it('connection stats and degrees ignore task_for', async () => {
      const stats = new RelationRepository(createDatabaseWrapper(db));
      expect(stats.getBidirectionalCountByType(A)).toEqual([]);
      expect(stats.getSecondDegreeConnectionCount(A)).toBe(0);
      const degrees = await search.getConnectionDegrees(A);
      expect(degrees.success).toBe(true);
      expect(degrees.data).toMatchObject({
        degree1: 0,
        degree2: 0,
        degree3: 0,
      });
      const conns = new GraphConnectionRepository(createDatabaseWrapper(db));
      expect(conns.getDegreeStats(B)).toEqual({
        degree1: 0,
        degree2: 0,
        degree3: 0,
      });
    });
  });

  describe('path finding', () => {
    it('RelationshipService.findPath finds no route out of a Task', async () => {
      const result = await rel.findPath(T, A, 3);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('SearchService.findPath finds no A-B route via the Task', async () => {
      const result = await search.findPath({
        from_entity_id: A,
        to_entity_id: B,
        max_depth: 4,
      });
      expect(result.success).toBe(true);
      expect(result.data!.found).toBe(false);
    });

    it('SearchService.findAllPaths finds no A-B route via the Task', async () => {
      const result = await search.findAllPaths({
        from_entity_id: A,
        to_entity_id: B,
        max_depth: 4,
        max_paths: 5,
      });
      expect(result.success).toBe(true);
      expect(result.data!.found).toBe(false);
    });
  });

  describe('global search', () => {
    it('keyword search never returns a Task', async () => {
      const result = await search.search({ query: 'Anna' });
      expect(result.success).toBe(true);
      const types = result.data!.map((r) => r.entity.type);
      expect(types).toContain('Contact');
      expect(types).not.toContain('Task');
    });

    it('full-text search never returns a Task', async () => {
      const result = await search.fullTextSearch('Anna');
      expect(result.success).toBe(true);
      const types = result.data!.map((r) => r.entity.type);
      expect(types).toContain('Contact');
      expect(types).not.toContain('Task');
    });

    it('hybrid search never returns a Task', async () => {
      const result = await search.hybridSearch({ query: 'Anna' } as any);
      expect(result.success).toBe(true);
      const types = result.data!.map((r) => r.entity.type);
      expect(types).not.toContain('Task');
    });
  });

  describe('dedup candidates', () => {
    it('findDuplicates for the Task kind yields nothing', async () => {
      insertEntity('task-dup', 'Task', 'Call Anna on Friday');
      const result = await search.findDuplicates({
        entity_type: 'Task' as any,
        properties: { name: 'Call Anna on Friday' },
        similarity_threshold: 0.5,
      });
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });
});
