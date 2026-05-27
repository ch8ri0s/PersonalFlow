// SPDX-License-Identifier: EUPL-1.2
import type { ServiceResult } from '../../../../types/services';
import type { SearchResult } from '../SemanticSearchService';
import type { RankedCandidate } from './rrfFusion';

/**
 * Structural mirror of TS lib's `PromiseSettledResult<T>`. Inlined so the
 * helper does not depend on the ESLint `no-undef` allowlist for built-in
 * lib types.
 */
type SettledResult<T> =
  | { status: 'fulfilled'; value: T }
  | { status: 'rejected'; reason: unknown };

/**
 * Project a settled retriever promise into a `RankedCandidate[]`.
 *
 * Returns `[]` for:
 *   - rejected promises
 *   - fulfilled promises whose `ServiceResult` was unsuccessful
 *   - fulfilled, successful results with no usable data
 *
 * 1-indexed rank derived from array position (the retriever returns results
 * already ordered by its own scoring function).
 */
export function extractRanked(
  settled: SettledResult<ServiceResult<SearchResult[]>>
): RankedCandidate[] {
  if (settled.status !== 'fulfilled') return [];
  const { success, data } = settled.value;
  if (!success || !data || data.length === 0) return [];

  const out: RankedCandidate[] = [];
  for (let i = 0; i < data.length; i++) {
    const id = data[i]?.entity?.id;
    if (!id) continue;
    out.push({ id, rank: out.length + 1 });
  }
  return out;
}
