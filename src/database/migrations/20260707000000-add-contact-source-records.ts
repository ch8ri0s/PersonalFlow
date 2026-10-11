// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 52.1 (Phase A): raw source-record layer.
 *
 * Introduces `contact_source_records`, a per-connector append/replace store
 * of the raw payload a connector (LinkedIn, Gmail, Apple Contacts, manual)
 * last observed for a given entity. This is additive infrastructure only —
 * no existing connector, handler, or service writes to it yet (that wiring
 * is Phase B). The UNIQUE(connector, remote_id) constraint is the anchor for
 * idempotent per-connector upserts; `entity_id` cascades on entity deletion.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating contact_source_records table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_source_records (
      id           TEXT PRIMARY KEY,
      entity_id    TEXT NOT NULL,
      connector    TEXT NOT NULL,
      remote_id    TEXT,
      payload      TEXT NOT NULL,
      provenance   TEXT NOT NULL,
      observed_at  INTEGER NOT NULL,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      UNIQUE (connector, remote_id)
    )
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_source_records_entity
      ON contact_source_records(entity_id);
    CREATE INDEX IF NOT EXISTS idx_contact_source_records_conn_remote
      ON contact_source_records(connector, remote_id);
  `);

  console.log('contact_source_records table created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping contact_source_records table...');

  db.exec(`DROP TABLE IF EXISTS contact_source_records;`);

  console.log('contact_source_records table dropped');
}
