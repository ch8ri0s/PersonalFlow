// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Promote employment temporality + drop dead temporal columns
 * (Story 56.1 — Epic 56 "Queryable Career History").
 *
 * Implements ADR-015. Two parts:
 *
 * 1. Drop the two genuinely-dead temporal columns
 *    (`entities.valid_from`, `relations.valid_from`) via SQLite 3.35+
 *    `ALTER TABLE ... DROP COLUMN`. The empirical audit (ADR-015 AC1) found
 *    NO writer for either. `entities.valid_to`, `relations.valid_to`, and
 *    `relations.is_current` are LIVE (generic soft-delete/supersede lifecycle)
 *    and are NOT touched. The orphaned `idx_entities_temporal` index (keys on
 *    `valid_from, valid_to`) is dropped first.
 *
 * 2. Give `works_at` employment dates an indexed home via VIRTUAL generated
 *    columns derived from `properties` JSON, plus a partial range index. JSON
 *    stays the single source of truth (single writer); the columns are a
 *    derived, indexable projection — so there is no write-path change and no
 *    data backfill (generated columns compute from every row). This is the
 *    precondition Story 56.2's `asOf(date)` range query depends on.
 *
 * SQLite support verified: this repo already ships VIRTUAL generated columns
 * (`entities.email_extracted` in 20251026000000) and the bundled build reports
 * 3.51.3 (>= 3.35 for DROP COLUMN, >= 3.31 for generated columns). NOTE: SQLite
 * cannot ADD a STORED column via ALTER, so VIRTUAL is used (indexable, zero
 * storage; the index materializes the computed value).
 *
 * @see docs/architecture-decisions/ADR-015-employment-temporality-and-dead-columns.md
 * @see 20251108000000-optimize-relationship-indexes.ts (idx_relations_employment_current precedent)
 * @see 20251026000000-add-advanced-performance-indexes.ts (VIRTUAL generated column precedent)
 */

import type Database from 'better-sqlite3-multiple-ciphers';

const EMPLOYMENT_DATES_INDEX = 'idx_relations_employment_dates';

/** True if `tableName` has a column named `columnName` (incl. generated columns). */
function columnExists(
  db: Database.Database,
  tableName: string,
  columnName: string
): boolean {
  // table_xinfo also surfaces STORED/VIRTUAL generated columns (hidden != 0).
  const columns = db.pragma(`table_xinfo(${tableName})`) as Array<{
    name: string;
  }>;
  return columns.some((col) => col.name === columnName);
}

/** True if an index named `indexName` exists. */
function indexExists(db: Database.Database, indexName: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(indexName);
  return !!row;
}

export async function up(db: Database.Database): Promise<void> {
  console.log('Promoting employment temporality + dropping dead columns...');

  // --- Part 1: drop the two genuinely-dead temporal columns -----------------

  // Drop the orphaned temporal index first — it keys on (valid_from, valid_to)
  // and would block the column drop.
  db.exec(`DROP INDEX IF EXISTS idx_entities_temporal`);

  // entities.valid_from — dead (no writer; ADR-015 AC1). valid_to is LIVE, kept.
  if (columnExists(db, 'entities', 'valid_from')) {
    db.exec(`ALTER TABLE entities DROP COLUMN valid_from`);
    console.log('  ✓ dropped dead column entities.valid_from');
  }

  // relations.valid_from — dead (always inserted null; ADR-015 AC1).
  if (columnExists(db, 'relations', 'valid_from')) {
    db.exec(`ALTER TABLE relations DROP COLUMN valid_from`);
    console.log('  ✓ dropped dead column relations.valid_from');
  }

  // --- Part 2: indexed employment temporality (VIRTUAL generated columns) ---

  // Derived, read-only projections of the canonical `properties` JSON. No
  // write-path change and no backfill: generated columns populate themselves
  // from existing rows.
  // VIRTUAL (not STORED): SQLite forbids `ALTER TABLE ... ADD COLUMN ... STORED`
  // ("cannot add a STORED column"). VIRTUAL is the established repo precedent
  // (entities.email_extracted/phone_extracted in 20251026000000), can be added
  // via ALTER, is indexable, and has zero storage overhead — the index stores
  // the computed value. See ADR-015 "SQLite constraint".
  if (!columnExists(db, 'relations', 'works_at_start_date')) {
    db.exec(`
      ALTER TABLE relations
      ADD COLUMN works_at_start_date TEXT
      GENERATED ALWAYS AS (json_extract(properties, '$.start_date')) VIRTUAL
    `);
    console.log('  ✓ added generated column relations.works_at_start_date');
  }

  if (!columnExists(db, 'relations', 'works_at_end_date')) {
    db.exec(`
      ALTER TABLE relations
      ADD COLUMN works_at_end_date TEXT
      GENERATED ALWAYS AS (json_extract(properties, '$.end_date')) VIRTUAL
    `);
    console.log('  ✓ added generated column relations.works_at_end_date');
  }

  // Partial range index scoped to active employment, mirroring the
  // idx_relations_employment_current precedent. This is what Story 56.2's
  // asOf(date) range predicate hits instead of a json_extract full-table scan.
  //
  // Guard on BOTH generated columns existing: on a crash-rerun where the first
  // ADD COLUMN committed but the second failed, an unguarded CREATE INDEX would
  // reference a missing column and throw. Each ADD COLUMN above is likewise
  // individually guarded, so re-running only creates the index once both are in.
  const hasStart = columnExists(db, 'relations', 'works_at_start_date');
  const hasEnd = columnExists(db, 'relations', 'works_at_end_date');
  if (hasStart && hasEnd) {
    db.exec(`
      CREATE INDEX IF NOT EXISTS ${EMPLOYMENT_DATES_INDEX}
      ON relations(works_at_start_date, works_at_end_date)
      WHERE relation_type = 'works_at' AND deleted_at IS NULL
    `);
    console.log(`  ✓ created ${EMPLOYMENT_DATES_INDEX}`);

    // Refresh query-planner statistics so the new index is chosen (mirrors
    // 20251108000000-optimize-relationship-indexes.ts).
    db.exec('ANALYZE relations');
  } else {
    console.log(
      `  ⚠ skipped ${EMPLOYMENT_DATES_INDEX} — generated columns not both present (crash-rerun); re-run once both ADD COLUMNs succeed`
    );
  }

  console.log('✓ Employment temporality promoted; dead columns dropped');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Reverting employment temporality promotion...');

  // Reverse Part 2: drop the index, then the generated columns.
  db.exec(`DROP INDEX IF EXISTS ${EMPLOYMENT_DATES_INDEX}`);

  if (columnExists(db, 'relations', 'works_at_end_date')) {
    db.exec(`ALTER TABLE relations DROP COLUMN works_at_end_date`);
  }
  if (columnExists(db, 'relations', 'works_at_start_date')) {
    db.exec(`ALTER TABLE relations DROP COLUMN works_at_start_date`);
  }

  // Reverse Part 1: re-add the dead columns as plain nullable columns and
  // recreate idx_entities_temporal. They were always NULL, so the round-trip
  // loses no data and restores the exact prior structure.
  if (!columnExists(db, 'relations', 'valid_from')) {
    db.exec(`ALTER TABLE relations ADD COLUMN valid_from DATETIME`);
  }
  if (!columnExists(db, 'entities', 'valid_from')) {
    db.exec(`ALTER TABLE entities ADD COLUMN valid_from DATETIME`);
  }

  // Recreate the temporal index only if valid_to still exists (it should —
  // this migration never dropped it).
  if (
    columnExists(db, 'entities', 'valid_from') &&
    columnExists(db, 'entities', 'valid_to') &&
    !indexExists(db, 'idx_entities_temporal')
  ) {
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_entities_temporal
      ON entities(valid_from, valid_to)
      WHERE is_current = 1
    `);
  }

  console.log('✓ Employment temporality promotion reverted');
}
