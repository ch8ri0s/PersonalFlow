// SPDX-License-Identifier: EUPL-1.2
/**
 * `manual` field strategy (Story 52.5): used for free-text fields such as
 * `bio`, `notes` where silently picking a "winner" risks losing content a
 * human cares about. Returns `needs_manual: true` when two or more
 * candidates disagree; otherwise resolves to the single/agreed value.
 *
 * A pinned candidate still short-circuits straight to a winner — a pin is
 * an explicit human resolution, so there is nothing left to ask about.
 */

import type {
  FieldCandidate,
  FieldStrategy,
  MergeOutcome,
} from './FieldStrategy.types';
import { DEFAULT_SOURCE_PRIORITY, orderCandidates } from './candidateOrdering';

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    typeof a === 'object' &&
    a !== null &&
    typeof b === 'object' &&
    b !== null
  ) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

export class ManualResolveStrategy implements FieldStrategy {
  readonly name = 'manual' as const;

  constructor(
    private readonly sourcePriority: string[] = DEFAULT_SOURCE_PRIORITY
  ) {}

  merge(candidates: FieldCandidate[]): MergeOutcome {
    if (candidates.length === 0) {
      return { winner: null, runners_up: [], needs_manual: false };
    }

    const ordered = orderCandidates(candidates, this.sourcePriority);

    const pinned = ordered.find((c) => c.pinned);
    if (pinned) {
      return {
        winner: pinned,
        runners_up: ordered.filter((c) => c !== pinned),
        needs_manual: false,
      };
    }

    const disagrees = ordered.some(
      (c) => !valuesEqual(c.value, ordered[0].value)
    );
    if (disagrees) {
      return { winner: null, runners_up: ordered, needs_manual: true };
    }

    return {
      winner: ordered[0],
      runners_up: ordered.slice(1),
      needs_manual: false,
    };
  }
}
