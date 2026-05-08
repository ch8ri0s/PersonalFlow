// SPDX-License-Identifier: EUPL-1.2
/**
 * SQLite boolean coercion helpers.
 *
 * SQLite has no native boolean type — booleans round-trip as INTEGER
 * (0 = false, 1 = true). PersonalFLOW historically scattered the
 * coercion across 13+ sites with two patterns:
 *
 *   - read direction: `Boolean(row.is_current)`
 *   - write direction: `entity.is_current ? 1 : 0`
 *
 * Centralizing them here makes intent explicit at call sites and gives
 * a single point to add invariants if storage semantics change (e.g.,
 * defaulting null to true for legacy rows).
 *
 * Plan reference: Phase 1.4 of the architectural review backlog.
 */

/**
 * Convert a SQLite-stored boolean (0 | 1 | null | undefined) to a JS boolean.
 * `null`/`undefined` coerce to `false` to mirror Boolean()'s historical behavior.
 */
export function sqliteToBool(value: unknown): boolean {
  return Boolean(value);
}

/**
 * Convert a JS boolean (or truthy/falsy value) to SQLite's 0/1 INTEGER form.
 * Use at every INSERT/UPDATE site that writes to a boolean-shaped column.
 */
export function boolToSqlite(value: unknown): 0 | 1 {
  return value ? 1 : 0;
}
