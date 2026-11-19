// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.5 — interaction-recency sort on the LIVE query path
 * (`EntityQueryBuilder` over `entities`). Uses a real in-memory SQLite DB so the
 * emitted SQL is exercised end-to-end and the EXPLAIN QUERY PLAN can be asserted
 * against `idx_entities_last_interaction`.
 */
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';

const NEVER = null;
const OLD = '2026-01-01T00:00:00Z';
const MID = '2026-04-01T00:00:00Z';
const RECENT = '2026-07-01T00:00:00Z';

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
      last_interaction_at TEXT,
      last_interaction_type TEXT
    );
    CREATE INDEX idx_entities_last_interaction ON entities(last_interaction_at);
  `);

  const insert = realDb.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, last_interaction_at, last_interaction_type)
     VALUES (?, 'Contact', ?, '{}', 1, '2025-01-01T00:00:00Z', ?, ?)`
  );
  insert.run('c-recent', 'Bo Recent', RECENT, 'meeting');
  insert.run('c-mid', 'Mia Mid', MID, 'email');
  insert.run('c-old', 'Al Old', OLD, 'email');
  insert.run('c-never', 'Zoe Never', NEVER, NEVER);
  return realDb;
}

describe('EntityQueryBuilder — interaction-recency sort (Story 55.5)', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  beforeAll(() => {
    realDb = createDb();
    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => realDb.close());

  it('buildOrderClause emits the portable NULL-last CASE ordering (no NULLS LAST, DESC timestamp)', () => {
    for (const order_direction of [undefined, 'DESC', 'desc']) {
      const clause = (builder as any).buildOrderClause({
        order_by: 'last_interaction',
        order_direction,
      });
      expect(clause).toBe(
        'ORDER BY (CASE WHEN last_interaction_at IS NULL THEN 1 ELSE 0 END), last_interaction_at DESC, name ASC'
      );
      expect(clause).not.toMatch(/NULLS (FIRST|LAST)/i);
    }
  });

  it('an explicit ASC emits the exact reverse: never-interacted FIRST, ASC timestamp (DW-61)', () => {
    for (const order_direction of ['ASC', 'asc']) {
      const clause = (builder as any).buildOrderClause({
        order_by: 'last_interaction',
        order_direction,
      });
      expect(clause).toBe(
        'ORDER BY (CASE WHEN last_interaction_at IS NULL THEN 0 ELSE 1 END), last_interaction_at ASC, name ASC'
      );
    }
  });

  it('orders least-recent-first with never-interacted (NULL) FIRST when ASC is requested (DW-61)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'last_interaction', order_direction: 'ASC' }
    );
    expect(result.success).toBe(true);
    const ids = result.data!.entities.map((e: any) => e.id);
    expect(ids).toEqual(['c-never', 'c-old', 'c-mid', 'c-recent']);
  });

  it('orders most-recent-first with never-interacted (NULL) LAST', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'last_interaction' }
    );
    expect(result.success).toBe(true);
    const ids = result.data!.entities.map((e: any) => e.id);
    // Most-recent first, never-interacted (NULL) last.
    expect(ids).toEqual(['c-recent', 'c-mid', 'c-old', 'c-never']);
  });

  it('surfaces the raw last_interaction_* columns on the row (SELECT *)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'last_interaction' }
    );
    const top = result.data!.entities[0] as any;
    expect(top.last_interaction_at).toBe(RECENT);
    expect(top.last_interaction_type).toBe('meeting');
  });

  it('EXPLAIN QUERY PLAN uses idx_entities_last_interaction for the recency order (derived from the emitted clause)', () => {
    // Couple the EXPLAIN to what the builder ACTUALLY emits: extract the
    // timestamp ordering term from buildOrderClause's real output instead of
    // hand-writing it (a hand-written copy could silently drift from
    // production). Note: the CASE-prefixed NULL-partition in the full clause
    // forces a temp B-tree (SQLite can't drive an index off a CASE leading
    // term) — see the assertion below — but the index is what makes the
    // underlying timestamp ordering cheap; planning the extracted term proves
    // the migration index matches the column the builder really sorts on.
    const clause = (builder as any).buildOrderClause({
      order_by: 'last_interaction',
    }) as string;
    const match = /(\b\w*last_interaction\w*\b\s+DESC)/.exec(clause);
    expect(match).not.toBeNull(); // the clause must sort a last_interaction column DESC
    const plan = realDb
      .prepare(
        `EXPLAIN QUERY PLAN SELECT * FROM entities ORDER BY ${match![1]}`
      )
      .all() as Array<{ detail: string }>;
    expect(plan.map((r) => r.detail).join('\n')).toContain(
      'idx_entities_last_interaction'
    );
  });

  it('the FULL emitted clause needs a temp B-tree (documents the CASE NULL-partition cost)', () => {
    // Pin the known planner behavior for the complete clause so a future
    // improvement (or regression) in how the NULL partition is expressed
    // surfaces here instead of silently changing query cost.
    const clause = (builder as any).buildOrderClause({
      order_by: 'last_interaction',
    }) as string;
    const plan = realDb
      .prepare(`EXPLAIN QUERY PLAN SELECT * FROM entities ${clause}`)
      .all() as Array<{ detail: string }>;
    expect(plan.map((r) => r.detail).join('\n')).toContain(
      'USE TEMP B-TREE FOR ORDER BY'
    );
  });
});
