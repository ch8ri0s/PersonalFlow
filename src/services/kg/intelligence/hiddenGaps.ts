// SPDX-License-Identifier: EUPL-1.2
/**
 * AD-31 (Stories 89.4, 89.6, DW-1081): the app reports no gap type that
 * points to a hidden source. `InsightsService` applies these to its three
 * in-app reads; they read the list at call time, so tests can switch it.
 */
import type {
  GapRollup,
  GapSignal,
  GapType,
} from '../IntelligenceService.types';
import { GAP_ORDER, isHiddenGapType } from './gapPrimitives';

/** The gap types tied to a hidden source, now. */
function hiddenGapTypes(): GapType[] {
  return GAP_ORDER.filter(isHiddenGapType);
}

/** Per-contact gaps without the hidden gap types (`gapAnalysis`). */
export function dropFrom(gaps: GapSignal[]): GapSignal[] {
  return gaps.filter((gap) => !isHiddenGapType(gap.gap_type));
}

/** A `gapReview` exclusion list with the hidden gap types added. */
export function addTo(excluded: readonly GapType[] = []): GapType[] {
  return [...new Set([...excluded, ...hiddenGapTypes()])];
}

/** A rollup where each hidden gap type counts zero, as it is never listed. */
export function zeroIn(rollup: GapRollup): GapRollup {
  const counts = { ...rollup.counts };
  for (const gapType of hiddenGapTypes()) {
    counts[gapType] = { total: 0, open: 0 };
  }
  return { ...rollup, counts };
}
