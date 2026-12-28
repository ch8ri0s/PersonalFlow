// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationQueryRepository.getGraphEdgesForEntities — real in-memory SQLite.
 *
 * Lean edge-list query for the "show all" relationship graph view. Replaces
 * the previous `relationDirectClient.query({})` "load the entire relations
 * table" pattern: scoped to given entity ids (either direction), projected
 * to only the fields the graph renderer consumes (id, endpoints, type,
 * properties), is_current filtered in SQL, capped, and de-duplicated across
 * IN-clause chunks.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { RelationQueryRepository } from '../../../../src/repositories/relation/RelationQueryRepository';
import type { DatabaseService } from '../../../../src/types/services';

describe('RelationQueryRepository.getGraphEdgesForEntities', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repo: RelationQueryRepository;

  const seedRelation = (r: {
    id: string;
    from: string;
    to: string;
    type?: string;
    properties?: Record<string, unknown>;
    is_current?: number;
  }): void => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, confidence, source, is_current, created_at, updated_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, 1.0, 'manual', ?, ?, ?, '', '')`
    ).run(
      r.id,
      r.from,
      r.to,
      r.type ?? 'works_at',
      JSON.stringify(r.properties ?? {}),
      r.is_current ?? 1,
      now,
      now
    );
  };

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL);
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(cb: () => T): T => db.transaction(() => cb())(),
    } as DatabaseService;

    repo = new RelationQueryRepository(dbService);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // already closed
    }
  });

  it('returns an empty array for an empty entity id list', () => {
    expect(repo.getGraphEdgesForEntities([])).toEqual([]);
  });

  it('returns edges touching the given entity ids in either direction', () => {
    seedRelation({ id: 'out', from: 'A', to: 'X' });
    seedRelation({ id: 'in', from: 'Y', to: 'A' });
    seedRelation({ id: 'unrelated', from: 'P', to: 'Q' });

    const result = repo.getGraphEdgesForEntities(['A']);

    expect(result.map((e) => e.id).sort()).toEqual(['in', 'out']);
  });

  it('excludes soft-deleted relations (is_current = 0)', () => {
    seedRelation({ id: 'active', from: 'A', to: 'B', is_current: 1 });
    seedRelation({ id: 'deleted', from: 'A', to: 'C', is_current: 0 });

    const result = repo.getGraphEdgesForEntities(['A']);

    expect(result.map((e) => e.id)).toEqual(['active']);
  });

  it('projects only id/endpoints/type/properties (no confidence/source/timestamps)', () => {
    seedRelation({
      id: 'rel-1',
      from: 'A',
      to: 'B',
      type: 'works_at',
      properties: { job_title: 'Engineer', strength: 0.8 },
    });

    const [edge] = repo.getGraphEdgesForEntities(['A']);

    expect(edge).toEqual({
      id: 'rel-1',
      from_entity_id: 'A',
      to_entity_id: 'B',
      relation_type: 'works_at',
      properties: { job_title: 'Engineer', strength: 0.8 },
    });
    expect(edge).not.toHaveProperty('confidence');
    expect(edge).not.toHaveProperty('source');
    expect(edge).not.toHaveProperty('created_at');
  });

  it('de-duplicates a relation whose two endpoints land in different id chunks', () => {
    // Force two chunks (chunk size is 499) so the same relation could be
    // matched by both the "from" chunk and the "to" chunk.
    const manyIds = Array.from({ length: 600 }, (_, i) => `filler-${i}`);
    seedRelation({ id: 'cross-chunk', from: manyIds[0], to: manyIds[599] });

    const result = repo.getGraphEdgesForEntities(manyIds);

    expect(result.filter((e) => e.id === 'cross-chunk')).toHaveLength(1);
  });

  it('caps the result count at the given limit', () => {
    for (let i = 0; i < 10; i++) {
      seedRelation({ id: `r${i}`, from: 'A', to: `T${i}` });
    }

    const result = repo.getGraphEdgesForEntities(['A'], 3);

    expect(result).toHaveLength(3);
  });

  it('applies the default cap when no limit is provided', () => {
    expect(RelationQueryRepository.GRAPH_EDGE_DEFAULT_LIMIT).toBeGreaterThan(0);

    for (let i = 0; i < 5; i++) {
      seedRelation({ id: `r${i}`, from: 'A', to: `T${i}` });
    }

    const result = repo.getGraphEdgesForEntities(['A']);

    expect(result).toHaveLength(5);
  });

  it('returns an empty array when the limit is zero or negative', () => {
    seedRelation({ id: 'r', from: 'A', to: 'B' });

    expect(repo.getGraphEdgesForEntities(['A'], 0)).toEqual([]);
    expect(repo.getGraphEdgesForEntities(['A'], -1)).toEqual([]);
  });

  it('returns an empty array for unknown entity ids', () => {
    seedRelation({ id: 'r', from: 'A', to: 'B' });

    expect(repo.getGraphEdgesForEntities(['UNKNOWN'])).toEqual([]);
  });
});
