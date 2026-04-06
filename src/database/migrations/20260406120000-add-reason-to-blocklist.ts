// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add reason column to dismissed_email_blocklist
 *
 * PR 84 follow-up — the original blocklist migration omitted the reason
 * column that the SuggestionApprovalService and tests expect.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  // Check if reason column already exists (idempotent)
  const tableInfo = db
    .prepare("PRAGMA table_info('dismissed_email_blocklist')")
    .all() as Array<{ name: string }>;

  const hasReason = tableInfo.some((col) => col.name === 'reason');
  if (hasReason) {
    return;
  }

  db.exec(`
    ALTER TABLE dismissed_email_blocklist
    ADD COLUMN reason TEXT NOT NULL DEFAULT 'user_dismissed'
  `);
}

export async function down(db: Database.Database): Promise<void> {
  // SQLite doesn't support DROP COLUMN before 3.35; leave as no-op
  // The column will be dropped if the table is recreated
}
