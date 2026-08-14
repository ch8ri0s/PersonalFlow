// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20260713020000-widen-suggestion-type-job-change (Story 55.6).
 *
 * The pre-migration table is built by running the REAL earlier migration
 * (20260218100000-fix-ai-suggestions-schema) — not a hand-copied CHECK — so
 * this test proves the actual shipped constraint rejects 'job_change' before
 * up() and accepts it after, that rows/indexes survive the table rebuild, and
 * that down() is the documented forward-only no-op (reverting would reject
 * stored job_change rows, mirroring 20260218100000's no-op down).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import { up as fixSchemaUp } from '../../../../src/database/migrations/20260218100000-fix-ai-suggestions-schema';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';

type DatabaseInstance = BetterSqlite3Ciphers.Database;

/** Fresh DB with the PRE-widening ai_suggestions schema (real 20260218100000). */
function createPreMigrationDatabase(): DatabaseInstance {
  const db = new Database(':memory:') as unknown as DatabaseInstance;
  fixSchemaUp(db);
  return db;
}

function insertSuggestion(
  db: DatabaseInstance,
  id: string,
  suggestionType: string
): void {
  db.prepare(
    `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence)
     VALUES (?, ?, ?, ?)`
  ).run(id, suggestionType, '{}', 0.6);
}

function indexNames(db: DatabaseInstance): string[] {
  return (
    db
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'index' AND tbl_name = 'ai_suggestions' AND name NOT LIKE 'sqlite_%'`
      )
      .all() as Array<{ name: string }>
  )
    .map((r) => r.name)
    .sort();
}

afterEach(() => vi.restoreAllMocks());

describe('Migration: 20260713020000-widen-suggestion-type-job-change', () => {
  it("the PRE-migration CHECK (real 20260218100000 schema) rejects 'job_change'", () => {
    const db = createPreMigrationDatabase();
    try {
      expect(() => insertSuggestion(db, 's-jc', 'job_change')).toThrow(/CHECK/);
      // Sanity: a whitelisted type is accepted by the same schema.
      insertSuggestion(db, 's-contact', 'contact');
    } finally {
      db.close();
    }
  });

  it("up() widens the CHECK so 'job_change' inserts succeed, preserving existing rows", () => {
    const db = createPreMigrationDatabase();
    try {
      insertSuggestion(db, 's-existing', 'contact');

      up(db);

      // The pre-existing row survived the table rebuild with its data intact.
      const existing = db
        .prepare('SELECT * FROM ai_suggestions WHERE id = ?')
        .get('s-existing') as Record<string, unknown>;
      expect(existing).toMatchObject({
        suggestion_type: 'contact',
        payload: '{}',
        confidence: 0.6,
        status: 'pending',
      });

      // The widened CHECK now admits job_change...
      insertSuggestion(db, 's-jc', 'job_change');
      expect(
        (
          db
            .prepare('SELECT COUNT(*) AS n FROM ai_suggestions')
            .get() as { n: number }
        ).n
      ).toBe(2);
      // ...but still rejects arbitrary types (the CHECK was widened, not dropped).
      expect(() => insertSuggestion(db, 's-bogus', 'bogus_type')).toThrow(
        /CHECK/
      );
    } finally {
      db.close();
    }
  });

  it('up() recreates every index that lived on ai_suggestions', () => {
    const db = createPreMigrationDatabase();
    try {
      up(db);
      expect(indexNames(db)).toEqual(
        [
          'idx_ai_suggestions_status_source',
          'idx_suggestions_confidence',
          'idx_suggestions_source',
          'idx_suggestions_status',
          'idx_suggestions_type',
        ].sort()
      );
    } finally {
      db.close();
    }
  });

  it('up() is idempotent: a second run is a no-op that keeps job_change rows', () => {
    const db = createPreMigrationDatabase();
    try {
      up(db);
      insertSuggestion(db, 's-jc', 'job_change');
      up(db); // alreadyWidened() short-circuits — must not rebuild/lose rows
      const row = db
        .prepare('SELECT suggestion_type FROM ai_suggestions WHERE id = ?')
        .get('s-jc') as { suggestion_type: string };
      expect(row.suggestion_type).toBe('job_change');
    } finally {
      db.close();
    }
  });

  it('up() is a no-op on a fresh DB where ai_suggestions does not exist yet', () => {
    const db = new Database(':memory:') as unknown as DatabaseInstance;
    try {
      expect(() => up(db)).not.toThrow();
      const table = db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ai_suggestions'`
        )
        .get();
      expect(table).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('down() is the documented forward-only no-op: the widened CHECK and job_change rows survive', () => {
    const db = createPreMigrationDatabase();
    try {
      up(db);
      insertSuggestion(db, 's-jc', 'job_change');

      down();

      // Nothing was reverted: the stored row is intact and new job_change
      // inserts still pass (reverting would violate rows stored under the
      // widened CHECK — the migration documents this as forward-only).
      const row = db
        .prepare('SELECT suggestion_type FROM ai_suggestions WHERE id = ?')
        .get('s-jc') as { suggestion_type: string };
      expect(row.suggestion_type).toBe('job_change');
      insertSuggestion(db, 's-jc-2', 'job_change');
    } finally {
      db.close();
    }
  });
});
