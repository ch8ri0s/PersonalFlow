// SPDX-License-Identifier: EUPL-1.2
/**
 * Field-strategy registry types (absorbs Epic 41.1's registry design).
 *
 * The survivorship engine (Story 52.5) resolves, per field, which of several
 * source-observed values "survives" into the golden view. A `FieldStrategy`
 * is the single dispatch point for that decision — `single` picks one
 * winner, `multi` keeps every distinct value (demoted, never dropped), and
 * `manual` defers to a human when sources disagree.
 *
 * @module deduplication/merge/strategies
 */

import type { MergeSource } from '../../../../../../types/merge-source';

/**
 * One source's observed value for a single field.
 */
export interface FieldCandidate {
  /** The raw value as observed by this source. */
  value: unknown;

  /** Which merge source produced this observation. */
  source: MergeSource;

  /** When this value was observed/recorded, as epoch millis. */
  observedAt: number;

  /** Confidence in this observation, in `[0, 1]`. */
  confidence: number;

  /**
   * True when a user has explicitly pinned this exact value for the field
   * (Story 52.5 pin store). A pinned candidate always wins, regardless of
   * source priority or recency.
   */
  pinned?: boolean;
}

/**
 * The result of resolving a field's candidates via a `FieldStrategy`.
 */
export interface MergeOutcome {
  /** The chosen value, or `null` when no single value can be chosen. */
  winner: FieldCandidate | null;

  /**
   * Every other candidate, demoted (not dropped) — ordered by priority then
   * recency. For `multi` fields this list IS the surviving union.
   */
  runners_up: FieldCandidate[];

  /** True when the field requires human resolution (irreconcilable conflict). */
  needs_manual: boolean;
}

/**
 * A single dispatch point for merging one field's candidates into an
 * outcome. Adding or changing survivorship behavior for a field class is a
 * one-file change: implement this interface and map fields to it in
 * `FieldStrategyRegistry`.
 */
export interface FieldStrategy {
  name: 'single' | 'multi' | 'manual';
  merge(candidates: FieldCandidate[]): MergeOutcome;
}
