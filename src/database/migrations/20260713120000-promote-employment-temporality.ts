// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Promote employment temporality to indexed columns and drop the
 * two genuinely-dead temporal columns (Story 56.1, ADR-015).
 *
 * Epic 56 "Queryable Career History" needs `works_at` start/end dates to be
 * range-queryable by an index (Story 56.2's `asOf(date)` API, NFR-AR5). Today
 * they live only in the `properties` JSON blob, so a point-in-time query is a
 * full-table scan with per-row `json_extract`.
 *
 * WHAT THIS DOES
 * 1. Adds two VIRTUAL generated columns to `relations` that surface the
 *    employment start/end out of `properties` JSON, and a partial range index
 *    over them scoped to `relation_type = 'works_at' AND deleted_at IS NULL`.
 *    They are VIRTUAL (not STORED) because SQLite rejects adding a STORED
 *    generated column via `ALTER TABLE ADD COLUMN`; a VIRTUAL generated column
 *    indexes and seeks identically. Because the columns derive from JSON, there
 *    is NO write-path change and NO data backfill — `properties` stays the
 *    single source of truth (ADR-015).
 * 2. Drops the two columns the empirical write-state audit proved dead:
 *    `entities.valid_from` and `relations.valid_from` (never written a non-null
 *    value anywhere in `src/`). SQLite >= 3.35 supports `ALTER TABLE DROP
 *    COLUMN`; the only blocker is `idx_entities_temporal`, which keys on
 *    `(valid_from, valid_to)`, so it is dropped first.
 *
 * WHAT THIS INTENTIONALLY DOES NOT DO
 * - Does NOT drop `entities.valid_to`: the audit found it IS written by
 *   `EntityLifecycleService.softDelete` (`SET ... valid_to = ? ...`). The
 *   2026-07-02 review and the story's own draft called it dead — the live code
 *   supersedes them (ADR-015, audit table).
 * - Does NOT touch `relations.valid_to` / `relations.is_current` (live
 *   soft-delete/supersede lifecycle) or the JSON employment keys (dual
 *   representation is the safe transition; Story 56.2 chooses the canonical
 *   read).
 *
 * The employment date generated columns COALESCE two JSON vocabularies the
 * audit found in production: `CompanyRelationManager` writes
 * `properties.start_date`/`end_date`, while the LinkedIn-capture paths
 * (`linkedinCaptureReconcile`, `linkedinTabDiffRelationApply`) write
 * `properties.valid_from`. Reading only `$.start_date` would make
 * LinkedIn-captured jobs invisible to Story 56.2's queries.
 *
 * Loader note: migrations run via native ESM dynamic import without a bundler
 * in dev, so relative imports to `../migrationHelpers` fail to resolve at
 * runtime. The one helper needed here is inlined, mirroring
 * `20260711000000-drop-calendar-account-integration-fk.ts`.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export const id = '20260713120000-promote-employment-temporality';

const SAFE_IDENTIFIER = /^[a-zA-Z_]\w*$/;

/**
 * Column existence check using `table_xinfo`, which (unlike `table_info`) also
 * lists VIRTUAL/STORED generated columns — required so the guards below detect
 * the generated columns on a re-run.
 */
function columnExists(
  db: Database.Database,
  table: string,
  column: string
): boolean {
  if (!SAFE_IDENTIFIER.test(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }
  const rows = db.pragma(`table_xinfo("${table}")`) as Array<{ name: string }>;
  return rows.some((r) => r.name === column);
}

// The `CASE WHEN relation_type = 'works_at'` guard keeps the generated value
// NULL for non-employment relations, so the partial index stays small and only
// employment rows contribute entries.
const EMPLOYMENT_START_EXPR =
  "CASE WHEN relation_type = 'works_at' THEN " +
  "COALESCE(json_extract(properties, '$.start_date'), json_extract(properties, '$.valid_from')) END";
const EMPLOYMENT_END_EXPR =
  "CASE WHEN relation_type = 'works_at' THEN " +
  "COALESCE(json_extract(properties, '$.end_date'), json_extract(properties, '$.valid_to')) END";

export function up(db: Database.Database): void {
  // --- 1. Drop the two dead columns. `idx_entities_temporal` keys on
  //        (valid_from, valid_to); it must go before the column drop, and it
  //        is not recreated (nothing range-queries these columns). -----------
  db.exec('DROP INDEX IF EXISTS idx_entities_temporal;');

  if (columnExists(db, 'entities', 'valid_from')) {
    db.exec('ALTER TABLE entities DROP COLUMN valid_from;');
  }
  if (columnExists(db, 'relations', 'valid_from')) {
    db.exec('ALTER TABLE relations DROP COLUMN valid_from;');
  }

  // --- 2. Add the indexed employment temporal representation. Columns are
  //        VIRTUAL generated (derive from JSON, zero write-path change). ------
  if (!columnExists(db, 'relations', 'employment_start_date')) {
    db.exec(
      `ALTER TABLE relations ADD COLUMN employment_start_date TEXT ` +
        `GENERATED ALWAYS AS (${EMPLOYMENT_START_EXPR}) VIRTUAL;`
    );
  }
  if (!columnExists(db, 'relations', 'employment_end_date')) {
    db.exec(
      `ALTER TABLE relations ADD COLUMN employment_end_date TEXT ` +
        `GENERATED ALWAYS AS (${EMPLOYMENT_END_EXPR}) VIRTUAL;`
    );
  }

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_relations_employment_dates ` +
      `ON relations(employment_start_date, employment_end_date) ` +
      `WHERE relation_type = 'works_at' AND deleted_at IS NULL;`
  );

  // Refresh planner stats so the new partial index is chosen (mirrors
  // 20251108000000-optimize-relationship-indexes.ts).
  db.exec('ANALYZE relations;');
}

export function down(db: Database.Database): void {
  // Reverse in the opposite order: drop the index + generated columns first.
  db.exec('DROP INDEX IF EXISTS idx_relations_employment_dates;');
  if (columnExists(db, 'relations', 'employment_start_date')) {
    db.exec('ALTER TABLE relations DROP COLUMN employment_start_date;');
  }
  if (columnExists(db, 'relations', 'employment_end_date')) {
    db.exec('ALTER TABLE relations DROP COLUMN employment_end_date;');
  }

  // Restore the dropped columns (shape only — they held no live data, so there
  // is nothing to restore into them) and the temporal index. `entities.valid_to`
  // was never dropped, so the recreated index is valid.
  if (!columnExists(db, 'entities', 'valid_from')) {
    db.exec('ALTER TABLE entities ADD COLUMN valid_from DATETIME;');
  }
  if (!columnExists(db, 'relations', 'valid_from')) {
    db.exec('ALTER TABLE relations ADD COLUMN valid_from DATETIME;');
  }
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_entities_temporal ' +
      'ON entities(valid_from, valid_to) WHERE is_current = 1;'
  );
}
