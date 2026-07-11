// SPDX-License-Identifier: EUPL-1.2

/**
 * Story 52.2 (Phase A): aggregation-exceptions rule types.
 *
 * An aggregation rule records a manual decision ("keep together" /
 * "keep separate") between two records (contact source records or entity
 * ids). Pair order is normalized at the repository boundary so (a, b) and
 * (b, a) always resolve to the same row.
 */

export type AggregationRuleKind = 'keep_together' | 'keep_separate';

export type AggregationRuleSource =
  | 'manual_merge'
  | 'dismiss'
  | 'auto'
  | 'migration';

/**
 * Raw SQLite row shape (snake_case) for the `aggregation_rules` table.
 */
export interface AggregationRuleRow {
  id: string;
  record_a: string;
  record_b: string;
  rule: AggregationRuleKind;
  source: AggregationRuleSource;
  created_at: number;
  created_by: string | null;
}
