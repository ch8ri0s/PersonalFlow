// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.3 — verification-staleness sort + filter on the LIVE query path
 * (`EntityQueryBuilder` over `entities`). Uses a real in-memory SQLite DB (like
 * EntityQueryBuilder.sort.test) so the emitted SQL is exercised end-to-end and
 * the EXPLAIN QUERY PLAN can be asserted against `idx_entities_last_verified`.
 */
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
} from 'vitest';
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

  it('buildOrderClause emits the portable NULL-first CASE ordering (no NULLS FIRST, no DESC)', () => {
    for (const order_direction of [undefined, 'ASC', 'asc']) {
      const clause = (builder as any).buildOrderClause({
        order_by: 'verification_staleness',
        order_direction,
      });
      expect(clause).toBe(
        'ORDER BY (CASE WHEN last_verified_at IS NULL THEN 0 ELSE 1 END), last_verified_at ASC, name ASC'
      );
      expect(clause).not.toMatch(/NULLS (FIRST|LAST)/i);
      expect(clause).not.toMatch(/\bDESC\b/);
    }
  });

  it('an explicit DESC emits the exact reverse: never-verified LAST, DESC timestamp (DW-58)', () => {
    for (const order_direction of ['DESC', 'desc']) {
      const clause = (builder as any).buildOrderClause({
        order_by: 'verification_staleness',
        order_direction,
      });
      expect(clause).toBe(
        'ORDER BY (CASE WHEN last_verified_at IS NULL THEN 1 ELSE 0 END), last_verified_at DESC, name ASC'
      );
    }
  });

  it('orders most-recently-verified first with never-verified (NULL) LAST when DESC is requested (DW-58)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'verification_staleness', order_direction: 'DESC' }
    );
    expect(result.success).toBe(true);
    const ids = result.data!.entities.map((e: any) => e.id);
    expect(ids).toEqual(['c-recent', 'c-old', 'c-veryold', 'c-never']);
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

  it('EXPLAIN QUERY PLAN uses idx_entities_last_verified for the BUILDER-emitted staleness filter', () => {
    // EXPLAIN the SQL the builder actually emits (not a hand-written copy that
    // could drift from production): capture buildWhereClause's output and plan
    // exactly that query.
    const { sql, params } = (builder as any).buildWhereClause({
      type: 'Contact',
      verification_stale: true,
      verification_stale_before: CUTOFF,
    });
    const plan = realDb
      .prepare(`EXPLAIN QUERY PLAN SELECT * FROM entities ${sql}`)
      .all(...params) as Array<{ detail: string }>;
    const details = plan.map((r) => r.detail).join('\n');
    expect(details).toContain('idx_entities_last_verified');
  });
});

describe('EntityQueryBuilder — default staleness cutoff (frozen clock) + strict-< boundary', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  // Frozen "now"; default cutoff = now minus 6 months = 2026-01-12T00:00Z.
  const FROZEN_NOW = new Date('2026-07-12T00:00:00.000Z');

  // Freeze per-test (not beforeAll): the shared afterEach hooks reset timer
  // state between tests, which would silently unfreeze a beforeAll clock.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FROZEN_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeAll(() => {
    realDb = createDb();
    const insert = realDb.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at, last_verified_at)
       VALUES (?, 'Contact', ?, '{}', 1, '2025-01-01T00:00:00Z', ?)`
    );
    // 5 months ago — inside the window, NOT stale.
    insert.run('c-5mo', 'Fay Five', '2026-02-12T00:00:00.000Z');
    // 7 months ago — past the window, stale.
    insert.run('c-7mo', 'Sam Seven', '2025-12-12T00:00:00.000Z');
    // EXACTLY 6 months ago (== cutoff instant) — strict < means NOT stale.
    insert.run('c-exact', 'Eve Exact', '2026-01-12T00:00:00.000Z');

    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => {
    realDb.close();
  });

  it('with only verification_stale:true, defaults the cutoff to stalenessCutoffIso(now)', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Contact',
      verification_stale: true,
      // NO verification_stale_before — the ?? stalenessCutoffIso(new Date())
      // default is the code under test.
    });
    expect(result.success).toBe(true);
    const ids = result.data!.entities.map((e: any) => e.id).sort();
    // Stale = base-seed rows before 2026-01-12 (NULL, 2020, 2023, 2025-06)
    // plus the 7-months row. The 5-months row and the EXACTLY-6-months row
    // (== cutoff instant, strict <) are NOT stale.
    expect(ids).toEqual([
      'c-7mo',
      'c-never',
      'c-old',
      'c-recent',
      'c-veryold',
    ]);
    expect(ids).not.toContain('c-5mo');
    expect(ids).not.toContain('c-exact');
  });

  it('binds the frozen-clock default cutoff as a parameter', () => {
    const { sql, params } = (builder as any).buildWhereClause({
      type: 'Contact',
      verification_stale: true,
    });
    expect(sql).toContain('(last_verified_at IS NULL OR last_verified_at < ?)');
    expect(params).toContain('2026-01-12T00:00:00.000Z');
  });
});

describe('EntityQueryBuilder — staleness sort name-ASC tiebreak (Story 55.3)', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  beforeAll(() => {
    realDb = createDb();
    // Two MORE never-verified contacts, inserted in reverse-name order so
    // SQLite row order alone would NOT produce name-ASC.
    const insert = realDb.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at, last_verified_at)
       VALUES (?, 'Contact', ?, '{}', 1, '2025-01-01T00:00:00Z', NULL)`
    );
    insert.run('c-never-y', 'Yara Never');
    insert.run('c-never-a', 'Abe Never');
    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => realDb.close());

  it('orders equal-staleness (never-verified NULL) contacts by name ASC', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'verification_staleness' }
    );
    expect(result.success).toBe(true);
    const ids = result.data!.entities.map((e: any) => e.id);
    // NULL partition first, name-ASC within it: Abe < Yara < Zoe (base seed).
    expect(ids.slice(0, 3)).toEqual(['c-never-a', 'c-never-y', 'c-never']);
    // Then the verified rows, oldest first.
    expect(ids.slice(3)).toEqual(['c-veryold', 'c-old', 'c-recent']);
  });
});
