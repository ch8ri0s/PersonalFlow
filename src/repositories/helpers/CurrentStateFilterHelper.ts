// SPDX-License-Identifier: EUPL-1.2
/**
 * Helper for post-query is_current filtering.
 *
 * WORKAROUND: better-sqlite3 has a known issue where adding is_current
 * to WHERE clauses in certain query patterns causes incorrect results.
 * These helpers filter in application code as a workaround.
 */

/**
 * Filter rows to only include current (active) records.
 * @param rows - Raw database rows with is_current field
 * @param isCurrent - true for active records (default), false for deleted
 */
export function filterCurrentRows<T extends { is_current: number }>(
  rows: T[],
  isCurrent: boolean = true
): T[] {
  const target = isCurrent ? 1 : 0;
  return rows.filter((row) => row.is_current === target);
}

/**
 * Check if a single row represents a current (active) record.
 */
export function isCurrentRow(row: { is_current: number } | null): boolean {
  return row !== null && row.is_current === 1;
}
