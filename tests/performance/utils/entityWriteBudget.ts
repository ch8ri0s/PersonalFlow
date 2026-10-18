// SPDX-License-Identifier: EUPL-1.2
/**
 * NFR1 budget for one entity property write (Epic 40, Story 40.1).
 *
 * Measured baseline and rationale:
 * docs/05-implementation/40-1-entity-write-inventory/inventory.md.
 * Story 40.2's audited write path must stay at or under this p95; the
 * inventory guard test keeps this constant and the doc in step.
 */
export const NFR1_P95_BUDGET_MS = 5;

/** Harness shape the baseline and the 40.2 re-run share. */
export const ENTITY_WRITE_BENCH = {
  dbEntityCount: 16_000,
  sampleSize: 1_000,
  warmup: 50,
} as const;
