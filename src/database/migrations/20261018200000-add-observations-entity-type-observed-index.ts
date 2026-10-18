// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: field-history index on `observations` (Epic 40 Story 40.2,
 * ADR-0048 decision 6).
 *
 * `field_update` observations are the single value history for built-in and
 * custom fields. The history reader asks for one entity's rows of one type,
 * newest first:
 *
 *   WHERE entity_id = ? AND observation_type = 'field_update'
 *   ORDER BY observed_at DESC
 *
 * `(entity_id, observation_type, observed_at DESC)` serves the filter and the
 * sort. It replaces the narrower `(entity_id, observed_at)` index the original
 * Story 40.2 text specified, which was never shipped.
 *
 * No backfill: the log begins when this ships ("fresh start"). `IF NOT EXISTS`
 * keeps it safe if a concurrent change ships the same index first.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_observations_entity_type_observed
      ON observations(entity_id, observation_type, observed_at DESC);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`DROP INDEX IF EXISTS idx_observations_entity_type_observed;`);
}
