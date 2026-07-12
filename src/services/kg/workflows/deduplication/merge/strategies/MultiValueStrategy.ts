// SPDX-License-Identifier: EUPL-1.2
/**
 * `multi` field strategy (Story 52.5, absorbs Epic 41.1 AC2's `union`):
 * used for array-like fields such as `emails`, `phones`, `tags`. There is no
 * single "winner" — every distinct `(value, source)` pair survives into
 * `runners_up`, ordered by source priority → recency so lower-priority /
 * older values are demoted, never dropped.
 */

import type {
  FieldCandidate,
  FieldStrategy,
  MergeOutcome,
} from './FieldStrategy.types';
import { DEFAULT_SOURCE_PRIORITY, orderCandidates } from './candidateOrdering';

export class MultiValueStrategy implements FieldStrategy {
  readonly name = 'multi' as const;

  constructor(
    private readonly sourcePriority: string[] = DEFAULT_SOURCE_PRIORITY
  ) {}

  merge(candidates: FieldCandidate[]): MergeOutcome {
    if (candidates.length === 0) {
      return { winner: null, runners_up: [], needs_manual: false };
    }

    const ordered = orderCandidates(candidates, this.sourcePriority);
    const seen = new Set<string>();
    const runners_up: FieldCandidate[] = [];

    for (const candidate of ordered) {
      const key = `${String(candidate.value)}::${candidate.source}`;
      if (seen.has(key)) continue;
      seen.add(key);
      runners_up.push(candidate);
    }

    return { winner: null, runners_up, needs_manual: false };
  }
}
