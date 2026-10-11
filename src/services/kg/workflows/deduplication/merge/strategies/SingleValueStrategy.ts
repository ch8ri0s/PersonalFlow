// SPDX-License-Identifier: EUPL-1.2
/**
 * `single` field strategy (Story 52.5, absorbs Epic 41.1 AC2's
 * `source_priority`): picks exactly one winner for scalar fields like
 * `first_name`, `email`, `linkedin_url`.
 *
 * A pinned candidate always wins outright. Otherwise, candidates are
 * ordered by source priority → recency → completeness, and the first one
 * survives; every other candidate is demoted into `runners_up`.
 */

import type {
  FieldCandidate,
  FieldStrategy,
  MergeOutcome,
} from './FieldStrategy.types';
import { DEFAULT_SOURCE_PRIORITY, orderCandidates } from './candidateOrdering';

export class SingleValueStrategy implements FieldStrategy {
  readonly name = 'single' as const;

  constructor(
    private readonly sourcePriority: string[] = DEFAULT_SOURCE_PRIORITY
  ) {}

  merge(candidates: FieldCandidate[]): MergeOutcome {
    if (candidates.length === 0) {
      return { winner: null, runners_up: [], needs_manual: false };
    }

    const pinned = candidates.find((c) => c.pinned);
    if (pinned) {
      return {
        winner: pinned,
        runners_up: candidates.filter((c) => c !== pinned),
        needs_manual: false,
      };
    }

    const ordered = orderCandidates(candidates, this.sourcePriority);
    return {
      winner: ordered[0],
      runners_up: ordered.slice(1),
      needs_manual: false,
    };
  }
}
