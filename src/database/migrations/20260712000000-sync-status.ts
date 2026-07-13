// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.1 (FR-AR19): create the `sync_status` base-snapshot table for the
 * shared, provider-agnostic two-way sync engine (`src/services/kg/sync/`).
 *
 * This is the vdirsyncer-style "status DB": the base snapshot captured after
 * the last successful sync, from which the engine classifies every ident. It
 * is EUPL-1.2 shared core — both the Apple (Epic 53) and Outlook (Epic 54)
 * connectors run on it, so it is licensed shared, not commercial.
 *
 * Column names are the FR-AR19 contract exactly (remote_ref / remote_version /
 * local_version / content_hash_remote / content_hash_local / tombstoned_at).
 * Forward-only: this does NOT retro-fit `apple_sync_state` — that table is
 * migrated into `sync_status` later, in Story 53.6.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating sync_status base-snapshot table (Story 53.1)...');

  // Multi-statement DDL via exec() (not prepare/run).
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_status (
      source              TEXT NOT NULL,
      ident               TEXT NOT NULL,
      remote_ref          TEXT,
      remote_version      TEXT,
      local_version       TEXT,
      content_hash_remote TEXT,
      content_hash_local  TEXT,
      tombstoned_at       DATETIME,
      created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (source, ident)
    );

    CREATE INDEX IF NOT EXISTS idx_sync_status_source_tombstoned
      ON sync_status(source, tombstoned_at);
  `);

  console.log('sync_status table created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping sync_status table...');

  db.exec(`DROP TABLE IF EXISTS sync_status;`);

  console.log('sync_status table dropped');
}
