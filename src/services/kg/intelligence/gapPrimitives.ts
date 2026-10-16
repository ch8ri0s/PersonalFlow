// SPDX-License-Identifier: EUPL-1.2
/**
 * Leaf primitives of Epic 49 gap analysis, shared by `GapAnalysisService`,
 * the rollup and the disposition rules without an import cycle between them.
 */

import type { GapType } from '../IntelligenceService.types';

/**
 * Every gap type, in the tie-break order within one severity, so every
 * consumer sees the same list.
 */
export const GAP_ORDER: readonly GapType[] = [
  'orphan',
  'missing_email',
  'missing_company_relation',
  'incomplete_role',
  'stale_interaction',
  'missing_phone',
  'missing_linkedin',
];

/** `YYYY-MM-DD HH:MM:SS` — SQLite `CURRENT_TIMESTAMP`, which is UTC. */
const SQLITE_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/;

/**
 * Parse a timestamp to epoch ms, or null when absent/unparseable. A zone-less
 * SQLite timestamp is read as UTC; `new Date()` would read it as local time.
 */
export function toMs(value: string | Date | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const normalized =
    typeof value === 'string' && SQLITE_UTC_TIMESTAMP.test(value)
      ? `${value.replace(' ', 'T')}Z`
      : value;
  const ms = new Date(normalized).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** Group rows by a string key, preserving row order within each group. */
export function groupBy<T>(
  rows: T[],
  key: (row: T) => string
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const group = groups.get(k);
    if (group) group.push(row);
    else groups.set(k, [row]);
  }
  return groups;
}
