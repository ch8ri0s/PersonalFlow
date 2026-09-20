// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 54.0 AC1/AC2 — source scoping, phase 1 of 2.
 *
 * Adds `source` to `contact_source_records` and moves identity from
 * `UNIQUE(connector, remote_id)` to `UNIQUE(source, remote_id)`. SQLite cannot
 * drop a UNIQUE constraint, so this is a table rebuild.
 *
 * `connector` is deliberately KEPT and untouched: it is the provenance key
 * that feeds `connectorToSource` -> `MergeSource` -> survivorship priority in
 * `candidateOrdering.ts`, plus `FellegiSunterMatcher.sameSource`. Widening it
 * to an account-qualified value would fail the connector-shaped lookup in the
 * priority table and SILENTLY DEMOTE the candidate rather than erroring.
 * `source` is a separate concept: which delta stream owns this ident.
 *
 * Safety: the backfill sets `source = connector`, so `(source, remote_id)` is
 * byte-identical to the old `(connector, remote_id)`. The new constraint
 * therefore admits exactly the rows the old one did and cannot fail against a
 * live database. Asserted by test, not left as reasoning.
 */
export async function up(db: Database.Database): Promise<void> {
  console.log('Adding source to contact_source_records (table rebuild)...');

  // The migration runner (src/database/migrationConfig.ts:194) already wraps
  // this call in BEGIN/COMMIT and documents that migrations must not open
  // their own transaction, so this body is a plain exec. No foreign_keys
  // toggle is needed either: `contact_source_records` is a leaf table — no
  // other table references it — so dropping and renaming it cannot orphan an
  // inbound FK. Its own outbound FK to `entities` is recreated on the new
  // table.
  db.exec(`
    CREATE TABLE contact_source_records_new (
      id           TEXT PRIMARY KEY,
      entity_id    TEXT NOT NULL,
      connector    TEXT NOT NULL,
      source       TEXT NOT NULL,
      remote_id    TEXT,
      payload      TEXT NOT NULL,
      provenance   TEXT NOT NULL,
      observed_at  INTEGER NOT NULL,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      UNIQUE (source, remote_id)
    );

    INSERT INTO contact_source_records_new
      (id, entity_id, connector, source, remote_id, payload, provenance,
       observed_at, created_at, updated_at)
    SELECT
       id, entity_id, connector, connector, remote_id, payload, provenance,
       observed_at, created_at, updated_at
    FROM contact_source_records;

    DROP TABLE contact_source_records;
    ALTER TABLE contact_source_records_new RENAME TO contact_source_records;

    CREATE INDEX IF NOT EXISTS idx_contact_source_records_entity
      ON contact_source_records(entity_id);
    CREATE INDEX IF NOT EXISTS idx_contact_source_records_conn_remote
      ON contact_source_records(connector, remote_id);
  `);

  console.log('contact_source_records now keyed on (source, remote_id)');
}

/**
 * Reverses the rebuild. Rows whose `source` diverged from `connector` (i.e.
 * multi-account rows written after this migration) collapse back onto the
 * connector key and MAY collide — that is inherent to reverting a widening,
 * and is why `down()` is a development affordance, not a production path.
 */
export async function down(db: Database.Database): Promise<void> {
  console.log('Reverting contact_source_records to (connector, remote_id)...');

  // The migration runner (src/database/migrationConfig.ts:239) already wraps
  // this call in BEGIN/COMMIT and documents that migrations must not open
  // their own transaction, so this body is a plain exec. No foreign_keys
  // toggle is needed either: `contact_source_records` is a leaf table — no
  // other table references it — so dropping and renaming it cannot orphan an
  // inbound FK. Its own outbound FK to `entities` is recreated on the new
  // table.
  db.exec(`
    CREATE TABLE contact_source_records_old (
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
    );

    INSERT INTO contact_source_records_old
      (id, entity_id, connector, remote_id, payload, provenance,
       observed_at, created_at, updated_at)
    SELECT
       id, entity_id, connector, remote_id, payload, provenance,
       observed_at, created_at, updated_at
    FROM contact_source_records;

    DROP TABLE contact_source_records;
    ALTER TABLE contact_source_records_old RENAME TO contact_source_records;

    CREATE INDEX IF NOT EXISTS idx_contact_source_records_entity
      ON contact_source_records(entity_id);
    CREATE INDEX IF NOT EXISTS idx_contact_source_records_conn_remote
      ON contact_source_records(connector, remote_id);
  `);

  console.log('contact_source_records reverted');
}
