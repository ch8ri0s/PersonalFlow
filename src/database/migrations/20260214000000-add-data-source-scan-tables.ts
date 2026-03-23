// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add generic data_source_scan_state and data_source_scan_history tables
 *
 * Story 5.9: Data Source Scan Adapter — Backend Architecture
 * Replaces gmail-specific scan tables with source-generic equivalents.
 * Migrates existing gmail_scan_state data with source_id = 'gmail'.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    -- Generic scan state table (replaces gmail_scan_state)
    CREATE TABLE IF NOT EXISTS data_source_scan_state (
      source_id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'idle',
      started_at TEXT,
      last_page_token TEXT,
      items_scanned INTEGER DEFAULT 0,
      contacts_found INTEGER DEFAULT 0,
      last_error TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Generic scan history table (replaces gmail_scan_history)
    CREATE TABLE IF NOT EXISTS data_source_scan_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      items_scanned INTEGER NOT NULL DEFAULT 0,
      contacts_discovered INTEGER NOT NULL DEFAULT 0,
      contacts_skipped_duplicate INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL
    );

    -- Index for querying history by source
    CREATE INDEX IF NOT EXISTS idx_data_source_scan_history_source
      ON data_source_scan_history(source_id);
  `);

  // Migrate existing gmail_scan_state data if it exists
  try {
    const hasGmailState = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='gmail_scan_state'"
      )
      .get();

    if (hasGmailState) {
      const gmailState = db
        .prepare('SELECT * FROM gmail_scan_state WHERE id = 1')
        .get() as any;
      if (gmailState) {
        db.prepare(
          `
          INSERT OR REPLACE INTO data_source_scan_state
            (source_id, status, started_at, last_page_token, items_scanned, contacts_found, last_error, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).run(
          'gmail',
          gmailState.status || 'idle',
          gmailState.started_at || null,
          gmailState.last_page_token || null,
          gmailState.emails_scanned || 0,
          gmailState.contacts_found || 0,
          gmailState.last_error || null,
          gmailState.updated_at || new Date().toISOString()
        );
      }
    }
  } catch {
    // Fresh install — no gmail_scan_state to migrate, that's fine
  }

  // Migrate existing gmail_scan_history data if it exists
  try {
    const hasGmailHistory = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='gmail_scan_history'"
      )
      .get();

    if (hasGmailHistory) {
      db.prepare(
        `
        INSERT INTO data_source_scan_history
          (source_id, started_at, completed_at, items_scanned, contacts_discovered, contacts_skipped_duplicate, status)
        SELECT
          'gmail', started_at, completed_at, emails_scanned, contacts_discovered, contacts_skipped_duplicate, status
        FROM gmail_scan_history
      `
      ).run();
    }
  } catch {
    // Fresh install — no gmail_scan_history to migrate
  }
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP INDEX IF EXISTS idx_data_source_scan_history_source;
    DROP TABLE IF EXISTS data_source_scan_history;
    DROP TABLE IF EXISTS data_source_scan_state;
  `);
}
