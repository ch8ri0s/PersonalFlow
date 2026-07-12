// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 52.5 (Phase A): per-field pin store backing the read-time
 * survivorship engine's "pin always wins" rule. A pin overrides whatever
 * source-priority/recency ordering would otherwise pick for
 * (entity_id, field). This is additive infrastructure only — no read path
 * or merge path consumes it yet (that wiring is Phase B).
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating contact_field_pins table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_field_pins (
      entity_id  TEXT    NOT NULL,
      field      TEXT    NOT NULL,
      value      TEXT,
      pinned_at  INTEGER NOT NULL,
      PRIMARY KEY (entity_id, field),
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);

  console.log('contact_field_pins table created successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping contact_field_pins table...');

  db.exec(`DROP TABLE IF EXISTS contact_field_pins;`);

  console.log('contact_field_pins table dropped');
}
