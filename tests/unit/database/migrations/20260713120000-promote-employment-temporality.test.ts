/**
 * Migration Test: 20260713120000-promote-employment-temporality
 *
 * Story 56.1 (Epic 56 "Queryable Career History"): verifies the migration that
 * (a) drops the two dead temporal columns `entities.valid_from` /
 * `relations.valid_from`, (b) keeps the live `valid_to` columns, and (c) adds
 * the VIRTUAL generated `employment_start_date` / `employment_end_date` columns
 * plus the partial range index that Story 56.2's `asOf(date)` queries depend on
 * (AC5 / NFR-AR5 — the load-bearing EXPLAIN QUERY PLAN assertion lives here).
 *
 * Uses the same real-better-sqlite3 + KG_SCHEMA harness as the other migration
 * tests. KG_SCHEMA still carries `valid_from`, so the column-drop path is
 * genuinely exercised.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3MultipleCiphers from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260713120000-promote-employment-temporality';
import { KG_SCHEMA } from '../../../setup/testSchema';

// The migration is typed for the encrypted driver (better-sqlite3-multiple-ciphers);
// tests use the API-identical unencrypted better-sqlite3. Type the test db as the
// encrypted driver (superset API) and cast once at creation so up()/down() accept it.
type DatabaseInstance = BetterSqlite3MultipleCiphers.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:') as unknown as DatabaseInstance;
  db.pragma('foreign_keys = ON');
  db.exec(KG_SCHEMA);
  // The temporal index the drop must remove first (KG_SCHEMA omits it).
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_entities_temporal ON entities(valid_from, valid_to) WHERE is_current = 1;'
  );
  return db;
}

/** table_xinfo also lists VIRTUAL generated columns (hidden = 2). */
function columnExists(
  db: DatabaseInstance,
  table: string,
  column: string
): boolean {
  const cols = db.pragma(`table_xinfo(${table})`) as Array<{ name: string }>;
  return cols.some((c) => c.name === column);
}

function indexExists(db: DatabaseInstance, name: string): boolean {
  return !!db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(name);
}

function insertEntity(
  db: DatabaseInstance,
  id: string,
  type = 'Contact'
): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, '{}', 1)`
  ).run(id, type, `e-${id}`);
}

interface WorksAtOpts {
  id?: string;
  from: string;
  to: string;
  properties: Record<string, unknown>;
  relationType?: string;
  deletedAt?: string | null;
}

function insertRelation(db: DatabaseInstance, opts: WorksAtOpts): string {
  const id = opts.id ?? randomUUID();
  db.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, deleted_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  ).run(
    id,
    opts.from,
    opts.to,
    opts.relationType ?? 'works_at',
    JSON.stringify(opts.properties),
    opts.deletedAt ?? null
  );
  return id;
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260713120000-promote-employment-temporality', () => {
  describe('up() — dead column drops', () => {
    it('drops entities.valid_from and relations.valid_from', () => {
      const db = createTestDatabase();
      try {
        expect(columnExists(db, 'entities', 'valid_from')).toBe(true);
        expect(columnExists(db, 'relations', 'valid_from')).toBe(true);

        up(db);

        expect(columnExists(db, 'entities', 'valid_from')).toBe(false);
        expect(columnExists(db, 'relations', 'valid_from')).toBe(false);
      } finally {
        db.close();
      }
    });

    it('keeps the live valid_to columns (entities.valid_to is written on soft-delete)', () => {
      const db = createTestDatabase();
      try {
        up(db);
        expect(columnExists(db, 'entities', 'valid_to')).toBe(true);
        expect(columnExists(db, 'relations', 'valid_to')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('removes idx_entities_temporal (keyed on the dropped column)', () => {
      const db = createTestDatabase();
      try {
        expect(indexExists(db, 'idx_entities_temporal')).toBe(true);
        up(db);
        expect(indexExists(db, 'idx_entities_temporal')).toBe(false);
      } finally {
        db.close();
      }
    });
  });

  describe('up() — indexed employment representation', () => {
    it('adds the VIRTUAL generated employment date columns + partial index', () => {
      const db = createTestDatabase();
      try {
        up(db);
        expect(columnExists(db, 'relations', 'employment_start_date')).toBe(
          true
        );
        expect(columnExists(db, 'relations', 'employment_end_date')).toBe(true);
        expect(indexExists(db, 'idx_relations_employment_dates')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('derives dates from properties.start_date / end_date (CompanyRelationManager vocabulary)', () => {
      const db = createTestDatabase();
      try {
        insertEntity(db, 'jane');
        insertEntity(db, 'acme', 'Company');
        const relId = insertRelation(db, {
          from: 'jane',
          to: 'acme',
          properties: { start_date: '2020-01-01', end_date: '2022-06-30' },
        });

        up(db);

        const row = db
          .prepare(
            `SELECT employment_start_date AS s, employment_end_date AS e FROM relations WHERE id = ?`
          )
          .get(relId) as { s: string; e: string };
        expect(row.s).toBe('2020-01-01');
        expect(row.e).toBe('2022-06-30');
      } finally {
        db.close();
      }
    });

    it('falls back to properties.valid_from for LinkedIn-captured jobs', () => {
      const db = createTestDatabase();
      try {
        insertEntity(db, 'bob');
        insertEntity(db, 'globex', 'Company');
        const relId = insertRelation(db, {
          from: 'bob',
          to: 'globex',
          // LinkedIn-capture path writes properties.valid_from, not start_date.
          properties: { valid_from: '2019-03-01', is_current: true },
        });

        up(db);

        const row = db
          .prepare(
            `SELECT employment_start_date AS s FROM relations WHERE id = ?`
          )
          .get(relId) as { s: string };
        expect(row.s).toBe('2019-03-01');
      } finally {
        db.close();
      }
    });

    it('leaves non-works_at relations NULL (partial index stays employment-only)', () => {
      const db = createTestDatabase();
      try {
        insertEntity(db, 'jane');
        insertEntity(db, 'note1', 'Note');
        const relId = insertRelation(db, {
          from: 'jane',
          to: 'note1',
          relationType: 'has_note',
          properties: { start_date: '2020-01-01' },
        });

        up(db);

        const row = db
          .prepare(
            `SELECT employment_start_date AS s FROM relations WHERE id = ?`
          )
          .get(relId) as { s: string | null };
        expect(row.s).toBeNull();
      } finally {
        db.close();
      }
    });

    it('AC5/NFR-AR5: the asOf range predicate uses idx_relations_employment_dates, not a scan', () => {
      const db = createTestDatabase();
      try {
        up(db);

        const plan = db
          .prepare(
            `EXPLAIN QUERY PLAN
             SELECT id FROM relations
             WHERE relation_type = 'works_at' AND deleted_at IS NULL
               AND employment_start_date <= ?
               AND (employment_end_date IS NULL OR employment_end_date >= ?)`
          )
          .all('2024-01-01', '2024-01-01') as Array<{ detail: string }>;

        const detail = plan.map((p) => p.detail).join(' | ');
        expect(detail).toContain('idx_relations_employment_dates');
        expect(detail).not.toMatch(/SCAN relations(?! USING)/);
      } finally {
        db.close();
      }
    });
  });

  describe('up() — idempotency', () => {
    it('running up() twice is a no-op the second time', () => {
      const db = createTestDatabase();
      try {
        up(db);
        expect(() => up(db)).not.toThrow();
        expect(columnExists(db, 'relations', 'employment_start_date')).toBe(
          true
        );
        expect(columnExists(db, 'entities', 'valid_from')).toBe(false);
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('restores valid_from + idx_entities_temporal and removes the employment columns/index', () => {
      const db = createTestDatabase();
      try {
        up(db);
        down(db);

        expect(columnExists(db, 'entities', 'valid_from')).toBe(true);
        expect(columnExists(db, 'relations', 'valid_from')).toBe(true);
        expect(indexExists(db, 'idx_entities_temporal')).toBe(true);
        expect(columnExists(db, 'relations', 'employment_start_date')).toBe(
          false
        );
        expect(columnExists(db, 'relations', 'employment_end_date')).toBe(
          false
        );
        expect(indexExists(db, 'idx_relations_employment_dates')).toBe(false);
      } finally {
        db.close();
      }
    });

    it('up() after down() round-trips cleanly', () => {
      const db = createTestDatabase();
      try {
        up(db);
        down(db);
        expect(() => up(db)).not.toThrow();
        expect(columnExists(db, 'relations', 'employment_start_date')).toBe(
          true
        );
      } finally {
        db.close();
      }
    });
  });
});
