// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: widen `ai_suggestions.suggestion_type` CHECK to include
 * `'job_change'` (Story 55.6 — job-change hints from email domains).
 *
 * The CHECK whitelist last set by `20260218100000-fix-ai-suggestions-schema.ts`
 * does NOT include `'job_change'`, so inserting a job-change hint hard-fails on
 * the constraint. SQLite cannot ALTER a CHECK in place, so we follow the same
 * table-rebuild pattern the prior schema migration used: create a new table
 * with the widened CHECK, copy every column explicitly (never SELECT *), swap,
 * and recreate every index that existed on the table.
 *
 * Idempotent: if the live CHECK already lists `'job_change'`, this is a no-op.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export const id = '20260713020000-widen-suggestion-type-job-change';

const WIDENED_SCHEMA = `
  id TEXT PRIMARY KEY,
  suggestion_type TEXT NOT NULL CHECK(suggestion_type IN (
    'contact', 'company', 'relationship', 'email', 'phone',
    'new_contact', 'update_contact', 'new_relation', 'merge_duplicate',
    'enrich_data', 'add_observation', 'job_change'
  )),
  payload TEXT NOT NULL,
  confidence REAL NOT NULL CHECK(confidence >= 0.0 AND confidence <= 1.0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending', 'approved', 'dismissed', 'deferred', 'archived'
  )),
  source_context TEXT,
  parent_operation_id TEXT,
  reviewed_at TEXT,
  reviewed_by TEXT,
  archived_at TEXT,
  archive_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
`;

/** Recreate every index that lived on `ai_suggestions` (dropped by the swap). */
function recreateIndexes(db: Database.Database): void {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_suggestions_status ON ai_suggestions(status);
    CREATE INDEX IF NOT EXISTS idx_suggestions_type ON ai_suggestions(suggestion_type);
    CREATE INDEX IF NOT EXISTS idx_suggestions_confidence ON ai_suggestions(confidence DESC);
    CREATE INDEX IF NOT EXISTS idx_suggestions_source ON ai_suggestions(source_context);
    CREATE INDEX IF NOT EXISTS idx_ai_suggestions_status_source
      ON ai_suggestions(status, source_context);
  `);
}

/**
 * Rebuild `ai_suggestions` with `schema` as its column/CHECK definition,
 * copying all rows via an explicit column list. `insertMode` lets `down()`
 * skip rows that would violate the narrower CHECK (`INSERT OR IGNORE`).
 */
function rebuild(
  db: Database.Database,
  schema: string,
  insertMode: 'INSERT' | 'INSERT OR IGNORE'
): void {
  db.exec('DROP TABLE IF EXISTS "ai_suggestions_rebuild";');
  db.exec(`CREATE TABLE "ai_suggestions_rebuild" (${schema});`);
  db.exec(`
    ${insertMode} INTO "ai_suggestions_rebuild" (
      "id", "suggestion_type", "payload", "confidence", "status",
      "source_context", "parent_operation_id", "reviewed_at",
      "reviewed_by", "archived_at", "archive_reason",
      "created_at", "updated_at"
    )
    SELECT
      "id", "suggestion_type", "payload", "confidence", "status",
      "source_context", "parent_operation_id", "reviewed_at",
      "reviewed_by", "archived_at", "archive_reason",
      "created_at", "updated_at"
    FROM "ai_suggestions";
  `);
  db.exec('DROP TABLE "ai_suggestions";');
  db.exec('ALTER TABLE "ai_suggestions_rebuild" RENAME TO "ai_suggestions";');
  recreateIndexes(db);
}

/** True when the live table's CHECK already whitelists `'job_change'`. */
function alreadyWidened(db: Database.Database): boolean {
  const row = db
    .prepare(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ai_suggestions'`
    )
    .get() as { sql?: string } | undefined;
  return !!row?.sql && row.sql.includes('job_change');
}

export function up(db: Database.Database): void {
  // Table missing (fresh DB before the base ai_suggestions migration ran) —
  // nothing to widen; the base migration will create it with its own CHECK.
  const exists = db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ai_suggestions'`
    )
    .get();
  if (!exists) return;

  if (alreadyWidened(db)) return;

  rebuild(db, WIDENED_SCHEMA, 'INSERT');
}

export function down(): void {
  // No-op — reverting would reject any `job_change` rows already stored under
  // the widened CHECK (mirrors 20260218100000-fix-ai-suggestions-schema's
  // no-op down: this schema change is forward-only).
}
