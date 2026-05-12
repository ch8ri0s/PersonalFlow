// SPDX-License-Identifier: EUPL-1.2
/**
 * Create source_cursors table for generalized sync state tracking.
 *
 * Replaces the need for per-source `*_sync_state` tables for new integrations
 * (Google Calendar, Gmail cursor, LinkedIn). Apple's `apple_sync_state` stays
 * untouched per ADR-003 (bidirectional sync justifies a dedicated table).
 */
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

export async function up(db: Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS source_cursors (
      source TEXT NOT NULL,
      source_account TEXT NOT NULL,
      cursor_type TEXT NOT NULL,
      cursor_value TEXT,
      last_synced DATETIME,
      hlc_at_sync TEXT,
      metadata JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(source, source_account, cursor_type)
    );
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_source_cursors_last_synced
    ON source_cursors(source, last_synced DESC);
  `);

  // eslint-disable-next-line no-console
  console.log('[create-source-cursors-table] migration complete');
}

export async function down(db: Database): Promise<void> {
  db.exec('DROP INDEX IF EXISTS idx_source_cursors_last_synced;');
  db.exec('DROP TABLE IF EXISTS source_cursors;');
  // eslint-disable-next-line no-console
  console.log('[create-source-cursors-table] rolled back');
}
