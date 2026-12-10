// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 89.5 (FR-L11, AD-31): "Last contacted" counts only what the user or an
 * assistant recorded.
 *
 * Recomputes `entities.last_interaction_at` / `last_interaction_type` from
 * `contact_interactions` rows whose source is NOT hidden, with the same
 * newest-row pick as the 55.5 backfill (`ORDER BY occurred_at DESC,
 * source DESC, id DESC`). A contact left with no such row goes back to NULL.
 * Hidden-source rows stay in `contact_interactions` (the contact's history).
 *
 * Every row with a stale value or a recorded interaction is recomputed,
 * whatever its `is_current`: a contact restored later must not bring back a
 * Gmail date.
 *
 * Self-contained (native ESM, no app value-imports), so the hidden list is a
 * frozen snapshot of `HIDDEN_SOURCES` (`src/shared/hiddenSources.ts`) as of
 * 2026-12-10. Runtime code reads the live constant; do not edit this copy.
 *
 * Historical assistant rows stored with source `gmail` cannot be told apart
 * from Gmail-scan rows and are excluded too (DW-1120).
 */
const HIDDEN_SOURCES_SNAPSHOT = ['gmail', 'linkedin', 'calendar', 'outlook'];

export function up(db: Database.Database): void {
  const hidden = JSON.stringify(HIDDEN_SOURCES_SNAPSHOT);
  db.prepare(
    `
    UPDATE entities
    SET (last_interaction_at, last_interaction_type) = (
      SELECT ci.occurred_at, ci.interaction_type
      FROM contact_interactions ci
      WHERE ci.contact_id = entities.id
        AND lower(trim(ci.source)) NOT IN (SELECT value FROM json_each(?))
      ORDER BY ci.occurred_at DESC, ci.source DESC, ci.id DESC
      LIMIT 1
    )
    WHERE last_interaction_at IS NOT NULL
       OR EXISTS (
         SELECT 1
         FROM contact_interactions ci
         WHERE ci.contact_id = entities.id
           AND lower(trim(ci.source)) NOT IN (SELECT value FROM json_each(?))
       )
  `
  ).run(hidden, hidden);
}

/**
 * No-op: the hidden-source values this migration cleared are not stored
 * anywhere else, and the rows they came from are still in
 * `contact_interactions`. Re-running the 55.5 backfill query would restore
 * them if ever needed.
 */
export function down(_db: Database.Database): void {
  // Intentionally empty (see above).
}
