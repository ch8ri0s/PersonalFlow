// SPDX-License-Identifier: EUPL-1.2
/**
 * Leaf primitives of Epic 49 gap analysis, shared by `GapAnalysisService`,
 * the rollup and the disposition rules without an import cycle between them.
 */

import type { GapType } from '../IntelligenceService.types';
import { isHiddenSource } from '../../../shared/hiddenSources';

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

/**
 * Gap types that only make sense while a source is shown (AD-31, Story 89.4):
 * gap type → the source (plugin) name it points the user to.
 */
export const GAP_TYPE_SOURCES: Readonly<Partial<Record<GapType, string>>> = {
  missing_linkedin: 'linkedin',
};

/** True for a gap type that points the user to a hidden source (AD-31). */
export function isHiddenGapType(gapType: GapType): boolean {
  const source = GAP_TYPE_SOURCES[gapType];
  return source !== undefined && isHiddenSource(source);
}

/**
 * The gap types whose source is hidden this release. Neither assistants
 * (`AgentReadService`, Story 89.4) nor the app (`hiddenGaps.ts`, Story 89.6)
 * report them.
 */
export const HIDDEN_GAP_TYPES: readonly GapType[] =
  GAP_ORDER.filter(isHiddenGapType);

/**
 * The gap types an assistant may receive, and so filter on: every gap type
 * but {@link HIDDEN_GAP_TYPES}, in {@link GAP_ORDER}. A non-empty tuple, so
 * the `gap-analysis` schema can enumerate it.
 */
export const AGENT_GAP_TYPES = GAP_ORDER.filter(
  (gapType) => !HIDDEN_GAP_TYPES.includes(gapType)
) as [GapType, ...GapType[]];

/**
 * The `exclude_gap_types` of a gap review that lists only `gapType`: every
 * other gap type, plus the hidden ones (already in that list unless
 * `gapType` is hidden itself, which then lists nothing).
 */
export function excludeAllBut(gapType: GapType): GapType[] {
  return [
    ...new Set([
      ...GAP_ORDER.filter((other) => other !== gapType),
      ...HIDDEN_GAP_TYPES,
    ]),
  ];
}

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
