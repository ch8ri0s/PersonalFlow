// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS entity_field_provenance (
      entity_id  TEXT    NOT NULL,
      field      TEXT    NOT NULL,
      source     TEXT    NOT NULL,
      confidence REAL    NOT NULL,
      set_at     INTEGER NOT NULL,
      PRIMARY KEY (entity_id, field),
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_efp_entity_id ON entity_field_provenance(entity_id)`
  );
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`DROP TABLE IF EXISTS entity_field_provenance`);
}
