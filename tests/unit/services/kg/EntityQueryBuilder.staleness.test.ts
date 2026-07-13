// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.3 — verification-staleness sort + filter on the LIVE query path
 * (`EntityQueryBuilder` over `entities`). Uses a real in-memory SQLite DB (like
 * EntityQueryBuilder.sort.test) so the emitted SQL is exercised end-to-end and
 * the EXPLAIN QUERY PLAN can be asserted against `idx_entities_last_verified`.
 */
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';

const NEVER = null;
const VERY_OLD = '2020-01-01T00:00:00Z';
const OLD = '2023-01-01T00:00:00Z';
const RECENT = '2025-06-01T00:00:00Z';
// Cutoff between OLD and RECENT — stale set = {VERY_OLD, OLD, NEVER}.
const CUTOFF = '2024-01-01T00:00:00Z';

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
    CREATE INDEX idx_entities_last_verified ON entities(last_verified_at);
  `);

  const insert = realDb.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, last_verified_at)
     VALUES (?, 'Contact', ?, '{}', 1, '2025-01-01T00:00:00Z', ?)`
  );
  insert.run('c-never', 'Zoe Never', NEVER);
  insert.run('c-veryold', 'Al VeryOld', VERY_OLD);
  insert.run('c-old', 'Mia Old', OLD);
  insert.run('c-recent', 'Bo Recent', RECENT);
  return realDb;
}

describe('EntityQueryBuilder — verification-staleness sort (Story 55.3)', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  beforeAll(() => {
    realDb = createDb();
    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => realDb.close());

  it('buildOrderClause emits the portable NULL-first CASE ordering (no NULLS FIRST, no direction)', () => {
    const clause = (builder as any).buildOrderClause({
      order_by: 'verification_staleness',
      order_direction: 'DESC', // direction must be IGNORED
    });
    expect(clause).toBe(
      'ORDER BY (CASE WHEN last_verified_at IS NULL THEN 0 ELSE 1 END), last_verified_at ASC, name ASC'
    );
    expect(clause).not.toMatch(/NULLS (FIRST|LAST)/i);
    expect(clause).not.toMatch(/\bDESC\b/);
  });

  it('orders stalest-first with never-verified (NULL) FIRST', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'verification_staleness' }
    );
    expect(result.success).toBe(true);
    const ids = result.data!.entities.map((e: any) => e.id);
    // Never-verified (NULL) first — most stale — then oldest verified first.
    expect(ids).toEqual(['c-never', 'c-veryold', 'c-old', 'c-recent']);
  });
});

describe('EntityQueryBuilder — verification-staleness filter (Story 55.3)', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  beforeAll(() => {
    realDb = createDb();
    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => realDb.close());

  it('buildWhereClause emits the parameterized (IS NULL OR < ?) predicate with the cutoff bound', () => {
    const { sql, params } = (builder as any).buildWhereClause({
      type: 'Contact',
      verification_stale: true,
      verification_stale_before: CUTOFF,
    });
    expect(sql).toContain('(last_verified_at IS NULL OR last_verified_at < ?)');
    // Cutoff is a bound param (not interpolated).
    expect(params).toContain(CUTOFF);
    expect(sql).not.toContain(CUTOFF);
  });

  it('returns only contacts unverified before the cutoff OR never-verified', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Contact',
      verification_stale: true,
      verification_stale_before: CUTOFF,
    });
    expect(result.success).toBe(true);
    const ids = result.data!.entities.map((e: any) => e.id).sort();
    expect(ids).toEqual(['c-never', 'c-old', 'c-veryold']);
    expect(ids).not.toContain('c-recent');
  });

  it('countEntities returns the filtered stale+never total (matches the dashboard tile meta.total)', async () => {
    // Seed = { fresh: c-recent, stale: c-veryold + c-old, never: c-never }.
    // The tile reads this count via meta.total, so the filter must count only
    // the STALE + NULL rows (never-verified included), not the fresh one.
    const result = await builder.countEntities({
      type: 'Contact',
      verification_stale: true,
      verification_stale_before: CUTOFF,
    });
    expect(result.success).toBe(true);
    // stale (VERY_OLD, OLD) + never (NULL) = 3; excludes the fresh RECENT row.
    expect(result.data).toBe(3);
  });

  it('EXPLAIN QUERY PLAN uses idx_entities_last_verified for the staleness filter', () => {
    const plan = realDb
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT * FROM entities
         WHERE is_current = 1 AND deleted_at IS NULL AND type = ?
           AND (last_verified_at IS NULL OR last_verified_at < ?)`
      )
      .all('Contact', CUTOFF) as Array<{ detail: string }>;
    const details = plan.map((r) => r.detail).join('\n');
    expect(details).toContain('idx_entities_last_verified');
  });
});
