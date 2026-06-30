// SPDX-License-Identifier: EUPL-1.2
/**
 * Create imessage_sync_state table for operational iMessage discovery metadata.
 *
 * ARCHITECTURAL DECISION: ADR-003 (same rationale as apple_sync_state)
 * Sync state is operational metadata, NOT business data, so it lives in a
 * dedicated table rather than the Knowledge Graph:
 *   1. Never shown to users as a graph entity
 *   2. Platform-specific implementation detail (macOS Messages chat.db)
 *   3. High-frequency updates (every discovery sync)
 *   4. Performance: dedicated columns/indexes beat JSON extraction
 *
 * PURPOSE
 * Maps each iMessage "handle" (a phone number in E.164 or an Apple ID email)
 * we have seen in the local Messages database to its discovery state:
 *   - 'new'      : an unknown participant surfaced for user review
 *   - 'imported' : the user accepted it and a Contact entity was created/linked
 *   - 'ignored'  : the user dismissed it; it stays suppressed on future syncs
 *
 * `last_seen_rowid` stores the maximum Messages `message.ROWID` observed for the
 * handle, the direct analog of Apple Contacts' `change_token` — it lets the next
 * sync fetch only conversations newer than what we already processed.
 *
 * Type: BetterSqlite3 to match the migration runner (createMigrator wraps each
 * up()/down() in its own transaction — do NOT open a transaction here).
 */
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

export async function up(db: Database): Promise<void> {
  console.log('Creating imessage_sync_state table (operational metadata)...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS imessage_sync_state (
      id TEXT PRIMARY KEY,
      handle TEXT UNIQUE NOT NULL,
      normalized_identifier TEXT NOT NULL,
      identifier_kind TEXT NOT NULL CHECK(identifier_kind IN ('phone', 'email')),
      display_name TEXT,
      contact_id TEXT,
      last_seen_rowid INTEGER NOT NULL DEFAULT 0,
      message_count INTEGER NOT NULL DEFAULT 0,
      last_message_at DATETIME,
      status TEXT NOT NULL CHECK(status IN ('new', 'imported', 'ignored')),
      last_synced DATETIME NOT NULL,
      metadata TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE SET NULL
    )
  `);
  console.log('✓ imessage_sync_state table created');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_imessage_sync_status
    ON imessage_sync_state(status);
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_imessage_sync_contact
    ON imessage_sync_state(contact_id);
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_imessage_sync_normalized
    ON imessage_sync_state(normalized_identifier);
  `);

  console.log('✅ imessage_sync_state table created successfully (ADR-003 compliant)');
}

export async function down(db: Database): Promise<void> {
  console.log('Dropping imessage_sync_state table...');
  db.exec(`DROP TABLE IF EXISTS imessage_sync_state;`);
  console.log('✓ imessage_sync_state table dropped');
}
