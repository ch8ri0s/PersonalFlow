// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for RelationshipNetworkService — network traversal orchestration
 * against a REAL in-memory SQLite (better-sqlite3, unmocked here) so the
 * recursive CTEs actually execute.
 *
 * THE critical invariant: relations are stored ONE direction (works_at:
 * contact→company, tagged_with: contact→tag). Expanding an entity that only
 * ever appears as `to_entity_id` (a Company, a Tag) MUST still find its
 * neighbours. This layer shipped exactly that bug once — an outgoing-only CTE
 * returned nothing for Company/Tag expansion — so these tests pin the doubled
 * UNION ALL projection end to end, plus depth bounds and is_current guards.
 *
 * getEntityNetwork validates IDs against a UUID regex, so fixtures use real
 * UUID-shaped IDs throughout.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const yields = vi.hoisted(() => ({ count: 0, real: true }));

vi.mock('../../../../../src/utils/yieldToEventLoop', async (importActual) => {
  const actual =
    await importActual<
      typeof import('../../../../../src/utils/yieldToEventLoop')
    >();
  return {
    yieldToEventLoop: async () => {
      yields.count += 1;
      if (yields.real) await actual.yieldToEventLoop();
    },
  };
});

import Database from 'better-sqlite3';
import {
  FIND_PATH_YIELD_CHUNK_NODES,
  RelationshipNetworkService,
} from '../../../../../src/services/kg/relationship/RelationshipNetworkService';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function createSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties TEXT,
      is_current INTEGER NOT NULL DEFAULT 1,
      created_at TEXT,
      updated_at TEXT
    );
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties TEXT,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      is_current INTEGER NOT NULL DEFAULT 1,
      valid_to TEXT,
      created_at TEXT,
      updated_at TEXT,
      deleted_at TEXT,
      created_by TEXT,
      updated_by TEXT
    );
    CREATE INDEX idx_relations_from ON relations(from_entity_id);
    CREATE INDEX idx_relations_to ON relations(to_entity_id);
  `);
}

// UUID-shaped fixture IDs (getEntityNetwork enforces the format).
const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const ACME = '33333333-3333-4333-8333-333333333333'; // Company: only ever to_entity_id
const TAG_VIP = '44444444-4444-4444-8444-444444444444'; // Tag: only ever to_entity_id
const CAROL = '55555555-5555-4555-8555-555555555555';

function seedEntity(
  db: Database.Database,
  id: string,
  type: string,
  name: string
): void {
  db.prepare(
    'INSERT INTO entities (id, type, name, is_current, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)'
  ).run(id, type, name, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
}

let relSeq = 0;
function seedRelation(
  db: Database.Database,
  from: string,
  to: string,
  type: string,
  opts: { isCurrent?: number; properties?: Record<string, unknown> } = {}
): string {
  relSeq += 1;
  const id = `rel-${String(relSeq).padStart(4, '0')}`;
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    from,
    to,
    type,
    JSON.stringify(opts.properties ?? {}),
    opts.isCurrent ?? 1,
    '2026-01-02T00:00:00.000Z',
    '2026-01-02T00:00:00.000Z'
  );
  return id;
}

describe('RelationshipNetworkService', () => {
  let db: Database.Database;
  let service: RelationshipNetworkService;

  beforeEach(() => {
    db = new Database(':memory:');
    createSchema(db);
    seedEntity(db, ALICE, 'Contact', 'Alice');
    seedEntity(db, BOB, 'Contact', 'Bob');
    seedEntity(db, CAROL, 'Contact', 'Carol');
    seedEntity(db, ACME, 'Company', 'Acme Corp');
    seedEntity(db, TAG_VIP, 'Tag', 'VIP');
    // One-way stored edges: the Company and Tag are ONLY targets.
    seedRelation(db, ALICE, ACME, 'works_at', {
      properties: { is_current: true },
    });
    seedRelation(db, BOB, ACME, 'works_at', {
      properties: { is_current: true },
    });
    seedRelation(db, ALICE, TAG_VIP, 'tagged_with');
    service = new RelationshipNetworkService(makeDbAccess(db));
  });

  afterEach(() => {
    db.close();
    relSeq = 0;
  });

  describe('getEntityNetwork — bidirectional expansion (regression: one-way storage)', () => {
    it('expands a Company that is only ever a to_entity_id and finds its employees', async () => {
      const result = await service.getEntityNetwork(ACME, 1);

      expect(result.success).toBe(true);
      const graph = result.data!;
      const nodeIds = graph.nodes.map((n) => n.entity.id).sort();
      // Root + both employees reached via INCOMING works_at edges.
      expect(nodeIds).toEqual([ALICE, BOB, ACME].sort());
      expect(graph.metadata.totalNodes).toBe(3);
      // Edge orientation is preserved as stored: contact → company.
      const edges = graph.edges.map((e) => `${e.from}->${e.to}`).sort();
      expect(edges).toEqual([`${ALICE}->${ACME}`, `${BOB}->${ACME}`].sort());
    });

    it('expands a Tag node and reaches the tagged contact', async () => {
      const result = await service.getEntityNetwork(TAG_VIP, 1);

      const nodeIds = result.data!.nodes.map((n) => n.entity.id).sort();
      expect(nodeIds).toEqual([ALICE, TAG_VIP].sort());
      expect(result.data!.edges).toEqual([
        expect.objectContaining({
          from: ALICE,
          to: TAG_VIP,
          relationType: 'tagged_with',
        }),
      ]);
    });

    it('reaches a colleague two hops away through the shared company (depth 2)', async () => {
      const depth1 = await service.getEntityNetwork(ALICE, 1);
      const depth2 = await service.getEntityNetwork(ALICE, 2);

      const ids1 = depth1.data!.nodes.map((n) => n.entity.id);
      const ids2 = depth2.data!.nodes.map((n) => n.entity.id);
      // Bob is NOT reachable at depth 1 (Alice→Acme, Alice→VIP only)…
      expect(ids1.sort()).toEqual([ALICE, ACME, TAG_VIP].sort());
      // …but IS at depth 2 via Alice→Acme←Bob (incoming arm of the union).
      expect(ids2.sort()).toEqual([ALICE, ACME, TAG_VIP, BOB].sort());
      const bobNode = depth2.data!.nodes.find((n) => n.entity.id === BOB)!;
      expect(bobNode.depth).toBe(2);
      expect(bobNode.path).toEqual([ALICE, ACME, BOB]);
    });

    it('excludes soft-deleted relations (row-level is_current = 0) from traversal', async () => {
      seedRelation(db, CAROL, ACME, 'works_at', { isCurrent: 0 });

      const result = await service.getEntityNetwork(ACME, 1);

      const nodeIds = result.data!.nodes.map((n) => n.entity.id);
      expect(nodeIds).not.toContain(CAROL);
    });

    it('still traverses an ENDED employment whose properties.is_current is false (row is_current = 1)', async () => {
      // properties.is_current (employment currency) and the row-level
      // is_current column (soft delete) are DIFFERENT flags — an ended stint
      // is still part of the graph.
      seedRelation(db, CAROL, ACME, 'works_at', {
        properties: { is_current: false },
      });

      const result = await service.getEntityNetwork(ACME, 1);

      const nodeIds = result.data!.nodes.map((n) => n.entity.id);
      expect(nodeIds).toContain(CAROL);
      const carolEdge = result.data!.edges.find((e) => e.from === CAROL)!;
      // Edge currency is derived from the PROPERTY, not the row flag.
      expect(carolEdge.isCurrent).toBe(false);
    });

    it('excludes soft-deleted entities from traversal', async () => {
      db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(BOB);

      const result = await service.getEntityNetwork(ACME, 1);

      const nodeIds = result.data!.nodes.map((n) => n.entity.id);
      expect(nodeIds).not.toContain(BOB);
      expect(nodeIds).toContain(ALICE);
    });

    it('filters by relationTypes and entityTypes', async () => {
      const onlyWorksAt = await service.getEntityNetwork(ALICE, 1, {
        relationTypes: ['works_at'],
      });
      expect(onlyWorksAt.data!.nodes.map((n) => n.entity.id).sort()).toEqual(
        [ALICE, ACME].sort()
      );

      const onlyCompanies = await service.getEntityNetwork(ALICE, 1, {
        entityTypes: ['Company'],
      });
      // Entity-type filter applies to the final projection.
      expect(onlyCompanies.data!.nodes.map((n) => n.entity.id)).toEqual([ACME]);
    });

    it('returns a single-node graph at depth 0', async () => {
      const result = await service.getEntityNetwork(ALICE, 0);

      expect(result.data!.nodes).toHaveLength(1);
      expect(result.data!.nodes[0].entity.id).toBe(ALICE);
      expect(result.data!.edges).toEqual([]);
      expect(result.data!.metadata.totalEdges).toBe(0);
    });

    it('rejects malformed entity ids and out-of-range depths', async () => {
      const badId = await service.getEntityNetwork('not-a-uuid', 1);
      expect(badId.success).toBe(false);
      expect(badId.error).toContain('Invalid entity ID');

      const badDepth = await service.getEntityNetwork(ALICE, 6);
      expect(badDepth.success).toBe(false);
      expect(badDepth.error).toContain('Depth must be between 0 and 5');
    });

    it('fails for a soft-deleted root entity', async () => {
      db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(ALICE);
      const result = await service.getEntityNetwork(ALICE, 1);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Entity not found');
    });
  });

  describe('getNetwork (raw CTE subgraph)', () => {
    it('finds neighbours of a to-only Company with direction "both"', async () => {
      const result = await service.getNetwork({
        entity_id: ACME,
        depth: 1,
        direction: 'both',
      });

      expect(result.success).toBe(true);
      const { entities, relations } = result.data!;
      expect(entities.has(ALICE)).toBe(true);
      expect(entities.has(BOB)).toBe(true);
      expect(relations.map((r) => r.relation_type).sort()).toEqual([
        'works_at',
        'works_at',
      ]);
    });

    it('returns nothing beyond the root for a to-only node with direction "outgoing"', async () => {
      const result = await service.getNetwork({
        entity_id: ACME,
        depth: 1,
        direction: 'outgoing',
      });

      // Company has zero outgoing edges — only the root remains.
      expect(result.data!.relations).toEqual([]);
      expect(result.data!.entities).toEqual(new Set([ACME]));
    });

    it('honours the relation_types filter', async () => {
      const result = await service.getNetwork({
        entity_id: ALICE,
        depth: 1,
        direction: 'both',
        relation_types: ['tagged_with'],
      });

      expect(result.data!.relations).toHaveLength(1);
      expect(result.data!.relations[0].to_entity_id).toBe(TAG_VIP);
    });
  });

  describe('traverseRelations', () => {
    it('returns incoming-side entities for a Company (direction both)', async () => {
      const result = await service.traverseRelations(
        ACME,
        1,
        'works_at',
        'both'
      );

      expect(result.success).toBe(true);
      const ids = result.data!.map((e: any) => e.id).sort();
      expect(ids).toEqual([ALICE, BOB].sort());
    });

    it('returns nothing for a Company with direction outgoing', async () => {
      const result = await service.traverseRelations(
        ACME,
        1,
        'works_at',
        'outgoing'
      );
      expect(result.data).toEqual([]);
    });

    it('never walks the User → contact "I know them" marker (95.3)', async () => {
      const ME = '66666666-6666-4666-8666-666666666666';
      seedEntity(db, ME, 'User', 'Me');
      seedRelation(db, ME, ALICE, 'knows');
      seedRelation(db, ME, BOB, 'knows');
      seedRelation(db, BOB, ALICE, 'knows');

      const fromAlice = await service.traverseRelations(ALICE, 1, 'knows');
      expect(fromAlice.data!.map((e: any) => e.id)).toEqual([BOB]);

      const fromMe = await service.traverseRelations(ME, 1, undefined, 'both');
      expect(fromMe.data).toEqual([]);
    });

    it('filters by relation type', async () => {
      const tagsOnly = await service.traverseRelations(
        ALICE,
        1,
        'tagged_with',
        'both'
      );
      expect(tagsOnly.data!.map((e: any) => e.id)).toEqual([TAG_VIP]);
    });
  });

  describe('findPath', () => {
    it('finds a directed path along stored edge orientation', async () => {
      const result = await service.findPath(ALICE, ACME, 3);

      expect(result.success).toBe(true);
      expect(result.data!.length).toBeGreaterThanOrEqual(1);
      const path = result.data![0];
      expect(path).toHaveLength(1);
      expect(path[0].from_entity_id).toBe(ALICE);
      expect(path[0].to_entity_id).toBe(ACME);
    });

    it('returns no path when only reverse edges exist (documents outgoing-only BFS)', async () => {
      // findPath explores 'outgoing' only: Acme→Alice has no stored edge.
      const result = await service.findPath(ACME, ALICE, 3);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    describe('chunked yields (Story 70.4)', () => {
      const ROOT = 'fan-root';
      const TARGET = 'fan-target';

      /** ROOT → 150 children; with `withTarget`, every 20th child → TARGET. */
      function seedFan(withTarget: boolean): void {
        for (let i = 0; i < 150; i++) {
          const child = `fan-${String(i).padStart(3, '0')}`;
          seedRelation(db, ROOT, child, 'knows');
          if (withTarget && i % 20 === 0) {
            seedRelation(db, child, TARGET, 'knows');
          }
        }
      }

      beforeEach(() => {
        yields.count = 0;
        yields.real = true;
      });

      it('yields every 64 dequeued nodes', async () => {
        expect(FIND_PATH_YIELD_CHUNK_NODES).toBe(64);
        seedFan(false);
        // Unreachable target: the root and its 150 children are dequeued.
        await service.findPath(ROOT, 'nowhere', 3);
        expect(yields.count).toBe(Math.floor(151 / 64));
      });

      it('finds the same paths with and without yielding', async () => {
        seedFan(true);
        yields.real = false;
        const without = await service.findPath(ROOT, TARGET, 3);
        yields.real = true;
        const withYields = await service.findPath(ROOT, TARGET, 3);
        expect(without.data!.length).toBeGreaterThan(0);
        expect(withYields).toEqual(without);
      });
    });
  });
});
