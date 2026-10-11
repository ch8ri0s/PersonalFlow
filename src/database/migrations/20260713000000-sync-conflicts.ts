// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.2 (FR-AR20): create the `sync_conflicts` table -- durable storage
 * for a both-changed-with-divergent-content outcome the shared, provider-
 * agnostic sync engine (`src/services/kg/sync/`) surfaces but does not
 * persist (Story 53.1). This is EUPL-1.2 shared core -- both the Apple
 * (Epic 53) and Outlook (Epic 54) connectors run on it.
 *
 * One open conflict per `(source, ident)`: enforced via a PARTIAL UNIQUE
 * INDEX on `status = 'open'` rather than a plain UNIQUE constraint, so a
 * resolved/superseded row never blocks a brand-new open conflict for the
 * same item from being recorded later.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating sync_conflicts table (Story 53.2)...');

  // Multi-statement DDL via exec() (not prepare/run).
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_conflicts (
      id             TEXT PRIMARY KEY,
      source         TEXT NOT NULL,
      ident          TEXT NOT NULL,
      base_payload   TEXT,
      local_payload  TEXT NOT NULL,
      remote_payload TEXT NOT NULL,
      local_version  TEXT,
      remote_version TEXT,
      status         TEXT NOT NULL DEFAULT 'open'
                        CHECK(status IN ('open', 'resolved', 'superseded')),
      resolution     TEXT
                        CHECK(resolution IN ('prefer_local', 'prefer_remote', 'review', 'manual')),
      resolved_at    DATETIME,
      created_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at     DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- One OPEN conflict per (source, ident) -- a resolved/superseded row does
    -- not block a fresh conflict from being recorded for the same item.
    CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_conflicts_open_unique
      ON sync_conflicts(source, ident)
      WHERE status = 'open';

    -- Review Inbox query pattern: "give me every open conflict" and
    -- "every open conflict for this source".
    CREATE INDEX IF NOT EXISTS idx_sync_conflicts_status
      ON sync_conflicts(status);

    CREATE INDEX IF NOT EXISTS idx_sync_conflicts_source_status
      ON sync_conflicts(source, status);
  `);

  console.log('sync_conflicts table created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping sync_conflicts table...');

  db.exec(`DROP TABLE IF EXISTS sync_conflicts;`);

  console.log('sync_conflicts table dropped');
}
