// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 53.7 (Task 5, AC5) — poison-item quarantine columns on `sync_status`.
 *
 * A per-item that fails every run would otherwise HOLD the connector cursor
 * forever (existing 53.1 behaviour: any per-item failure withholds `newToken`),
 * blocking every other item behind it. Quarantine breaks that deadlock: after
 * N consecutive failed runs the SyncEngine parks the item and lets the cursor
 * advance for the healthy remainder.
 *
 *  - `failure_count`: consecutive failed runs for this `(source, ident)`.
 *    Success resets it to 0; the engine quarantines when it reaches the cap.
 *  - `quarantined_at`: a display-only marker. The engine's DECISION is purely
 *    `quarantined_at IS NOT NULL` — it is NEVER compared as a wall clock
 *    (NFR-AR3), exactly like `tombstoned_at`.
 *
 * Both are plain `ALTER TABLE ADD COLUMN` adds (no generated columns), applied
 * to the shared `sync_status` table (Story 53.1). Additive and reversible.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Adding sync_status quarantine columns (Story 53.7 AC5)...');

  // Multi-statement DDL via exec(); two plain column adds.
  db.exec(`
    ALTER TABLE sync_status ADD COLUMN failure_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE sync_status ADD COLUMN quarantined_at TEXT;
  `);

  console.log('sync_status quarantine columns added');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping sync_status quarantine columns...');

  db.exec(`
    ALTER TABLE sync_status DROP COLUMN quarantined_at;
    ALTER TABLE sync_status DROP COLUMN failure_count;
  `);

  console.log('sync_status quarantine columns dropped');
}
