// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Typed records, slice 1a (ADR-0047 — Proposed in PR #975).
 *
 * One row per CURRENT custom-attribute value. History is not stored here:
 * each write appends a `field_update` observation in the same transaction
 * (ADR-0048). Only the attribute value service writes this table.
 *
 * `value_set_at` is epoch ms UTC (when the current value began); `set_by` is
 * `'user' | 'import:<id>' | 'merge:<id>' | 'agent:<host_id>' | 'system'`.
 */

export function up(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS entity_attribute_values (
      entity_id      TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      attribute_id   TEXT NOT NULL REFERENCES attribute_definitions(id) ON DELETE CASCADE,
      value_text     TEXT,
      value_number   REAL,
      value_json     TEXT,
      value_set_at   INTEGER NOT NULL,
      set_by         TEXT NOT NULL,
      PRIMARY KEY (entity_id, attribute_id),
      CHECK (value_text IS NOT NULL OR value_number IS NOT NULL OR value_json IS NOT NULL)
    );
    CREATE INDEX IF NOT EXISTS idx_eav_attr_text
      ON entity_attribute_values(attribute_id, value_text);
    CREATE INDEX IF NOT EXISTS idx_eav_attr_number
      ON entity_attribute_values(attribute_id, value_number);
  `);
}

export function down(db: Database.Database): void {
  db.exec(`DROP TABLE IF EXISTS entity_attribute_values;`);
}
