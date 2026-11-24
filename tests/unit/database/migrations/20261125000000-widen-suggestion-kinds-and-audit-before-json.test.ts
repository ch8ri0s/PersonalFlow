// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20261125000000-widen-suggestion-kinds-and-audit-before-json
 * (Story 77.6). Branch coverage over hand-built schemas, run the way the
 * production runner runs it (foreign_keys = ON, inside BEGIN/COMMIT, ROLLBACK
 * on throw). The full-chain upgrade with history lives in
 * tests/integration/migrations/widen-suggestion-kinds-and-audit-before-json.test.ts.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import { up as fixSchemaUp } from '../../../../src/database/migrations/20260218100000-fix-ai-suggestions-schema';
import { up as widenJobChangeUp } from '../../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';
import {
  up,
  down,
} from '../../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';

type DatabaseInstance = BetterSqlite3Ciphers.Database;

let db: DatabaseInstance | undefined;

afterEach(() => {
  db?.close();
  db = undefined;
});

/** The shipped pre-migration suggestion schema, one suggestion row. */
function preMigration(): DatabaseInstance {
  const handle = new Database(':memory:') as unknown as DatabaseInstance;
  handle.pragma('foreign_keys = ON');
  fixSchemaUp(handle);
  widenJobChangeUp(handle);
  handle.exec(`
    CREATE TABLE ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE CASCADE
    );
    INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence)
      VALUES ('s1', 'contact', '{}', 0.5), ('s2', 'job_change', '{}', 0.5);
    INSERT INTO ai_suggestion_audit (id, suggestion_id, action)
      VALUES ('a1', 's1', 'created'), ('a2', 's2', 'created');
  `);
  return handle;
}

/** Run up() as the runner does: one transaction, rolled back on throw. */
function runUp(handle: DatabaseInstance): void {
  handle.exec('BEGIN');
  try {
    up(handle);
    handle.exec('COMMIT');
  } catch (error) {
    handle.exec('ROLLBACK');
    throw error;
  }
}

function count(handle: DatabaseInstance, sql: string): number {
  return (handle.prepare(sql).get() as { n: number }).n;
}

describe('Migration: 20261125000000-widen-suggestion-kinds-and-audit-before-json', () => {
  it('is a no-op on a database without ai_suggestions', () => {
    db = new Database(':memory:') as unknown as DatabaseInstance;
    expect(() => runUp(db!)).not.toThrow();
    expect(db.prepare(`SELECT name FROM sqlite_master`).all()).toEqual([]);
  });

  it('restores a rowid-keyed CASCADE child, SET NULL links and a dependent view', () => {
    db = preMigration();
    db.exec(`
      CREATE TABLE notes_no_pk (
        suggestion_id TEXT REFERENCES ai_suggestions(id) ON DELETE CASCADE,
        note TEXT
      );
      INSERT INTO notes_no_pk (rowid, suggestion_id, note) VALUES (7, 's1', 'keep me'), (9, NULL, 'unlinked');
      CREATE TABLE links (
        id TEXT PRIMARY KEY,
        k_id TEXT,
        suggestion_id TEXT REFERENCES ai_suggestions(id) ON DELETE SET NULL
      );
      INSERT INTO links VALUES ('l1', 'collides-with-old-alias', 's2');
      CREATE VIEW pending_suggestions AS
        SELECT id FROM ai_suggestions WHERE status = 'pending';
    `);

    runUp(db);

    expect(
      db
        .prepare(
          `SELECT rowid AS r, suggestion_id, note FROM notes_no_pk ORDER BY rowid`
        )
        .all()
    ).toEqual([
      { r: 7, suggestion_id: 's1', note: 'keep me' },
      { r: 9, suggestion_id: null, note: 'unlinked' },
    ]);
    expect(db.prepare(`SELECT * FROM links`).all()).toEqual([
      { id: 'l1', k_id: 'collides-with-old-alias', suggestion_id: 's2' },
    ]);
    expect(
      db.prepare(`SELECT id FROM pending_suggestions ORDER BY id`).all()
    ).toEqual([{ id: 's1' }, { id: 's2' }]);
    expect(count(db, `SELECT COUNT(*) AS n FROM ai_suggestion_audit`)).toBe(2);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare(`SELECT name FROM sqlite_temp_master`).all()).toEqual([]);
  });

  it('refuses (and rolls back) when a NO ACTION child has linked rows', () => {
    db = preMigration();
    db.exec(`
      CREATE TABLE strict_child (
        id TEXT PRIMARY KEY,
        suggestion_id TEXT REFERENCES ai_suggestions(id)
      );
      INSERT INTO strict_child VALUES ('x1', 's1');
    `);
    const before = db
      .prepare(`SELECT sql FROM sqlite_master WHERE name = 'ai_suggestions'`)
      .get();

    expect(() => runUp(db!)).toThrow(
      /strict_child\.suggestion_id \(ON DELETE NO ACTION\)/
    );
    expect(
      db
        .prepare(`SELECT sql FROM sqlite_master WHERE name = 'ai_suggestions'`)
        .get()
    ).toEqual(before);
    expect(count(db, `SELECT COUNT(*) AS n FROM ai_suggestion_audit`)).toBe(2);
  });

  it('accepts a NO ACTION child with no linked rows', () => {
    db = preMigration();
    db.exec(`
      CREATE TABLE strict_child (
        id TEXT PRIMARY KEY,
        suggestion_id TEXT REFERENCES ai_suggestions(id)
      );
      INSERT INTO strict_child VALUES ('x1', NULL);
    `);

    expect(() => runUp(db!)).not.toThrow();
    expect(
      (
        db
          .prepare(
            `SELECT sql FROM sqlite_master WHERE name = 'ai_suggestions'`
          )
          .get() as { sql: string }
      ).sql
    ).toContain("'end_relation'");
  });

  it('refuses when a CASCADE child has its own referencing rows', () => {
    db = preMigration();
    db.exec(`
      CREATE TABLE audit_notes (
        id TEXT PRIMARY KEY,
        audit_id TEXT REFERENCES ai_suggestion_audit(id) ON DELETE CASCADE
      );
      INSERT INTO audit_notes VALUES ('n1', 'a1');
    `);

    expect(() => runUp(db!)).toThrow(
      /ai_suggestion_audit has its own referencing rows/
    );
    expect(count(db, `SELECT COUNT(*) AS n FROM audit_notes`)).toBe(1);
  });

  it('refuses when one child references ai_suggestions twice', () => {
    db = preMigration();
    db.exec(`
      CREATE TABLE pairs (
        id TEXT PRIMARY KEY,
        a TEXT REFERENCES ai_suggestions(id) ON DELETE SET NULL,
        b TEXT REFERENCES ai_suggestions(id) ON DELETE SET NULL
      );
    `);

    expect(() => runUp(db!)).toThrow(
      /pairs references ai_suggestions more than once/
    );
  });

  it('refuses a live ai_suggestions column it would drop', () => {
    db = preMigration();
    db.exec(`ALTER TABLE ai_suggestions ADD COLUMN surprise TEXT;`);

    expect(() => runUp(db!)).toThrow(
      /unexpected ai_suggestions columns surprise/
    );
    expect(count(db, `SELECT COUNT(*) AS n FROM ai_suggestion_audit`)).toBe(2);
  });

  it('adds before_json once and is idempotent', () => {
    db = preMigration();

    runUp(db);
    runUp(db);

    const cols = (
      db.prepare(`PRAGMA table_info(ai_suggestion_audit)`).all() as Array<{
        name: string;
      }>
    ).filter((c) => c.name === 'before_json');
    expect(cols).toHaveLength(1);
    expect(count(db, `SELECT COUNT(*) AS n FROM ai_suggestion_audit`)).toBe(2);
  });

  it('widens the CHECK even when the audit table is absent', () => {
    db = new Database(':memory:') as unknown as DatabaseInstance;
    fixSchemaUp(db);

    runUp(db);

    expect(() =>
      db!
        .prepare(
          `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence) VALUES ('i1', 'interaction', '{}', 0.5)`
        )
        .run()
    ).not.toThrow();
  });

  it('down() is a forward-only no-op', () => {
    expect(down()).toBeUndefined();
  });
});
