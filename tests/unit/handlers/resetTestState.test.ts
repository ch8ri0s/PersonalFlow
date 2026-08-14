// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the test-only DB reset used by the worker-scoped e2e fixture.
 *
 * Uses a real in-memory better-sqlite3 database so the schema-introspection
 * logic (virtual/shadow table detection, User preservation, FK toggling) is
 * exercised for real rather than against a mock.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// The global test setup mocks better-sqlite3; this file needs the real thing.
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  resetTestState,
  execTestSql,
} from '../../../src/electron/handlers/migrated/resetTestState';

function seedSchema(db: BetterSqlite3.Database): void {
  db.exec(`
    CREATE TABLE migrations (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT
    );
    CREATE TABLE observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      value TEXT
    );
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT,
      to_entity_id TEXT
    );
    CREATE TABLE ai_suggestions (id TEXT PRIMARY KEY, payload TEXT);
    -- Standalone FTS5 stands in for the app's vec0 virtual table: it exercises
    -- the bare-DELETE virtual-table path (and its auto-created shadow tables,
    -- which must be excluded from the generic base-table pass).
    CREATE VIRTUAL TABLE entities_fts USING fts5(name);
  `);
}

function seedData(db: BetterSqlite3.Database): void {
  db.prepare('INSERT INTO migrations (id, name) VALUES (1, ?)').run('init');
  db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
    'user-1',
    'User',
    'admin'
  );
  db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
    'c-1',
    'Contact',
    'Ada Lovelace'
  );
  db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
    'co-1',
    'Company',
    'Acme'
  );
  db.prepare(
    'INSERT INTO observations (id, entity_id, value) VALUES (?, ?, ?)'
  ).run('o-user', 'user-1', 'admin obs');
  db.prepare(
    'INSERT INTO observations (id, entity_id, value) VALUES (?, ?, ?)'
  ).run('o-contact', 'c-1', 'contact obs');
  db.prepare(
    'INSERT INTO relations (id, from_entity_id, to_entity_id) VALUES (?, ?, ?)'
  ).run('r-1', 'c-1', 'co-1');
  db.prepare('INSERT INTO ai_suggestions (id, payload) VALUES (?, ?)').run(
    's-1',
    '{}'
  );
  db.prepare('INSERT INTO entities_fts (name) VALUES (?)').run('Ada Lovelace');
}

describe('resetTestState', () => {
  let db: BetterSqlite3.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    seedSchema(db);
    seedData(db);
  });

  afterEach(() => {
    db.close();
  });

  it('preserves User entities and their observations', () => {
    resetTestState(db);

    const users = db
      .prepare("SELECT id FROM entities WHERE type = 'User'")
      .all() as Array<{ id: string }>;
    expect(users.map((u) => u.id)).toEqual(['user-1']);

    const userObs = db.prepare('SELECT id FROM observations').all() as Array<{
      id: string;
    }>;
    expect(userObs.map((o) => o.id)).toEqual(['o-user']);
  });

  it('deletes all non-User entities and their satellite rows', () => {
    resetTestState(db);

    const nonUser = db
      .prepare("SELECT count(*) AS c FROM entities WHERE type != 'User'")
      .get() as { c: number };
    expect(nonUser.c).toBe(0);

    for (const table of ['relations', 'ai_suggestions']) {
      const row = db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as {
        c: number;
      };
      expect(row.c, `${table} should be empty`).toBe(0);
    }
  });

  it('leaves virtual tables (and their shadow tables) untouched', () => {
    // Virtual tables are deliberately skipped — issuing DML against the app's
    // vec0 index corrupts it. The generic pass must not touch the vtab or its
    // auto-created shadow tables, so this must neither clear nor throw.
    expect(() => resetTestState(db)).not.toThrow();
    const fts = db.prepare('SELECT count(*) AS c FROM entities_fts').get() as {
      c: number;
    };
    expect(fts.c).toBe(1);
  });

  it('preserves the migrations ledger', () => {
    resetTestState(db);
    const rows = db.prepare('SELECT count(*) AS c FROM migrations').get() as {
      c: number;
    };
    expect(rows.c).toBe(1);
  });

  it('restores foreign_keys pragma to its prior value', () => {
    db.pragma('foreign_keys = ON');
    resetTestState(db);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('reports the number of cleared base tables', () => {
    const result = resetTestState(db);
    // entities, observations, relations, ai_suggestions (migrations preserved,
    // entities_fts + its shadow tables excluded as virtual/shadow).
    expect(result.clearedTables).toBe(4);
    expect(result.virtualTables).toBe(1);
  });
});

// ─── execTestSql (test-only raw SQL companion) ──────────────────────────────

describe('execTestSql', () => {
  const makeStmt = () => ({
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 7 }),
    all: vi.fn().mockReturnValue([{ id: 'row-1' }]),
  });

  it("mode 'run' (default) prepares and runs with params", () => {
    const stmt = makeStmt();
    const db = { prepare: vi.fn().mockReturnValue(stmt) } as never;
    const out = execTestSql(db, {
      sql: 'INSERT INTO t (a) VALUES (?)',
      params: ['x'],
    });
    expect(out).toEqual({ changes: 1, lastInsertRowid: 7 });
    expect((db as any).prepare).toHaveBeenCalledWith(
      'INSERT INTO t (a) VALUES (?)'
    );
    expect(stmt.run).toHaveBeenCalledWith('x');
    expect(stmt.all).not.toHaveBeenCalled();
  });

  it("mode 'all' returns rows", () => {
    const stmt = makeStmt();
    const db = { prepare: vi.fn().mockReturnValue(stmt) } as never;
    const out = execTestSql(db, {
      sql: 'SELECT * FROM t WHERE a = ?',
      params: ['x'],
      mode: 'all',
    });
    expect(out).toEqual([{ id: 'row-1' }]);
    expect(stmt.all).toHaveBeenCalledWith('x');
    expect(stmt.run).not.toHaveBeenCalled();
  });
});
