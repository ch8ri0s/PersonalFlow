// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260713050000-add-entities-last-interaction (Story 55.5).
 *
 * Verifies up() adds `last_interaction_at`/`last_interaction_type` to `entities`,
 * backfills each contact's MAX-`occurred_at` interaction (with that row's type)
 * from `contact_interactions`, leaves never-interacted contacts NULL, creates
 * `idx_entities_last_interaction`, and that down() reverses it all.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
// `up`/`down` are typed against `better-sqlite3-multiple-ciphers` (the app's
// encrypted driver). The in-memory test DB comes from the API-compatible
// `better-sqlite3`; cast the constructed handle once here.
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260713050000-add-entities-last-interaction';

type DatabaseInstance = BetterSqlite3Ciphers.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:') as unknown as DatabaseInstance;
  // Pre-migration `entities` (no last_interaction_* columns) + 55.4 table.
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      name TEXT
    );
    CREATE TABLE contact_interactions (
      id               TEXT PRIMARY KEY,
      contact_id       TEXT NOT NULL,
      source           TEXT NOT NULL,
      interaction_type TEXT NOT NULL,
      occurred_at      TEXT NOT NULL,
      source_ref       TEXT NOT NULL
    );
  `);
  return db;
}

function columnExists(db: DatabaseInstance, name: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(entities)`).all() as {
    name: string;
  }[];
  return rows.some((r) => r.name === name);
}

function indexExists(db: DatabaseInstance, name: string): boolean {
  const rows = db.prepare(`PRAGMA index_list(entities)`).all() as {
    name: string;
  }[];
  return rows.some((r) => r.name === name);
}

afterEach(() => vi.restoreAllMocks());

describe('Migration: 20260713050000-add-entities-last-interaction', () => {
  it('up() adds both columns and the index', async () => {
    const db = createTestDatabase();
    try {
      expect(columnExists(db, 'last_interaction_at')).toBe(false);
      expect(columnExists(db, 'last_interaction_type')).toBe(false);
      await up(db);
      expect(columnExists(db, 'last_interaction_at')).toBe(true);
      expect(columnExists(db, 'last_interaction_type')).toBe(true);
      expect(indexExists(db, 'idx_entities_last_interaction')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('backfills each contact with its MAX occurred_at row + that row type; never-interacted stays NULL', async () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        INSERT INTO entities (id, name) VALUES ('c1', 'Alice'), ('c2', 'Bob'), ('c3', 'Never');
      `);
      // c1: two rows — the meeting (Aug) is the MAX and must win over the email (Jun).
      db.exec(`
        INSERT INTO contact_interactions (id, contact_id, source, interaction_type, occurred_at, source_ref) VALUES
          ('i1', 'c1', 'gmail',    'email',   '2026-06-01T00:00:00.000Z', 'm1'),
          ('i2', 'c1', 'calendar', 'meeting', '2026-08-15T09:00:00.000Z', 'e1'),
          ('i3', 'c2', 'gmail',    'email',   '2026-07-01T00:00:00.000Z', 'm2');
      `);

      await up(db);

      const rows = db
        .prepare(
          'SELECT id, last_interaction_at, last_interaction_type FROM entities ORDER BY id'
        )
        .all() as Array<{
        id: string;
        last_interaction_at: string | null;
        last_interaction_type: string | null;
      }>;

      expect(rows).toEqual([
        {
          id: 'c1',
          last_interaction_at: '2026-08-15T09:00:00.000Z',
          last_interaction_type: 'meeting',
        },
        {
          id: 'c2',
          last_interaction_at: '2026-07-01T00:00:00.000Z',
          last_interaction_type: 'email',
        },
        { id: 'c3', last_interaction_at: null, last_interaction_type: null },
      ]);
    } finally {
      db.close();
    }
  });

  it('breaks exact-timestamp ties deterministically (source DESC, id DESC)', async () => {
    const db = createTestDatabase();
    try {
      db.exec(`INSERT INTO entities (id, name) VALUES ('c1', 'Tie');`);
      // Two interactions at the SAME occurred_at. Without a secondary key the
      // winner is non-deterministic; ORDER BY occurred_at DESC, source DESC,
      // id DESC picks 'gmail' ('g' > 'c') → 'email'.
      db.exec(`
        INSERT INTO contact_interactions (id, contact_id, source, interaction_type, occurred_at, source_ref) VALUES
          ('i1', 'c1', 'calendar', 'meeting', '2026-08-15T09:00:00.000Z', 'e1'),
          ('i2', 'c1', 'gmail',    'email',   '2026-08-15T09:00:00.000Z', 'm1');
      `);

      await up(db);

      const row = db
        .prepare(
          'SELECT last_interaction_at, last_interaction_type FROM entities WHERE id = ?'
        )
        .get('c1') as {
        last_interaction_at: string | null;
        last_interaction_type: string | null;
      };
      // The date+type stay atomic (single row-value subquery) — the winning
      // row's type accompanies its timestamp.
      expect(row).toEqual({
        last_interaction_at: '2026-08-15T09:00:00.000Z',
        last_interaction_type: 'email',
      });
    } finally {
      db.close();
    }
  });

  it('the index serves the interaction-recency order (EXPLAIN QUERY PLAN)', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      const plan = db
        .prepare(
          `EXPLAIN QUERY PLAN
           SELECT * FROM entities
           ORDER BY last_interaction_at DESC`
        )
        .all() as Array<{ detail: string }>;
      expect(plan.map((r) => r.detail).join('\n')).toContain(
        'idx_entities_last_interaction'
      );
    } finally {
      db.close();
    }
  });

  it('down() drops the index and both columns', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      await down(db);
      expect(indexExists(db, 'idx_entities_last_interaction')).toBe(false);
      expect(columnExists(db, 'last_interaction_at')).toBe(false);
      expect(columnExists(db, 'last_interaction_type')).toBe(false);
    } finally {
      db.close();
    }
  });
});
