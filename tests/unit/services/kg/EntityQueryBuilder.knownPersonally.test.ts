// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.3 — the contacts-page "People I know" filter (`?known=1`) on the
 * live query path, on a real in-memory SQLite DB: an entity matches when a
 * current, undeleted `knows` relation from the `User` entity points at it.
 * Ended or deleted markers, and `knows` rows between two contacts, do not.
 */
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';

function createDb(): Database.Database {
  const realDb = new Database(':memory:');
  realDb.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      properties JSON,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      is_current INTEGER DEFAULT 1,
      created_by TEXT,
      updated_by TEXT,
      last_verified_at DATETIME
    );
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME
    );
  `);
  const insertEntity = realDb.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current)
     VALUES (?, ?, ?, '{}', 1)`
  );
  insertEntity.run('me', 'User', 'Me');
  insertEntity.run('c-marked', 'Contact', 'Ann Marked');
  insertEntity.run('c-ended', 'Contact', 'Bob Ended');
  insertEntity.run('c-plain', 'Contact', 'Cid Plain');
  insertEntity.run('c-deleted', 'Contact', 'Dee Deleted');
  insertEntity.run('c-peer', 'Contact', 'Eve Peer');

  const insertRel = realDb.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type,
       properties, is_current, deleted_at)
     VALUES (?, ?, ?, 'knows', '{}', ?, ?)`
  );
  insertRel.run('k-marked', 'me', 'c-marked', 1, null);
  insertRel.run('k-ended', 'me', 'c-ended', 0, null);
  insertRel.run('k-deleted', 'me', 'c-deleted', 1, '2026-12-01T00:00:00Z');
  // Contact → contact knows: a person relation, not the marker.
  insertRel.run('k-peer', 'c-plain', 'c-peer', 1, null);
  return realDb;
}

describe('EntityQueryBuilder — known_personally filter (Story 95.3)', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  beforeAll(() => {
    realDb = createDb();
    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => realDb.close());

  it('lists only the contact with a current User → contact knows row', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Contact',
      known_personally: true,
    });
    expect(result.success).toBe(true);
    expect(result.data!.entities.map((e: any) => e.id)).toEqual(['c-marked']);
  });

  it('countEntities returns the filtered total', async () => {
    const result = await builder.countEntities({
      type: 'Contact',
      known_personally: true,
    });
    expect(result).toMatchObject({ success: true, data: 1 });
  });

  it('known_personally false or absent leaves the list unfiltered', async () => {
    for (const filter of [
      { type: 'Contact' as const },
      { type: 'Contact' as const, known_personally: false },
    ]) {
      const result = await builder.countEntities(filter);
      expect(result.data).toBe(5);
    }
  });

  it('adds no bound parameter (no user id is needed)', () => {
    const { params } = (builder as any).buildWhereClause({
      type: 'Contact',
      known_personally: true,
    });
    expect(params).toEqual(['Contact']);
  });
});
