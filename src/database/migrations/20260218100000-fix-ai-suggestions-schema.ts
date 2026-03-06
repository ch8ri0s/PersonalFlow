// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Fix ai_suggestions schema mismatch
 *
 * Migration 20260214100000 incorrectly renamed `payload` to `suggested_data`
 * and dropped several columns expected by AISuggestionRepository. This
 * corrective migration recreates the table with the original column names.
 *
 * IMPORTANT: Never use SELECT * in data migration queries.
 * Always list columns explicitly to prevent column count mismatches.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export const id = '20260218100000-fix-ai-suggestions-schema';

const FIXED_SCHEMA = `
  id TEXT PRIMARY KEY,
  suggestion_type TEXT NOT NULL CHECK(suggestion_type IN (
    'contact', 'company', 'relationship', 'email', 'phone',
    'new_contact', 'update_contact', 'new_relation', 'merge_duplicate',
    'enrich_data', 'add_observation'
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

export function up(db: Database.Database): void {
  const cols = (
    db.pragma('table_info("ai_suggestions")') as Array<{ name: string }>
  ).map((r) => r.name);

  // Already correct — nothing to do
  if (cols.includes('payload') && cols.includes('reviewed_at')) {
    return;
  }

  // Drop orphaned temp table from prior failed runs
  db.exec('DROP TABLE IF EXISTS "ai_suggestions_new";');

  // Create the corrected table
  db.exec(`CREATE TABLE "ai_suggestions_new" (${FIXED_SCHEMA});`);

  // Migrate data from the broken schema
  if (cols.includes('suggested_data') && !cols.includes('payload')) {
    db.exec(`
      INSERT OR IGNORE INTO "ai_suggestions_new"
        ("id", "suggestion_type", "payload", "confidence", "status",
         "source_context", "parent_operation_id", "reviewed_at",
         "reviewed_by", "archived_at", "archive_reason",
         "created_at", "updated_at")
      SELECT
        "id", "suggestion_type", "suggested_data", "confidence", "status",
        "source_context", NULL, NULL,
        COALESCE("created_by", 'system'), NULL, NULL,
        "created_at", "updated_at"
      FROM "ai_suggestions";
    `);
  } else if (cols.length > 0) {
    // Some other partial schema — copy what we can
    const common = cols.filter((c) =>
      [
        'id',
        'suggestion_type',
        'confidence',
        'status',
        'source_context',
        'created_at',
        'updated_at',
      ].includes(c)
    );
    if (common.length > 0) {
      const colList = common.map((c) => `"${c}"`).join(', ');
      db.exec(`
        INSERT OR IGNORE INTO "ai_suggestions_new" (${colList})
        SELECT ${colList} FROM "ai_suggestions";
      `);
    }
  }

  // Swap tables
  db.exec('DROP TABLE IF EXISTS "ai_suggestions";');
  db.exec('ALTER TABLE "ai_suggestions_new" RENAME TO "ai_suggestions";');

  // Re-create indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_ai_suggestions_status_source
      ON ai_suggestions(status, source_context);
  `);
}

export function down(db: Database.Database): void {
  // No-op — reverting would re-break the schema
}
