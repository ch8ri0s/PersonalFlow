// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 55.5 (Epic 55 — Freshness Cockpit): denormalize the most-recent
 * interaction onto `entities` for the LIVE query path.
 *
 * The live contact list sorts via `kg:entity:getByType` → `EntityQueryBuilder`
 * over `entities` (NOT `contact_list_cache`, which is the dead path). To make
 * "sort by last interaction" real where users actually see it, this mirrors
 * 55.3's `last_verified_at` treatment: two denormalized columns on `entities`
 * plus an index that serves the `ORDER BY last_interaction_at DESC` sort.
 *
 * - `last_interaction_at`   — MAX `occurred_at` of the contact's interactions.
 * - `last_interaction_type` — the `interaction_type` of that most-recent row
 *   (55.4 vocabulary: `'email'` / `'meeting'`).
 *
 * Backfill seeds each contact from 55.4's `contact_interactions` table (added by
 * `20260713010000-add-contact-interactions`). Contacts with no interactions stay
 * NULL — correctly "never interacted", which the sort places last. Incremental
 * maintenance thereafter is a single MAX-guarded UPDATE inside
 * `ContactInteractionRepository.recordInteraction` (the one choke point both the
 * Gmail and Calendar ingestion paths flow through).
 *
 * The index serves the interaction-recency order/range so the sort stays under
 * NFR-AR5's <200ms @ 5k budget instead of full-scanning.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Adding entities.last_interaction_at / last_interaction_type...');

  db.exec(`ALTER TABLE entities ADD COLUMN last_interaction_at TEXT;`);
  db.exec(`ALTER TABLE entities ADD COLUMN last_interaction_type TEXT;`);

  console.log('Backfilling last_interaction_at from contact_interactions...');

  db.exec(`
    UPDATE entities
    SET (last_interaction_at, last_interaction_type) = (
      SELECT ci.occurred_at, ci.interaction_type
      FROM contact_interactions ci
      WHERE ci.contact_id = entities.id
      ORDER BY ci.occurred_at DESC, ci.source DESC, ci.id DESC
      LIMIT 1
    )
    WHERE EXISTS (
      SELECT 1
      FROM contact_interactions ci
      WHERE ci.contact_id = entities.id
    );
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_last_interaction
      ON entities(last_interaction_at);
  `);

  console.log('entities last-interaction columns added, backfilled, indexed');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping entities last-interaction columns + index...');

  db.exec(`DROP INDEX IF EXISTS idx_entities_last_interaction;`);
  db.exec(`ALTER TABLE entities DROP COLUMN last_interaction_type;`);
  db.exec(`ALTER TABLE entities DROP COLUMN last_interaction_at;`);

  console.log('entities last-interaction columns dropped');
}
