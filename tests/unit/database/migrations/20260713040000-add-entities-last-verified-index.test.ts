// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260713040000-add-entities-last-verified-index (Story 55.3).
 * Verifies the `idx_entities_last_verified` index on `entities(last_verified_at)`
 * is created by up(), used by the staleness range filter, and dropped by down().
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
// `up`/`down` are typed against `better-sqlite3-multiple-ciphers` (the app's
// encrypted driver). The in-memory test DB comes from the API-compatible
// `better-sqlite3`; type the handle as the ciphers Database so the migration
// call boundary is type-correct and cast the constructed handle once here.
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260713040000-add-entities-last-verified-index';

type DatabaseInstance = BetterSqlite3Ciphers.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:') as unknown as DatabaseInstance;
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      last_verified_at DATETIME
    );
  `);
  return db;
}

function indexExists(db: DatabaseInstance, name: string): boolean {
  const rows = db.prepare(`PRAGMA index_list(entities)`).all() as {
    name: string;
  }[];
  return rows.some((r) => r.name === name);
}

afterEach(() => vi.restoreAllMocks());

describe('Migration: 20260713040000-add-entities-last-verified-index', () => {
  it('up() creates idx_entities_last_verified', async () => {
    const db = createTestDatabase();
    try {
      expect(indexExists(db, 'idx_entities_last_verified')).toBe(false);
      await up(db);
      expect(indexExists(db, 'idx_entities_last_verified')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('the index serves the staleness range filter (EXPLAIN QUERY PLAN)', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      const plan = db
        .prepare(
          `EXPLAIN QUERY PLAN
           SELECT * FROM entities
           WHERE (last_verified_at IS NULL OR last_verified_at < ?)`
        )
        .all('2024-01-01T00:00:00Z') as Array<{ detail: string }>;
      expect(plan.map((r) => r.detail).join('\n')).toContain(
        'idx_entities_last_verified'
      );
    } finally {
      db.close();
    }
  });

  it('up() is idempotent (IF NOT EXISTS)', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      await expect(up(db)).resolves.not.toThrow();
      expect(indexExists(db, 'idx_entities_last_verified')).toBe(true);
    } finally {
      db.close();
    }
  });

  it('down() drops the index', async () => {
    const db = createTestDatabase();
    try {
      await up(db);
      expect(indexExists(db, 'idx_entities_last_verified')).toBe(true);
      await down(db);
      expect(indexExists(db, 'idx_entities_last_verified')).toBe(false);
    } finally {
      db.close();
    }
  });
});
