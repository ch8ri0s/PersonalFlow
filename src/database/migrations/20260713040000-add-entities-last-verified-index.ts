// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: index `entities.last_verified_at` (Story 55.3 — Freshness Cockpit).
 *
 * Story 55.1 added the `last_verified_at` column but deliberately skipped an
 * index (the original plan denormalized staleness into `contact_list_cache`).
 * Story 55.3 (Option A) surfaces staleness on the LIVE query path
 * (`kg:entity:getByType` → `EntityQueryBuilder` over `entities`), so the
 * staleness sort (`ORDER BY … last_verified_at ASC`) and the "unverified 6+
 * months" filter (`last_verified_at IS NULL OR last_verified_at < ?`) run
 * against `entities` directly. This index serves that order/range so the
 * queries stay under NFR-AR5's <200ms @ 5k budget instead of full-scanning.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_last_verified
      ON entities(last_verified_at);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP INDEX IF EXISTS idx_entities_last_verified;
  `);
}
