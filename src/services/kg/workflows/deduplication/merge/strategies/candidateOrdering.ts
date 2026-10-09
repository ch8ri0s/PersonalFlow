// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared candidate-ordering logic for `SingleValueStrategy`,
 * `MultiValueStrategy`, and `ManualResolveStrategy` (Story 52.5).
 *
 * Ordering rule: source priority (config order, lower index wins) →
 * recency (`observedAt` DESC) → completeness (non-empty wins).
 */

import type { FieldCandidate } from './FieldStrategy.types';

/**
 * Default source-priority order when no config is supplied. Manual entry,
 * Apple Contacts and Outlook (Story 54.2) are user-curated address books;
 * LinkedIn/Gmail are scraped/derived.
 * Uses `MergeSource`-shaped values (`apple_contacts`, not `apple`) because
 * `FieldCandidate.source` is always a `MergeSource` — the connector-shaped
 * name (`SourceConnector`'s `'apple'`) is translated to `apple_contacts`
 * before a candidate is ever built (see `connectorToSource` in
 * `SurvivorshipService`).
 *
 * `'unknown'` (Story 52.7 Phase A) is last on purpose: it is the backfill
 * migration's "no connector could be inferred" value and must never
 * outrank a real connector.
 */
export const DEFAULT_SOURCE_PRIORITY = [
  'manual',
  'apple_contacts',
  'outlook',
  'linkedin',
  'gmail',
  'unknown',
];

export function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string' && value.trim() === '') return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

function priorityIndex(sourcePriority: string[], source: string): number {
  const idx = sourcePriority.indexOf(source);
  return idx === -1 ? sourcePriority.length : idx;
}

function compareCandidates(
  a: FieldCandidate,
  b: FieldCandidate,
  sourcePriority: string[]
): number {
  // A pinned candidate (an explicit user choice) always sorts first,
  // regardless of source priority — so "pin always wins" holds even for
  // multi-value fields and for any reordered sourcePriority. (Story 52.5/52.6
  // review)
  const pinnedDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
  if (pinnedDiff !== 0) return pinnedDiff;

  const priorityDiff =
    priorityIndex(sourcePriority, a.source) -
    priorityIndex(sourcePriority, b.source);
  if (priorityDiff !== 0) return priorityDiff;

  const recencyDiff = b.observedAt - a.observedAt;
  if (recencyDiff !== 0) return recencyDiff;

  return Number(isEmptyValue(a.value)) - Number(isEmptyValue(b.value));
}

/**
 * Orders candidates by source priority → recency → completeness. Does not
 * mutate the input array.
 */
export function orderCandidates(
  candidates: FieldCandidate[],
  sourcePriority: string[]
): FieldCandidate[] {
  return [...candidates].sort((a, b) =>
    compareCandidates(a, b, sourcePriority)
  );
}
