// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add dismissed_email_blocklist table
 *
 * Story 5.4: Review Gmail Suggestions
 * Stores email addresses that have been dismissed to prevent re-suggesting.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS dismissed_email_blocklist (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
      dismissed_by TEXT,
      suggestion_id TEXT,

      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE SET NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_dismissed_email_blocklist_email
    ON dismissed_email_blocklist(email);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP INDEX IF EXISTS idx_dismissed_email_blocklist_email;
    DROP TABLE IF EXISTS dismissed_email_blocklist;
  `);
}
