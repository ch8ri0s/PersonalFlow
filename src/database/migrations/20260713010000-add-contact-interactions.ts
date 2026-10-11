// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 55.4 (Epic 55 — Freshness Cockpit): `contact_interactions` store.
 *
 * The durable, idempotent, provenance-carrying record of "when did I last
 * interact with this contact" — the interaction-recency axis that complements
 * 55.1's verification-recency (`last_verified_at`). Fed from (1) the existing
 * single Gmail envelope pass (`EmailMetadataTagWorkflow.runBatch`) and (2) the
 * calendar sync path (`CalendarSyncService.processEvent`). Story 55.5 later
 * denormalizes the latest-per-contact value into
 * `contact_list_cache.last_interaction_date`; 55.2's reconnect ranker already
 * reads it opportunistically.
 *
 * Idempotency is the load-bearing property: the UNIQUE index on
 * `(contact_id, source, source_ref)` backs `INSERT … ON CONFLICT … DO NOTHING`,
 * so re-scanning an overlapping Gmail window or re-syncing a calendar range is a
 * no-op for already-seen refs and never moves a timestamp.
 *
 * Privacy: rows store ONLY the contact id, source, interaction type, timestamp,
 * and an opaque source ref (Gmail messageId / calendar externalId). No subject,
 * body, or email address is ever persisted here.
 *
 * The `idx_contact_interactions_latest(contact_id, occurred_at DESC)` index
 * keeps the "latest per contact" read (`getLatestInteraction`) an index seek for
 * 55.2/55.5 consumers.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating contact_interactions table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_interactions (
      id               TEXT PRIMARY KEY,
      contact_id       TEXT NOT NULL,
      source           TEXT NOT NULL,
      interaction_type TEXT NOT NULL,
      occurred_at      TEXT NOT NULL,
      source_ref       TEXT NOT NULL,
      created_at       TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_interactions_dedup
      ON contact_interactions(contact_id, source, source_ref);
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_interactions_latest
      ON contact_interactions(contact_id, occurred_at DESC);
  `);

  console.log('contact_interactions table + indexes created');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping contact_interactions table...');

  db.exec(`DROP INDEX IF EXISTS idx_contact_interactions_latest;`);
  db.exec(`DROP INDEX IF EXISTS idx_contact_interactions_dedup;`);
  db.exec(`DROP TABLE IF EXISTS contact_interactions;`);

  console.log('contact_interactions table dropped');
}
