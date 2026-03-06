// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add CHECK constraints and performance indexes
 *
 * Adds data-integrity CHECK constraints to Gmail-related tables
 * and missing performance indexes. SQLite requires table recreation
 * to add CHECK constraints.
 *
 * This migration is idempotent — it handles partial prior runs
 * that may have left orphaned _new tables.
 *
 * IMPORTANT: Never use SELECT * in data migration queries.
 * Always list columns explicitly to prevent column count mismatches.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

// --- Inlined migration helpers (avoids ESM import resolution issues in production) ---

type ColumnMapping = Record<string, string>;

const SAFE_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function getColumns(db: Database.Database, table: string): string[] {
  if (!SAFE_IDENTIFIER.test(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }
  const rows = db.pragma(`table_info("${table}")`) as Array<{ name: string }>;
  return rows.map((r) => r.name);
}

function safeTableRecreate(
  db: Database.Database,
  tableName: string,
  newSchema: string,
  columnMapping: ColumnMapping = {}
): void {
  if (!SAFE_IDENTIFIER.test(tableName)) {
    throw new Error(`Invalid table name: ${tableName}`);
  }
  const tempName = `${tableName}_new`;

  db.exec(`DROP TABLE IF EXISTS "${tempName}";`);
  db.exec(`CREATE TABLE "${tempName}" (${newSchema});`);

  const sourceColumns = getColumns(db, tableName);
  const targetColumns = getColumns(db, tempName);

  const insertColumns: string[] = [];
  const selectExpressions: string[] = [];

  for (const col of targetColumns) {
    if (col in columnMapping) {
      insertColumns.push(`"${col}"`);
      selectExpressions.push(columnMapping[col]);
    } else if (sourceColumns.includes(col)) {
      insertColumns.push(`"${col}"`);
      selectExpressions.push(`"${col}"`);
    }
  }

  if (insertColumns.length > 0) {
    db.exec(`
      INSERT OR IGNORE INTO "${tempName}" (${insertColumns.join(', ')})
      SELECT ${selectExpressions.join(', ')}
      FROM "${tableName}";
    `);
  }

  db.exec(`DROP TABLE IF EXISTS "${tableName}";`);
  db.exec(`ALTER TABLE "${tempName}" RENAME TO "${tableName}";`);
}

export const id = '20260214100000-add-check-constraints-and-indexes';

// -- Schema definitions (column + constraint bodies, without CREATE TABLE prefix) --

const AI_SUGGESTIONS_SCHEMA = `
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

const DISMISSED_BLOCKLIST_SCHEMA = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL COLLATE NOCASE,
  reason TEXT,
  dismissed_by TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(email)
`;

const GMAIL_SCAN_STATE_SCHEMA = `
  id INTEGER PRIMARY KEY CHECK(id = 1),
  status TEXT NOT NULL DEFAULT 'idle' CHECK(status IN (
    'idle', 'scanning', 'completed', 'error', 'cancelled'
  )),
  total_emails INTEGER NOT NULL DEFAULT 0,
  scanned_emails INTEGER NOT NULL DEFAULT 0,
  discovered_contacts INTEGER NOT NULL DEFAULT 0,
  duplicates_skipped INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  error_message TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
`;

// -- Schemas without CHECK constraints (for down migration) --

const AI_SUGGESTIONS_SCHEMA_NO_CHECKS = `
  id TEXT PRIMARY KEY,
  suggestion_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  confidence REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  source_context TEXT,
  parent_operation_id TEXT,
  reviewed_at TEXT,
  reviewed_by TEXT,
  archived_at TEXT,
  archive_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
`;

const DISMISSED_BLOCKLIST_SCHEMA_NO_COLLATE = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  reason TEXT,
  dismissed_by TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(email)
`;

const GMAIL_SCAN_STATE_SCHEMA_NO_CHECKS = `
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'idle',
  total_emails INTEGER NOT NULL DEFAULT 0,
  scanned_emails INTEGER NOT NULL DEFAULT 0,
  discovered_contacts INTEGER NOT NULL DEFAULT 0,
  duplicates_skipped INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  error_message TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
`;

export function up(db: Database.Database): void {
  // --- ai_suggestions: add CHECK constraints ---
  const aiCols = getColumns(db, 'ai_suggestions');

  let aiMapping: ColumnMapping = {};
  if (aiCols.includes('suggested_data') && !aiCols.includes('payload')) {
    // DB was already migrated with wrong schema (suggested_data instead of payload)
    // Reverse the rename to restore original column names
    aiMapping = {
      payload: '"suggested_data"',
      parent_operation_id: 'NULL',
      reviewed_at: 'NULL',
      reviewed_by: 'COALESCE("created_by", \'system\')',
      archived_at: 'NULL',
      archive_reason: 'NULL',
    };
  }
  // If source already has payload, columns match — no mapping needed

  safeTableRecreate(db, 'ai_suggestions', AI_SUGGESTIONS_SCHEMA, aiMapping);

  // --- dismissed_email_blocklist: add COLLATE NOCASE ---
  const blocklCols = getColumns(db, 'dismissed_email_blocklist');

  let blocklMapping: ColumnMapping = {};
  if (blocklCols.includes('dismissed_at') && !blocklCols.includes('reason')) {
    // Original schema: id TEXT, email, dismissed_at, dismissed_by, suggestion_id
    blocklMapping = {
      reason: 'NULL',
      dismissed_by: 'COALESCE("dismissed_by", \'system\')',
      created_at: '"dismissed_at"',
    };
  }

  safeTableRecreate(
    db,
    'dismissed_email_blocklist',
    DISMISSED_BLOCKLIST_SCHEMA,
    blocklMapping
  );

  // --- gmail_scan_state: add CHECK constraints + singleton ---
  const gmailCols = getColumns(db, 'gmail_scan_state');

  let gmailMapping: ColumnMapping = {};
  if (
    gmailCols.includes('emails_scanned') &&
    !gmailCols.includes('total_emails')
  ) {
    // Original schema: id, status, started_at, last_page_token, emails_scanned, contacts_found, last_error, updated_at
    gmailMapping = {
      total_emails: '0',
      scanned_emails: 'COALESCE("emails_scanned", 0)',
      discovered_contacts: 'COALESCE("contacts_found", 0)',
      duplicates_skipped: '0',
      completed_at: 'NULL',
      error_message: '"last_error"',
    };
  }

  safeTableRecreate(
    db,
    'gmail_scan_state',
    GMAIL_SCAN_STATE_SCHEMA,
    gmailMapping
  );

  // --- Performance indexes ---
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_ai_suggestions_status_source
      ON ai_suggestions(status, source_context);
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_dismissed_blocklist_email
      ON dismissed_email_blocklist(email);
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_gmail_scan_history_started_at
      ON gmail_scan_history(started_at);
  `);
}

export function down(db: Database.Database): void {
  // Revert ai_suggestions (remove CHECK constraints)
  safeTableRecreate(db, 'ai_suggestions', AI_SUGGESTIONS_SCHEMA_NO_CHECKS);

  // Revert dismissed_email_blocklist (remove COLLATE NOCASE)
  safeTableRecreate(
    db,
    'dismissed_email_blocklist',
    DISMISSED_BLOCKLIST_SCHEMA_NO_COLLATE
  );

  // Revert gmail_scan_state (remove CHECK constraints)
  safeTableRecreate(db, 'gmail_scan_state', GMAIL_SCAN_STATE_SCHEMA_NO_CHECKS);

  // Drop indexes
  db.exec(`
    DROP INDEX IF EXISTS idx_ai_suggestions_status_source;
    DROP INDEX IF EXISTS idx_dismissed_blocklist_email;
    DROP INDEX IF EXISTS idx_gmail_scan_history_started_at;
  `);
}
