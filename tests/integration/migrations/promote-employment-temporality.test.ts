// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: Story 56.1 "promote employment temporality" migration
 * (ADR-015). Verifies:
 *  - dead columns (entities.valid_from, relations.valid_from) are dropped
 *  - LIVE columns (entities.valid_to, relations.valid_to/is_current) survive
 *  - VIRTUAL generated works_at_* columns derive from properties JSON (fresh + seeded)
 *  - the partial range index is used by the asOf-style predicate (AC5 — the
 *    load-bearing test Story 56.2 depends on), NOT a json_extract scan
 *  - down() restores the prior schema
 *
 * Uses the real migration chain (core → is_current → this migration) rather than
 * hand-rolled CREATE TABLE, so the test can't mask a missing prod migration.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

import * as core from '../../../src/database/migrations/20251001000000-create-kg-core-tables';
import * as isCurrent from '../../../src/database/migrations/20251004000000-add-missing-is-current-column';
import * as promote from '../../../src/database/migrations/20260712000000-promote-employment-temporality';

const INDEX_NAME = 'idx_relations_employment_dates';

function columns(db: BetterSqlite3.Database, table: string): string[] {
  const xcols = db.pragma(`table_xinfo(${table})`) as Array<{ name: string }>;
  return xcols.map((c) => c.name);
}

function indexExists(db: BetterSqlite3.Database, name: string): boolean {
  return !!db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(name);
}

async function baseSchema(): Promise<BetterSqlite3.Database> {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  await core.up(db);
  await isCurrent.up(db);
  return db;
}

function insertWorksAt(
  db: BetterSqlite3.Database,
  id: string,
  startDate: string | null,
  endDate: string | null
): void {
  db.prepare(
    `INSERT INTO entities (id, type, name) VALUES (?, 'Contact', 'C')
     ON CONFLICT(id) DO NOTHING`
  ).run(`c-${id}`);
  db.prepare(
    `INSERT INTO entities (id, type, name) VALUES (?, 'Company', 'Co')
     ON CONFLICT(id) DO NOTHING`
  ).run(`co-${id}`);
  const props = JSON.stringify({
    title: 'Engineer',
    start_date: startDate,
    end_date: endDate,
    is_current: endDate === null,
  });
  db.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
     VALUES (?, ?, ?, 'works_at', ?)`
  ).run(id, `c-${id}`, `co-${id}`, props);
}

describe('promote-employment-temporality migration', () => {
  let db: BetterSqlite3.Database;

  beforeEach(async () => {
    db = await baseSchema();
  });

  afterEach(() => {
    db?.close();
  });

  it('drops the two dead columns and keeps the LIVE temporal columns', async () => {
    expect(columns(db, 'entities')).toContain('valid_from');
    expect(columns(db, 'relations')).toContain('valid_from');

    await promote.up(db);

    expect(columns(db, 'entities')).not.toContain('valid_from');
    expect(columns(db, 'relations')).not.toContain('valid_from');
    // LIVE columns survive
    expect(columns(db, 'entities')).toContain('valid_to');
    expect(columns(db, 'relations')).toContain('valid_to');
    expect(columns(db, 'relations')).toContain('is_current');
    // orphaned temporal index gone
    expect(indexExists(db, 'idx_entities_temporal')).toBe(false);
  });

  it('adds VIRTUAL generated works_at_* columns + the partial range index', async () => {
    await promote.up(db);
    expect(columns(db, 'relations')).toContain('works_at_start_date');
    expect(columns(db, 'relations')).toContain('works_at_end_date');
    expect(indexExists(db, INDEX_NAME)).toBe(true);
  });

  it('generated columns derive from properties JSON written AFTER the migration (AC6)', async () => {
    await promote.up(db);
    insertWorksAt(db, 'r1', '2024-01-01', null);

    const row = db
      .prepare(
        `SELECT works_at_start_date AS s, works_at_end_date AS e FROM relations WHERE id = 'r1'`
      )
      .get() as { s: string | null; e: string | null };
    expect(row.s).toBe('2024-01-01');
    expect(row.e).toBeNull();
  });

  it('backfills existing JSON dates into the generated columns with zero loss (AC4)', async () => {
    // Seed BEFORE the migration — generated columns must self-populate on ALTER.
    insertWorksAt(db, 'r-old-1', '2020-03-01', '2022-06-30');
    insertWorksAt(db, 'r-old-2', '2023-01-15', null);
    insertWorksAt(db, 'r-old-3', null, null); // no dates

    const before = db
      .prepare(
        `SELECT COUNT(*) AS n FROM relations
         WHERE relation_type='works_at' AND json_extract(properties,'$.start_date') IS NOT NULL`
      )
      .get() as { n: number };

    await promote.up(db);

    const after = db
      .prepare(
        `SELECT COUNT(*) AS n FROM relations
         WHERE relation_type='works_at' AND works_at_start_date IS NOT NULL`
      )
      .get() as { n: number };

    // Row-count assertion: start_date-bearing rows before == indexed-non-null after.
    expect(after.n).toBe(before.n);
    expect(after.n).toBe(2);

    const r1 = db
      .prepare(
        `SELECT works_at_start_date AS s, works_at_end_date AS e FROM relations WHERE id='r-old-1'`
      )
      .get() as { s: string; e: string };
    expect(r1.s).toBe('2020-03-01');
    expect(r1.e).toBe('2022-06-30');
  });

  it('AC5: the employment date-range predicate is index-backed, not a json_extract scan', async () => {
    await promote.up(db);
    // Seed a spread of start dates so a selective range is worth an index seek.
    for (let i = 0; i < 200; i++) {
      const year = 2000 + (i % 40);
      insertWorksAt(db, `r${i}`, `${year}-01-01`, null);
    }
    db.exec('ANALYZE relations');

    // A point-in-time / bounded-window query (the shape Story 56.2's asOf(date)
    // range scan takes) must hit the new index on works_at_start_date rather
    // than scan every row and json_extract per row. Window is ~1 year of the 40
    // seeded (≈5 of 200 rows) so the range is selective enough that the planner
    // robustly prefers the index seek over a full scan, not a borderline call.
    const plan = db
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT id FROM relations
         WHERE relation_type='works_at'
           AND deleted_at IS NULL
           AND works_at_start_date >= ?
           AND works_at_start_date <= ?`
      )
      .all('2035-01-01', '2035-12-31') as Array<{ detail: string }>;

    const detail = plan.map((p) => p.detail).join(' | ');
    // Must use the new partial index on the generated column...
    expect(detail).toMatch(new RegExp(`USING INDEX ${INDEX_NAME}`));
    // ...and must NOT fall back to a json_extract full scan.
    expect(detail).not.toMatch(/json_extract/);
  });

  it('down() restores the prior schema (reversible)', async () => {
    await promote.up(db);
    await promote.down(db);

    // Dead columns re-added
    expect(columns(db, 'entities')).toContain('valid_from');
    expect(columns(db, 'relations')).toContain('valid_from');
    // Generated columns + index removed
    expect(columns(db, 'relations')).not.toContain('works_at_start_date');
    expect(columns(db, 'relations')).not.toContain('works_at_end_date');
    expect(indexExists(db, INDEX_NAME)).toBe(false);
    // Temporal index recreated
    expect(indexExists(db, 'idx_entities_temporal')).toBe(true);
  });

  it('up() is idempotent (re-running does not throw)', async () => {
    await promote.up(db);
    await expect(promote.up(db)).resolves.not.toThrow();
    expect(columns(db, 'relations')).toContain('works_at_start_date');
  });
});
