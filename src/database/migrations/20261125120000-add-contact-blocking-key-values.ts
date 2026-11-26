// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * DW-340: every normalised email and phone of a contact as a blocking key.
 *
 * `contact_blocking_keys` holds one email and one phone per contact, so a
 * merge survivor was never keyed on the loser's other address, and a contact
 * with a work and a private email was found on only one of them. This child
 * table holds one row per (contact, kind, normalised value). The parent row's
 * `email_norm` / `phone_e164` columns stay and keep the single precedence
 * value.
 *
 * - The composite primary key makes a value unique per contact and kind.
 * - `idx_cbkv_kind_value` backs candidate lookup (`kind = ? AND value = ?`).
 * - The FK cascade removes the rows with a hard-deleted contact. Contacts are
 *   soft-deleted, so `BlockingKeyRepository.deleteByEntity` clears them too.
 *
 * DDL only: the sealed startup re-key job (DW-299) fills the table from each
 * contact's stored state. Forward-only and idempotent (`IF NOT EXISTS`).
 */

export function up(db: Database.Database): void {
  console.log('Creating contact_blocking_key_values table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_blocking_key_values (
      entity_id TEXT NOT NULL,
      kind      TEXT NOT NULL CHECK (kind IN ('email', 'phone')),
      value     TEXT NOT NULL,
      PRIMARY KEY (entity_id, kind, value),
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_cbkv_kind_value
      ON contact_blocking_key_values(kind, value);
  `);

  console.log('contact_blocking_key_values table + index created');
}

export function down(db: Database.Database): void {
  console.log('Dropping contact_blocking_key_values table...');
  db.exec(`DROP INDEX IF EXISTS idx_cbkv_kind_value;`);
  db.exec(`DROP TABLE IF EXISTS contact_blocking_key_values;`);
  console.log('contact_blocking_key_values table dropped');
}
