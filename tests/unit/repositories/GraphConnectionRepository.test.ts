/**
 * Unit Tests: GraphConnectionRepository
 *
 * Verifies the degree-connection graph traversal CTEs after the migration
 * from direct `db.db.prepare` to BaseRepository's executeQuery /
 * executeQueryOne. Uses real in-memory SQLite.
 *
 * @group unit
 * @group repositories
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { GraphConnectionRepository } from '../../../src/repositories/GraphConnectionRepository';
import { DegreeConnectionHelper } from '../../../src/services/kg/search/helpers/DegreeConnectionHelper';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

interface RelationSeed {
  id: string;
  from: string;
  to: string;
  type?: string;
  isCurrent?: number;
}

describe('GraphConnectionRepository', () => {
  let db: Database.Database;
  let dbAccess: IDatabaseAccess;
  let repo: GraphConnectionRepository;

  beforeEach(() => {
    db = new Database(':memory:');

    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        -- The real schema's columns: no entity_type (Story 95.3).
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT NOT NULL DEFAULT '{}',
        is_current INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1
      );
    `);

    // Minimal IDatabaseAccess adapter over the real better-sqlite3 instance.
    dbAccess = {
      db,
      prepare: (sql: string) => db.prepare(sql),
      all: async <T>(sql: string, params: any[] = []): Promise<T[]> =>
        db.prepare(sql).all(...params) as T[],
      get: async (sql: string, params: any[] = []) =>
        db.prepare(sql).get(...params),
      run: async (sql: string, params: any[] = []) =>
        db.prepare(sql).run(...params),
      withTransaction: <T>(callback: () => T): T =>
        db.transaction(() => callback())(),
      beginTransaction: () => {},
      commit: () => {},
      commitTransaction: () => {},
      rollback: () => {},
      rollbackTransaction: () => {},
      isConnected: () => true,
      initialize: async () => {},
    };

    repo = new GraphConnectionRepository(dbAccess);
  });

  afterEach(() => {
    db.close();
  });

  // ---------------------------------------------------------------------------
  // Seeding helpers
  // ---------------------------------------------------------------------------

  function seedEntity(id: string, type = 'Contact', name = id): void {
    db.prepare(
      'INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, ?, 1)'
    ).run(id, type, name, JSON.stringify({ name }));
  }

  function seedRelation(r: RelationSeed): void {
    db.prepare(
      'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current) VALUES (?, ?, ?, ?, ?)'
    ).run(r.id, r.from, r.to, r.type ?? 'knows', r.isCurrent ?? 1);
  }

  /**
   * Seeds the canonical chain graph:
   *   A — B (1st), B — C (2nd), C — D (3rd)
   * Plus a back-edge A — B duplicate is avoided; a stray isolated node 'Z'.
   */
  function seedChain(): void {
    ['A', 'B', 'C', 'D', 'Z'].forEach((id) => seedEntity(id));
    seedRelation({ id: 'r_ab', from: 'A', to: 'B', type: 'knows' });
    seedRelation({ id: 'r_bc', from: 'B', to: 'C', type: 'works_with' });
    seedRelation({ id: 'r_cd', from: 'C', to: 'D', type: 'reports_to' });
  }

  // ---------------------------------------------------------------------------
  // getFirstDegreeCount
  // ---------------------------------------------------------------------------

  describe('getFirstDegreeCount', () => {
    it('counts N direct connections (bidirectional)', () => {
      seedEntity('A');
      ['B', 'C', 'D'].forEach((id, i) => {
        seedEntity(id);
        // mix directions to exercise the CASE WHEN bidirectional clause
        i % 2 === 0
          ? seedRelation({ id: `r${i}`, from: 'A', to: id })
          : seedRelation({ id: `r${i}`, from: id, to: 'A' });
      });

      expect(repo.getFirstDegreeCount('A')).toBe(3);
    });

    it('excludes soft-deleted (is_current = 0) relations', () => {
      seedEntity('A');
      seedEntity('B');
      seedEntity('C');
      seedRelation({ id: 'r1', from: 'A', to: 'B', isCurrent: 1 });
      seedRelation({ id: 'r2', from: 'A', to: 'C', isCurrent: 0 });

      expect(repo.getFirstDegreeCount('A')).toBe(1);
    });

    it('returns 0 for an entity with no relations (nullish path)', () => {
      seedEntity('Lonely');
      expect(repo.getFirstDegreeCount('Lonely')).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Second degree
  // ---------------------------------------------------------------------------

  describe('second degree', () => {
    it('counts second-degree targets and returns via metadata', () => {
      seedChain();

      expect(repo.getSecondDegreeConnectionsCount('A')).toBe(1);

      const result = repo.getSecondDegreeConnections('A', 10, 0);
      expect(result.total).toBe(1);
      expect(result.hasMore).toBe(false);
      expect(result.connections).toHaveLength(1);

      const conn = result.connections[0];
      expect(conn.entity.id).toBe('C');
      expect(conn.degree).toBe(2);
      expect(conn.viaEntities).toHaveLength(1);
      expect(conn.viaEntities[0].id).toBe('B');
      expect(conn.viaRelations).toEqual(['works_with']);
      // The real columns come through: `type` and `name`, not entity_type.
      expect(conn.entity).toMatchObject({ type: 'Contact', name: 'C' });
      expect(conn.viaEntities[0]).toMatchObject({ type: 'Contact', name: 'B' });
    });

    it('reports hasMore correctly when total exceeds offset+limit', () => {
      // A — B; B — C1, C2, C3 (three 2nd-degree targets)
      ['A', 'B', 'C1', 'C2', 'C3'].forEach((id) => seedEntity(id));
      seedRelation({ id: 'r_ab', from: 'A', to: 'B' });
      seedRelation({ id: 'r_bc1', from: 'B', to: 'C1' });
      seedRelation({ id: 'r_bc2', from: 'B', to: 'C2' });
      seedRelation({ id: 'r_bc3', from: 'B', to: 'C3' });

      expect(repo.getSecondDegreeConnectionsCount('A')).toBe(3);

      const page1 = repo.getSecondDegreeConnections('A', 2, 0);
      expect(page1.total).toBe(3);
      expect(page1.connections).toHaveLength(2);
      expect(page1.hasMore).toBe(true);

      const page2 = repo.getSecondDegreeConnections('A', 2, 2);
      expect(page2.total).toBe(3);
      expect(page2.connections).toHaveLength(1);
      expect(page2.hasMore).toBe(false);
    });

    it('excludes first-degree nodes from second-degree (back-edge)', () => {
      // Triangle A-B, B-C, C-A: C is 1st degree of A via C-A, so not 2nd.
      ['A', 'B', 'C'].forEach((id) => seedEntity(id));
      seedRelation({ id: 'r_ab', from: 'A', to: 'B' });
      seedRelation({ id: 'r_bc', from: 'B', to: 'C' });
      seedRelation({ id: 'r_ca', from: 'C', to: 'A' });

      expect(repo.getSecondDegreeConnectionsCount('A')).toBe(0);
      expect(repo.getSecondDegreeConnections('A', 10, 0).connections).toEqual(
        []
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Third degree
  // ---------------------------------------------------------------------------

  describe('third degree', () => {
    it('counts third-degree targets and returns ordered via chain', () => {
      seedChain();

      expect(repo.getThirdDegreeConnectionsCount('A')).toBe(1);

      const result = repo.getThirdDegreeConnections('A', 10, 0);
      expect(result.total).toBe(1);
      expect(result.hasMore).toBe(false);
      expect(result.connections).toHaveLength(1);

      const conn = result.connections[0];
      expect(conn.entity.id).toBe('D');
      expect(conn.degree).toBe(3);
      expect(conn.viaEntities.map((e) => e.id)).toEqual(['B', 'C']);
      expect(conn.viaRelations).toEqual(['works_with', 'reports_to']);
      expect(conn.entity).toMatchObject({ type: 'Contact', name: 'D' });
      expect(conn.viaEntities[0]).toMatchObject({ type: 'Contact', name: 'B' });
      expect(conn.viaEntities[1]).toMatchObject({ type: 'Contact', name: 'C' });
    });

    it('does not double-count a node reachable at both 2nd and 3rd degree', () => {
      // A-B, B-C, C-D, and B-D (so D is reachable at 2nd degree via B).
      // D must NOT appear in 3rd-degree (excluded by second_degree NOT IN).
      ['A', 'B', 'C', 'D'].forEach((id) => seedEntity(id));
      seedRelation({ id: 'r_ab', from: 'A', to: 'B' });
      seedRelation({ id: 'r_bc', from: 'B', to: 'C' });
      seedRelation({ id: 'r_cd', from: 'C', to: 'D' });
      seedRelation({ id: 'r_bd', from: 'B', to: 'D' });

      // D and C are both 2nd degree (via B).
      expect(repo.getSecondDegreeConnectionsCount('A')).toBe(2);
      // No node remains for 3rd degree.
      expect(repo.getThirdDegreeConnectionsCount('A')).toBe(0);
      expect(repo.getThirdDegreeConnections('A', 10, 0).connections).toEqual(
        []
      );
    });
  });

  // ---------------------------------------------------------------------------
  // getDegreeStats
  // ---------------------------------------------------------------------------

  describe('getDegreeStats', () => {
    it('aggregates degree1/2/3 to match the individual counts', () => {
      seedChain();

      const stats = repo.getDegreeStats('A');
      expect(stats).toEqual({
        degree1: repo.getFirstDegreeCount('A'),
        degree2: repo.getSecondDegreeCount('A'),
        degree3: repo.getThirdDegreeCount('A'),
      });
      expect(stats).toEqual({ degree1: 1, degree2: 1, degree3: 1 });
    });
  });

  // ---------------------------------------------------------------------------
  // Empty / zero paths (executeQueryOne null return + nullish coalescing)
  // ---------------------------------------------------------------------------

  describe('"I know them" marker (Story 95.3)', () => {
    function seedUserWithMarkers(): void {
      seedEntity('me', 'User', 'Me');
      seedEntity('me-email', 'Email');
      seedRelation({
        id: 'r_me_mail',
        from: 'me',
        to: 'me-email',
        type: 'has_email',
      });
      seedRelation({ id: 'k_a', from: 'me', to: 'A', type: 'knows' });
      seedRelation({ id: 'k_z', from: 'me', to: 'Z', type: 'knows' });
    }

    it('two marked contacts keep their unmarked stats and rows; the User never appears', () => {
      seedChain();
      const before = {
        stats: repo.getDegreeStats('A'),
        second: repo.getSecondDegreeConnections('A', 50, 0),
        third: repo.getThirdDegreeConnections('A', 50, 0),
        isolated: repo.getDegreeStats('Z'),
      };

      seedUserWithMarkers();

      const after = {
        stats: repo.getDegreeStats('A'),
        second: repo.getSecondDegreeConnections('A', 50, 0),
        third: repo.getThirdDegreeConnections('A', 50, 0),
        isolated: repo.getDegreeStats('Z'),
      };
      expect(after).toEqual(before);
      const ids = [
        ...after.second.connections,
        ...after.third.connections,
      ].flatMap((c) => [c.entity.id, ...c.viaEntities.map((v) => v.id)]);
      expect(ids).not.toContain('me');
      expect(ids).not.toContain('me-email');
      expect(ids).not.toContain('Z');
    });
  });

  describe('"I know them" on a neighbour (Story 95.3)', () => {
    it('marking the 1st- and 2nd-degree neighbours changes no count or row', () => {
      // A — B — C — D; the user marks B (A's neighbour) and C (the 3rd-degree leg).
      seedChain();
      const read = () => ({
        stats: repo.getDegreeStats('A'),
        second: repo.getSecondDegreeConnections('A', 50, 0),
        third: repo.getThirdDegreeConnections('A', 50, 0),
      });
      const before = read();

      seedEntity('me', 'User', 'Me');
      seedRelation({ id: 'k_b', from: 'me', to: 'B', type: 'knows' });
      seedRelation({ id: 'k_c', from: 'me', to: 'C', type: 'knows' });

      const after = read();
      expect(after).toEqual(before);
      const ids = [
        ...after.second.connections,
        ...after.third.connections,
      ].flatMap((c) => [c.entity.id, ...c.viaEntities.map((v) => v.id)]);
      expect(ids).not.toContain('me');
    });
  });

  describe('isolated entity', () => {
    it('returns zero counts and empty connections for a node with no edges', () => {
      seedEntity('Solo');

      expect(repo.getFirstDegreeCount('Solo')).toBe(0);
      expect(repo.getSecondDegreeCount('Solo')).toBe(0);
      expect(repo.getThirdDegreeCount('Solo')).toBe(0);
      expect(repo.getDegreeStats('Solo')).toEqual({
        degree1: 0,
        degree2: 0,
        degree3: 0,
      });
      expect(repo.getSecondDegreeConnections('Solo', 10, 0)).toEqual({
        connections: [],
        total: 0,
        hasMore: false,
      });
      expect(repo.getThirdDegreeConnections('Solo', 10, 0)).toEqual({
        connections: [],
        total: 0,
        hasMore: false,
      });
    });
  });

  // ---------------------------------------------------------------------------
  // Pagination edge: offset beyond total
  // ---------------------------------------------------------------------------

  describe('pagination beyond total', () => {
    it('returns [] with hasMore false when offset exceeds total', () => {
      seedChain();

      const result = repo.getSecondDegreeConnections('A', 10, 5);
      expect(result.total).toBe(1);
      expect(result.connections).toEqual([]);
      expect(result.hasMore).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // Read-only stubs
  // ---------------------------------------------------------------------------

  describe('read-only CRUD stubs', () => {
    it('throws for unsupported write operations', async () => {
      await expect(repo.create()).rejects.toThrow('read-only graph repository');
      await expect(repo.update()).rejects.toThrow('read-only graph repository');
      await expect(repo.delete()).rejects.toThrow('read-only graph repository');
    });
  });

  // ---------------------------------------------------------------------------
  // Deprecated shim re-export still resolves to the repository.
  // ---------------------------------------------------------------------------

  describe('DegreeConnectionHelper deprecated shim', () => {
    it('re-exports GraphConnectionRepository under the legacy name', () => {
      expect(DegreeConnectionHelper).toBe(GraphConnectionRepository);

      const viaShim = new DegreeConnectionHelper(dbAccess);
      seedChain();
      expect(viaShim.getDegreeStats('A')).toEqual({
        degree1: 1,
        degree2: 1,
        degree3: 1,
      });
    });
  });
});
