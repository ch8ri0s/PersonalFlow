// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: add `job_change_hint_suppressions` table (Story 55.6).
 *
 * Dismissing a job-change hint writes a permanent suppression keyed by
 * `(contact_id, sender_domain)` so the same mismatch never nags twice. Mirrors
 * the `dismissed_email_blocklist` shape (`20260211000000`) but with a composite
 * unique key instead of a single-column one.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS job_change_hint_suppressions (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      sender_domain TEXT NOT NULL,
      dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
      dismissed_by TEXT,
      suggestion_id TEXT,

      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE SET NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_job_change_hint_suppressions_pair
      ON job_change_hint_suppressions(contact_id, sender_domain);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP INDEX IF EXISTS idx_job_change_hint_suppressions_pair;
    DROP TABLE IF EXISTS job_change_hint_suppressions;
  `);
}
