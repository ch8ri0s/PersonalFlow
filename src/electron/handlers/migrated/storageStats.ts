// SPDX-License-Identifier: EUPL-1.2
/**
 * Observation storage growth guard — Story 40.4.
 *
 * Computes how much of the SQLite database the `observations` table consumes
 * and flags an NFR3 breach when it exceeds 10% of total DB size. The pure
 * breach computation (`computeStorageStats`) is separated from DB access
 * (`readStorageStats`) so the breach logic is unit-tested without a live
 * database / native module.
 */
import type BetterSqlite3 from 'better-sqlite3';

/** NFR3: observations must stay <= 10% of total DB size after 12 months. */
export const NFR3_RATIO_THRESHOLD = 0.1;

export interface StorageStats {
  /** Total database size in bytes (PRAGMA page_count * page_size). */
  total_db_bytes: number;
  /** Bytes occupied by the `observations` table (dbstat SUM(pgsize)). */
  observations_bytes: number;
  /** observations_bytes / total_db_bytes, or 0 when the DB is empty. */
  observations_ratio: number;
  /** Number of rows in the `observations` table. */
  observations_row_count: number;
  /** Present iff the ratio strictly exceeds NFR3_RATIO_THRESHOLD. */
  warning?: 'NFR3_BREACH';
  /** Human-readable explanation, present iff `warning` is present. */
  message?: string;
}

export interface StorageStatsInput {
  total_db_bytes: number;
  observations_bytes: number;
  observations_row_count: number;
}

/**
 * Pure breach computation. The ratio is guarded against divide-by-zero so an
 * empty / fresh-start DB yields ratio 0 (not NaN). The NFR3 warning is attached
 * only when the ratio *strictly* exceeds the threshold — exactly 10% is allowed.
 */
export function computeStorageStats(input: StorageStatsInput): StorageStats {
  const { total_db_bytes, observations_bytes, observations_row_count } = input;
  const observations_ratio =
    total_db_bytes > 0 ? observations_bytes / total_db_bytes : 0;

  const stats: StorageStats = {
    total_db_bytes,
    observations_bytes,
    observations_ratio,
    observations_row_count,
  };

  if (observations_ratio > NFR3_RATIO_THRESHOLD) {
    stats.warning = 'NFR3_BREACH';
    stats.message =
      'Observations exceed 10% of DB size — ADR should be re-opened per decision matrix';
  }

  return stats;
}

/**
 * Reads live storage stats from a better-sqlite3 handle.
 *
 * - `total_db_bytes` via `PRAGMA page_count * page_size` (reliable on every
 *   SQLite build — no dbstat dependency for the DB total).
 * - `observations_bytes` via the `dbstat` virtual table (verified available in
 *   the bundled better-sqlite3 build).
 * - `observations_row_count` via `COUNT(*)`.
 */
export function readStorageStats(db: BetterSqlite3.Database): StorageStats {
  const pageCount = db.pragma('page_count', { simple: true }) as number;
  const pageSize = db.pragma('page_size', { simple: true }) as number;
  const total_db_bytes = pageCount * pageSize;

  const countRow = db.prepare('SELECT COUNT(*) AS n FROM observations').get() as
    | { n: number }
    | undefined;
  const observations_row_count = countRow?.n ?? 0;

  const sizeRow = db
    .prepare(
      "SELECT COALESCE(SUM(pgsize), 0) AS bytes FROM dbstat WHERE name = 'observations'"
    )
    .get() as { bytes: number } | undefined;
  const observations_bytes = sizeRow?.bytes ?? 0;

  return computeStorageStats({
    total_db_bytes,
    observations_bytes,
    observations_row_count,
  });
}
