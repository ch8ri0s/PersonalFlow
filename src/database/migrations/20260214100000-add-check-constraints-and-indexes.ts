/**
 * Migration: Add CHECK constraints and performance indexes
 *
 * Adds data-integrity CHECK constraints to Gmail-related tables
 * and missing performance indexes. SQLite requires table recreation
 * to add CHECK constraints.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export const id = '20260214100000-add-check-constraints-and-indexes';

export function up(db: Database.Database): void {
  // --- ai_suggestions: add CHECK constraints ---
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_suggestions_new (
      id TEXT PRIMARY KEY,
      entity_id TEXT,
      suggestion_type TEXT NOT NULL CHECK(suggestion_type IN (
        'new_contact', 'update_contact', 'new_relation', 'merge_duplicate',
        'enrich_data', 'add_observation'
      )),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
        'pending', 'approved', 'dismissed', 'expired'
      )),
      confidence REAL NOT NULL DEFAULT 0.5 CHECK(confidence >= 0.0 AND confidence <= 1.0),
      source_context TEXT,
      suggested_data TEXT,
      reason TEXT,
      created_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT
    );
  `);

  // Copy existing data (if table exists)
  db.exec(`
    INSERT OR IGNORE INTO ai_suggestions_new
    SELECT * FROM ai_suggestions;
  `);

  db.exec(`
    DROP TABLE IF EXISTS ai_suggestions;
    ALTER TABLE ai_suggestions_new RENAME TO ai_suggestions;
  `);

  // --- dismissed_email_blocklist: add COLLATE NOCASE ---
  db.exec(`
    CREATE TABLE IF NOT EXISTS dismissed_email_blocklist_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL COLLATE NOCASE,
      reason TEXT,
      dismissed_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(email)
    );
  `);

  db.exec(`
    INSERT OR IGNORE INTO dismissed_email_blocklist_new (id, email, reason, dismissed_by, created_at)
    SELECT id, email, reason, dismissed_by, created_at FROM dismissed_email_blocklist;
  `);

  db.exec(`
    DROP TABLE IF EXISTS dismissed_email_blocklist;
    ALTER TABLE dismissed_email_blocklist_new RENAME TO dismissed_email_blocklist;
  `);

  // --- gmail_scan_state: add CHECK constraints + singleton ---
  db.exec(`
    CREATE TABLE IF NOT EXISTS gmail_scan_state_new (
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
    );
  `);

  db.exec(`
    INSERT OR IGNORE INTO gmail_scan_state_new
    SELECT * FROM gmail_scan_state;
  `);

  db.exec(`
    DROP TABLE IF EXISTS gmail_scan_state;
    ALTER TABLE gmail_scan_state_new RENAME TO gmail_scan_state;
  `);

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
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_suggestions_old (
      id TEXT PRIMARY KEY,
      entity_id TEXT,
      suggestion_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      confidence REAL NOT NULL DEFAULT 0.5,
      source_context TEXT,
      suggested_data TEXT,
      reason TEXT,
      created_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT
    );
  `);

  db.exec(`
    INSERT OR IGNORE INTO ai_suggestions_old SELECT * FROM ai_suggestions;
    DROP TABLE IF EXISTS ai_suggestions;
    ALTER TABLE ai_suggestions_old RENAME TO ai_suggestions;
  `);

  // Revert dismissed_email_blocklist (remove COLLATE NOCASE)
  db.exec(`
    CREATE TABLE IF NOT EXISTS dismissed_email_blocklist_old (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      reason TEXT,
      dismissed_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(email)
    );
  `);

  db.exec(`
    INSERT OR IGNORE INTO dismissed_email_blocklist_old (id, email, reason, dismissed_by, created_at)
    SELECT id, email, reason, dismissed_by, created_at FROM dismissed_email_blocklist;
    DROP TABLE IF EXISTS dismissed_email_blocklist;
    ALTER TABLE dismissed_email_blocklist_old RENAME TO dismissed_email_blocklist;
  `);

  // Revert gmail_scan_state (remove CHECK constraints)
  db.exec(`
    CREATE TABLE IF NOT EXISTS gmail_scan_state_old (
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
    );
  `);

  db.exec(`
    INSERT OR IGNORE INTO gmail_scan_state_old SELECT * FROM gmail_scan_state;
    DROP TABLE IF EXISTS gmail_scan_state;
    ALTER TABLE gmail_scan_state_old RENAME TO gmail_scan_state;
  `);

  // Drop indexes
  db.exec(`
    DROP INDEX IF EXISTS idx_ai_suggestions_status_source;
    DROP INDEX IF EXISTS idx_dismissed_blocklist_email;
    DROP INDEX IF EXISTS idx_gmail_scan_history_started_at;
  `);
}
