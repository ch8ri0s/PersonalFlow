// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add gmail_scan_state and gmail_scan_history tables
 *
 * Story 5.6: Refresh Gmail Import
 * Stores scan state for resume capability and scan history for audit.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS gmail_scan_state (
      id INTEGER PRIMARY KEY DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'idle',
      started_at TEXT,
      last_page_token TEXT,
      emails_scanned INTEGER DEFAULT 0,
      contacts_found INTEGER DEFAULT 0,
      last_error TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gmail_scan_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      emails_scanned INTEGER NOT NULL DEFAULT 0,
      contacts_discovered INTEGER NOT NULL DEFAULT 0,
      contacts_skipped_duplicate INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL
    );

    INSERT OR IGNORE INTO gmail_scan_state (id) VALUES (1);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP TABLE IF EXISTS gmail_scan_history;
    DROP TABLE IF EXISTS gmail_scan_state;
  `);
}
