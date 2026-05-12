// SPDX-License-Identifier: EUPL-1.2
/**
 * Create entity_field_provenance cache table.
 *
 * Persisted form of GoldenRecordBuilder.fieldSources — tracks which source
 * contributed each field value for an entity. This is a **cache** that can be
 * rebuilt from observations at any time. Powers the "where did this value come
 * from?" UI and source-attribution badges in the merge view.
 */
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

export async function up(db: Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS entity_field_provenance (
      entity_id TEXT NOT NULL,
      field_path TEXT NOT NULL,
      value JSON,
      source TEXT,
      hlc TEXT,
      observation_id TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(entity_id, field_path),
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_efp_source
    ON entity_field_provenance(source)
    WHERE source IS NOT NULL;
  `);

  // eslint-disable-next-line no-console
  console.log('[add-field-provenance-cache] migration complete');
}

export async function down(db: Database): Promise<void> {
  db.exec('DROP INDEX IF EXISTS idx_efp_source;');
  db.exec('DROP TABLE IF EXISTS entity_field_provenance;');
  // eslint-disable-next-line no-console
  console.log('[add-field-provenance-cache] rolled back');
}
