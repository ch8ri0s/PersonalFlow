// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 AC-014 — relationship-strength sort on the LIVE query path
 * (`EntityQueryBuilder`). Real in-memory SQLite.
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
      id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT NOT NULL,
      properties JSON, confidence REAL DEFAULT 1.0, source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME, is_current INTEGER DEFAULT 1,
      created_by TEXT, updated_by TEXT
    );
    CREATE TABLE relationship_scores (
      contact_id TEXT PRIMARY KEY, score INTEGER NOT NULL
    );
    CREATE INDEX idx_relationship_scores_score ON relationship_scores(score DESC);
  `);
  const ins = realDb.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current)
     VALUES (?, 'Contact', ?, '{}', 1)`
  );
  ins.run('c-high', 'Bo High');
  ins.run('c-low', 'Al Low');
  ins.run('c-tie-b', 'Zed Tie');
  ins.run('c-tie-a', 'Amy Tie');
  ins.run('c-none-b', 'Zoe Unscored');
  ins.run('c-none-a', 'Abe Unscored');
  const score = realDb.prepare(
    `INSERT INTO relationship_scores (contact_id, score) VALUES (?, ?)`
  );
  score.run('c-high', 90);
  score.run('c-low', 10);
  score.run('c-tie-b', 50);
  score.run('c-tie-a', 50);
  return realDb;
}

describe('EntityQueryBuilder — strength sort (Story 11.2)', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  beforeAll(() => {
    realDb = createDb();
    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });
  afterAll(() => realDb.close());

  it('accepts `strength` as an order key (not silently dropped)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'strength' as any }
    );
    expect(result.success).toBe(true);
    expect(result.data!.entities[0].id).toBe('c-high');
  });

  it('orders strongest first, ties by name, unscored contacts last (by name)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'strength' as any, order_direction: 'ASC' } // direction ignored
    );
    expect(result.data!.entities.map((e: any) => e.id)).toEqual([
      'c-high',
      'c-tie-a',
      'c-tie-b',
      'c-low',
      'c-none-a',
      'c-none-b',
    ]);
  });

  it('emits the correlated-subquery ordering, never a join that could drop rows', () => {
    const clause = (builder as any).buildOrderClause({ order_by: 'strength' });
    expect(clause).toContain('relationship_scores');
    expect(clause).not.toMatch(/JOIN/i);
    expect(clause).not.toMatch(/NULLS (FIRST|LAST)/i);
  });

  it('uses the score index for the correlated lookup (PK seek)', () => {
    const clause: string = (builder as any).buildOrderClause({
      order_by: 'strength',
    });
    const plan = realDb
      .prepare(`EXPLAIN QUERY PLAN SELECT * FROM entities ${clause}`)
      .all() as { detail: string }[];
    expect(plan.some((p) => /relationship_scores/.test(p.detail))).toBe(true);
  });
});
