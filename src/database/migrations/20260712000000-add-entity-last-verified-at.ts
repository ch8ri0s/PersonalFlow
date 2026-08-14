// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 55.1 (Epic 55 — Freshness Cockpit): `last_verified_at` foundation column.
 *
 * Adds a dedicated verification timestamp to `entities`, distinct from
 * `updated_at`. It is written ONLY by real verification events (LinkedIn
 * embedded-tab checks/applies, capture applies, explicit "mark verified") via a
 * dedicated write path — never by the generic entity-update SET clause. This is
 * the column every later Epic 55 story reads (reconnect ranker 55.2, staleness
 * sort/tile/re-check-queue 55.3). Keeping it off the generic update path is what
 * makes staleness mean "last verified," not "last touched".
 *
 * Backfill seeds initial values from existing LinkedIn-diff observations
 * (`linkedin_diff_checked` / `linkedin_diff_applied`) using `observed_at`, which
 * `ObservationRepository.create()` populates on every write. Entities with no
 * such observation stay NULL — correctly "never verified".
 *
 * No index is added here: Story 55.3 denormalizes `last_verified_at` into
 * `contact_list_cache` and indexes it there (`idx_contact_cache_last_verified`),
 * which is where the list sort/filter runs. An index on `entities` would be
 * unused by that path.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Adding entities.last_verified_at column...');

  db.exec(`ALTER TABLE entities ADD COLUMN last_verified_at DATETIME;`);

  console.log(
    'Backfilling last_verified_at from LinkedIn-diff observations...'
  );

  db.exec(`
    UPDATE entities
    SET last_verified_at = (
      SELECT MAX(o.observed_at)
      FROM observations o
      WHERE o.entity_id = entities.id
        AND o.observation_type IN ('linkedin_diff_checked', 'linkedin_diff_applied')
    )
    WHERE EXISTS (
      SELECT 1
      FROM observations o
      WHERE o.entity_id = entities.id
        AND o.observation_type IN ('linkedin_diff_checked', 'linkedin_diff_applied')
    );
  `);

  console.log('entities.last_verified_at added and backfilled');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping entities.last_verified_at column...');

  db.exec(`ALTER TABLE entities DROP COLUMN last_verified_at;`);

  console.log('entities.last_verified_at dropped');
}
