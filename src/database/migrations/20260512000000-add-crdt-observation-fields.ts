// SPDX-License-Identifier: EUPL-1.2
/**
 * Extend observations table with CRDT and source-attribution columns.
 *
 * Fixes the schema/interface mismatch: ObservationRepository.ts declares
 * `source`, `category`, `content`, `inference_model`, `evidence`, `created_by`
 * but these columns never existed in the table. Also adds CRDT columns for
 * the observation-as-source-of-truth architecture (field_path, op, hlc, etc.).
 *
 * All columns are nullable — existing rows are unaffected.
 */
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

interface ColumnSpec {
  name: string;
  sql: string;
}

const COLUMNS: ColumnSpec[] = [
  // Fix ObservationRepository interface mismatch
  {
    name: 'source',
    sql: 'ALTER TABLE observations ADD COLUMN source TEXT;',
  },
  {
    name: 'category',
    sql: 'ALTER TABLE observations ADD COLUMN category TEXT;',
  },
  {
    name: 'content',
    sql: 'ALTER TABLE observations ADD COLUMN content TEXT;',
  },
  {
    name: 'properties',
    sql: 'ALTER TABLE observations ADD COLUMN properties JSON;',
  },
  {
    name: 'inference_model',
    sql: 'ALTER TABLE observations ADD COLUMN inference_model TEXT;',
  },
  {
    name: 'evidence',
    sql: 'ALTER TABLE observations ADD COLUMN evidence TEXT;',
  },
  {
    name: 'created_by',
    sql: 'ALTER TABLE observations ADD COLUMN created_by TEXT;',
  },
  // CRDT-specific columns
  {
    name: 'source_record_id',
    sql: 'ALTER TABLE observations ADD COLUMN source_record_id TEXT;',
  },
  {
    name: 'field_path',
    sql: 'ALTER TABLE observations ADD COLUMN field_path TEXT;',
  },
  {
    name: 'op',
    sql: "ALTER TABLE observations ADD COLUMN op TEXT CHECK(op IN ('assert','retract'));",
  },
  {
    name: 'hlc',
    sql: 'ALTER TABLE observations ADD COLUMN hlc TEXT;',
  },
  {
    name: 'causal_context',
    sql: 'ALTER TABLE observations ADD COLUMN causal_context JSON;',
  },
  {
    name: 'superseded_by',
    sql: 'ALTER TABLE observations ADD COLUMN superseded_by TEXT;',
  },
];

export async function up(db: Database): Promise<void> {
  const cols = db.pragma("table_info('observations')") as Array<{
    name: string;
  }>;
  const present = new Set(cols.map((c) => c.name));

  for (const { name, sql } of COLUMNS) {
    if (present.has(name)) {
      // eslint-disable-next-line no-console
      console.log(
        `[add-crdt-observation-fields] observations.${name} already present — skipping`
      );
      continue;
    }
    db.exec(sql);
    // eslint-disable-next-line no-console
    console.log(`[add-crdt-observation-fields] added observations.${name}`);
  }

  // CRDT indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_obs_entity_field_hlc
    ON observations(entity_id, field_path, hlc DESC);
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_obs_source_record
    ON observations(source, source_record_id);
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_obs_source
    ON observations(source)
    WHERE source IS NOT NULL;
  `);

  // Backfill source from entities where possible
  db.exec(`
    UPDATE observations
    SET source = (
      SELECT e.source FROM entities e WHERE e.id = observations.entity_id
    )
    WHERE observations.source IS NULL;
  `);

  // eslint-disable-next-line no-console
  console.log('[add-crdt-observation-fields] migration complete');
}

export async function down(db: Database): Promise<void> {
  // Drop indexes first
  db.exec('DROP INDEX IF EXISTS idx_obs_entity_field_hlc;');
  db.exec('DROP INDEX IF EXISTS idx_obs_source_record;');
  db.exec('DROP INDEX IF EXISTS idx_obs_source;');

  // Drop columns in reverse order
  const toDrop = [...COLUMNS].reverse();
  for (const { name } of toDrop) {
    const cols = db.pragma("table_info('observations')") as Array<{
      name: string;
    }>;
    if (!cols.some((c) => c.name === name)) {
      // eslint-disable-next-line no-console
      console.log(
        `[add-crdt-observation-fields] observations.${name} absent — skipping drop`
      );
      continue;
    }
    db.exec(`ALTER TABLE observations DROP COLUMN ${name};`);
    // eslint-disable-next-line no-console
    console.log(`[add-crdt-observation-fields] dropped observations.${name}`);
  }
}
