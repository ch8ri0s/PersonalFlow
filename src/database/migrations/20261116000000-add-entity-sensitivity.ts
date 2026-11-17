// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 72.1 (Epic 72, AD-22): `entity_sensitivity` satellite.
 *
 * Row presence means the entity (a Contact or Company) is Sensitive: kept
 * private from every AI assistant on the External Agent Surface. Unmarking
 * deletes the row. It is a satellite, not an entity property, so no property
 * merge, importer or agent write can set or clear it by accident. The FK
 * cascade removes the row only if the entity row is ever hard-deleted;
 * entities are soft-deleted today, so a soft-deleted entity keeps its row
 * (and merge undo relies on that). Story 72.5 builds
 * `AgentReadScope` from this table.
 */

export function up(db: Database.Database): void {
  console.log('Creating entity_sensitivity table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS entity_sensitivity (
      entity_id TEXT PRIMARY KEY,
      marked_at TEXT NOT NULL,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  console.log('entity_sensitivity table created');
}

export function down(db: Database.Database): void {
  console.log('Dropping entity_sensitivity table...');
  db.exec(`DROP TABLE IF EXISTS entity_sensitivity;`);
  console.log('entity_sensitivity table dropped');
}
