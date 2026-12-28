/**
 * RelationGraphRepository — Story 95.3 "I know them" marker.
 *
 * The User → contact `knows` row is a private flag, not an edge of the
 * user's network: depth-1/2 networks, the recursive traversal and the
 * shortest path never walk it. Real in-memory SQLite.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { RelationGraphRepository } from '../../../../src/repositories/relation/RelationGraphRepository';
import type { DatabaseService } from '../../../../src/types/services';

describe('RelationGraphRepository — "I know them" marker', () => {
  let db: Database.Database;
  let repository: RelationGraphRepository;

  const createEntity = (id: string, type = 'Contact'): void => {
    db.prepare(
      `INSERT INTO entities (id, type, name, created_at, updated_at)
       VALUES (?, ?, ?, datetime('now'), datetime('now'))`
    ).run(id, type, id);
  };

  const createRelation = (
    id: string,
    fromId: string,
    toId: string,
    type: string
  ): void => {
    db.prepare(
      `INSERT INTO relations
        (id, from_entity_id, to_entity_id, relation_type, created_at, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(id, fromId, toId, type);
  };

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );
    `);
    const dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => db.transaction(fn)(),
    } as DatabaseService;
    repository = new RelationGraphRepository(dbService);

    // me marks a and b; a → b is the only real edge.
    createEntity('me', 'User');
    createEntity('a');
    createEntity('b');
    createRelation('r1', 'a', 'b', 'knows');
    createRelation('m1', 'me', 'a', 'knows');
    createRelation('m2', 'me', 'b', 'knows');
  });

  afterEach(() => {
    db.close();
  });

  it('getEntityNetwork depth 1 from the user returns nothing', async () => {
    expect(await repository.getEntityNetwork('me', 1)).toEqual([]);
  });

  it('getEntityNetwork depth 2 from the user never reaches a contact', async () => {
    expect(await repository.getEntityNetwork('me', 2)).toEqual([]);
  });

  it('getEntityNetwork keeps the real edge', async () => {
    const rows = await repository.getEntityNetwork('a', 1);
    expect(rows.map((r) => r.related_entity_id)).toEqual(['b']);
  });

  it('traverseFromEntity from the user walks no marker', async () => {
    expect(await repository.traverseFromEntity('me', undefined, 3)).toEqual([]);
    const fromA = await repository.traverseFromEntity('a', undefined, 3);
    expect(fromA.map((p) => p.relation.id)).toEqual(['r1']);
  });

  it('findShortestPath does not route through the user', async () => {
    expect(await repository.findShortestPath('me', 'b', 5)).toBeNull();
    const path = await repository.findShortestPath('a', 'b', 5);
    expect(path?.map((r) => r.id)).toEqual(['r1']);
  });
});
