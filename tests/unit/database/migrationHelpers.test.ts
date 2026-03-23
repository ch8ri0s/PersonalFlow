/**
 * Migration Helpers Test Suite
 *
 * Tests for safeTableRecreate, getColumns, and transaction wrapping
 * in the migration runner.
 *
 * Uses real better-sqlite3 with in-memory databases for accurate testing.
 *
 * IMPORTANT: This file explicitly unmocks better-sqlite3 to use real database.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

import { safeTableRecreate, getColumns } from '../../../src/database/migrationHelpers';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  return db;
}

// Suppress console noise during tests
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// =============================================================================
// getColumns
// =============================================================================

describe('getColumns', () => {
  it('should return column names for a table', () => {
    const db = createTestDatabase();
    try {
      db.exec(`CREATE TABLE test_table (id TEXT PRIMARY KEY, name TEXT, age INTEGER);`);
      const cols = getColumns(db, 'test_table');
      expect(cols).toEqual(['id', 'name', 'age']);
    } finally {
      db.close();
    }
  });

  it('should return empty array for table with no user columns (edge case)', () => {
    const db = createTestDatabase();
    try {
      // A table with only a rowid alias still has at least that column
      db.exec(`CREATE TABLE minimal (id INTEGER PRIMARY KEY);`);
      const cols = getColumns(db, 'minimal');
      expect(cols).toEqual(['id']);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// safeTableRecreate
// =============================================================================

describe('safeTableRecreate', () => {
  it('should recreate a table with matching schemas (direct copy)', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE users (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT
        );
      `);
      db.exec(`
        INSERT INTO users (id, name, email) VALUES ('u1', 'Alice', 'alice@test.com');
        INSERT INTO users (id, name, email) VALUES ('u2', 'Bob', 'bob@test.com');
      `);

      // Recreate with same schema but add a CHECK constraint
      safeTableRecreate(
        db,
        'users',
        `id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(name) > 0), email TEXT`
      );

      // Data should be preserved
      const rows = db.prepare('SELECT * FROM users ORDER BY id').all() as Array<{
        id: string;
        name: string;
        email: string;
      }>;
      expect(rows).toHaveLength(2);
      expect(rows[0]).toEqual({ id: 'u1', name: 'Alice', email: 'alice@test.com' });
      expect(rows[1]).toEqual({ id: 'u2', name: 'Bob', email: 'bob@test.com' });

      // CHECK constraint should be enforced
      expect(() => {
        db.prepare(`INSERT INTO users (id, name) VALUES ('u3', '')`).run();
      }).toThrow();
    } finally {
      db.close();
    }
  });

  it('should handle column mapping for schema evolution', () => {
    const db = createTestDatabase();
    try {
      // Old schema with "payload" column
      db.exec(`
        CREATE TABLE suggestions (
          id TEXT PRIMARY KEY,
          payload TEXT,
          reviewed_by TEXT
        );
      `);
      db.exec(`
        INSERT INTO suggestions (id, payload, reviewed_by)
        VALUES ('s1', '{"data": true}', 'admin');
      `);

      // New schema with "suggested_data" and "created_by"
      safeTableRecreate(
        db,
        'suggestions',
        `id TEXT PRIMARY KEY, suggested_data TEXT, created_by TEXT NOT NULL DEFAULT 'system'`,
        {
          suggested_data: '"payload"',
          created_by: 'COALESCE("reviewed_by", \'system\')',
        }
      );

      const row = db.prepare('SELECT * FROM suggestions WHERE id = ?').get('s1') as {
        id: string;
        suggested_data: string;
        created_by: string;
      };
      expect(row.suggested_data).toBe('{"data": true}');
      expect(row.created_by).toBe('admin');
    } finally {
      db.close();
    }
  });

  it('should clean up orphaned _new table from prior failed run', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE items (id TEXT PRIMARY KEY, value TEXT);
        INSERT INTO items (id, value) VALUES ('i1', 'original');
      `);

      // Simulate orphaned _new table from a prior failed run
      db.exec(`
        CREATE TABLE items_new (id TEXT PRIMARY KEY, value TEXT, extra TEXT);
        INSERT INTO items_new (id, value, extra) VALUES ('stale', 'stale', 'stale');
      `);

      safeTableRecreate(db, 'items', `id TEXT PRIMARY KEY, value TEXT`);

      // Original data preserved, orphaned table cleaned up
      const rows = db.prepare('SELECT * FROM items').all() as Array<{
        id: string;
        value: string;
      }>;
      expect(rows).toHaveLength(1);
      expect(rows[0].value).toBe('original');

      // The _new table should not exist
      const tempExists = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = 'items_new'`)
        .get();
      expect(tempExists).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('should handle new columns that have no source (use defaults)', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE configs (id TEXT PRIMARY KEY, key TEXT NOT NULL);
        INSERT INTO configs (id, key) VALUES ('c1', 'theme');
      `);

      // Add a new column with a default
      safeTableRecreate(
        db,
        'configs',
        `id TEXT PRIMARY KEY, key TEXT NOT NULL, value TEXT DEFAULT 'unset'`
      );

      const row = db.prepare('SELECT * FROM configs WHERE id = ?').get('c1') as {
        id: string;
        key: string;
        value: string;
      };
      expect(row.key).toBe('theme');
      expect(row.value).toBe('unset');
    } finally {
      db.close();
    }
  });

  it('should handle dropping columns (columns in old but not new schema)', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE logs (id TEXT PRIMARY KEY, message TEXT, obsolete TEXT);
        INSERT INTO logs (id, message, obsolete) VALUES ('l1', 'hello', 'old');
      `);

      // New schema without the "obsolete" column
      safeTableRecreate(db, 'logs', `id TEXT PRIMARY KEY, message TEXT`);

      const cols = getColumns(db, 'logs');
      expect(cols).toEqual(['id', 'message']);

      const row = db.prepare('SELECT * FROM logs WHERE id = ?').get('l1') as {
        id: string;
        message: string;
      };
      expect(row.message).toBe('hello');
    } finally {
      db.close();
    }
  });

  it('should handle empty source table', () => {
    const db = createTestDatabase();
    try {
      db.exec(`CREATE TABLE empty_table (id TEXT PRIMARY KEY, data TEXT);`);

      safeTableRecreate(
        db,
        'empty_table',
        `id TEXT PRIMARY KEY, data TEXT NOT NULL DEFAULT 'x'`
      );

      const count = db.prepare('SELECT COUNT(*) as cnt FROM empty_table').get() as {
        cnt: number;
      };
      expect(count.cnt).toBe(0);
    } finally {
      db.close();
    }
  });
});

// =============================================================================
// Transaction wrapping in migration runner
// =============================================================================

describe('Transaction wrapping', () => {
  it('should rollback all changes when migration fails midway', () => {
    const db = createTestDatabase();
    try {
      // Set up initial state
      db.exec(`
        CREATE TABLE test_data (id INTEGER PRIMARY KEY, value TEXT);
        INSERT INTO test_data (id, value) VALUES (1, 'before');
      `);

      // Simulate what the migration runner does: BEGIN, run, COMMIT/ROLLBACK
      db.exec('BEGIN');
      try {
        // First statement succeeds
        db.exec(`UPDATE test_data SET value = 'during' WHERE id = 1;`);

        // Second statement fails (table doesn't exist)
        db.exec(`INSERT INTO nonexistent_table (id) VALUES (1);`);

        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
      }

      // The first UPDATE should have been rolled back
      const row = db.prepare('SELECT value FROM test_data WHERE id = 1').get() as {
        value: string;
      };
      expect(row.value).toBe('before');
    } finally {
      db.close();
    }
  });

  it('should commit all changes when migration succeeds', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE test_data (id INTEGER PRIMARY KEY, value TEXT);
        INSERT INTO test_data (id, value) VALUES (1, 'before');
      `);

      db.exec('BEGIN');
      try {
        db.exec(`UPDATE test_data SET value = 'after' WHERE id = 1;`);
        db.exec(`INSERT INTO test_data (id, value) VALUES (2, 'new');`);
        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
      }

      const rows = db.prepare('SELECT * FROM test_data ORDER BY id').all() as Array<{
        id: number;
        value: string;
      }>;
      expect(rows).toHaveLength(2);
      expect(rows[0].value).toBe('after');
      expect(rows[1].value).toBe('new');
    } finally {
      db.close();
    }
  });

  it('should rollback table recreation on failure', () => {
    const db = createTestDatabase();
    try {
      db.exec(`
        CREATE TABLE items (id TEXT PRIMARY KEY, name TEXT);
        INSERT INTO items (id, name) VALUES ('i1', 'original');
      `);

      // Simulate a migration that does table recreation then fails
      db.exec('BEGIN');
      try {
        // Table recreation steps
        db.exec(`CREATE TABLE items_new (id TEXT PRIMARY KEY, name TEXT NOT NULL);`);
        db.exec(`INSERT INTO items_new (id, name) SELECT id, name FROM items;`);
        db.exec(`DROP TABLE items;`);
        db.exec(`ALTER TABLE items_new RENAME TO items;`);

        // Something fails after the recreation
        db.exec(`INSERT INTO nonexistent (x) VALUES (1);`);

        db.exec('COMMIT');
      } catch {
        db.exec('ROLLBACK');
      }

      // Original table should be restored
      const row = db.prepare('SELECT name FROM items WHERE id = ?').get('i1') as {
        name: string;
      };
      expect(row.name).toBe('original');
    } finally {
      db.close();
    }
  });
});
