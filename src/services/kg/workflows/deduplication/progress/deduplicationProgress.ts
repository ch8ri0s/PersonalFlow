// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — deduplication progress mapping.
 *
 * A full scan spends most of its wall clock in the comparison stage, so a
 * naive "stage N of 6" percentage sits still for the part users actually
 * wait through. Each stage instead owns a band of the 0–100 scale sized
 * roughly by its share of a large scan, and the comparison band is filled in
 * from the pairs-compared count reported by `ComparisonService`.
 *
 * Pure leaf (numbers in, number out) kept outside `orchestration/` so it can
 * be unit-tested directly under ADR-009's pure-leaf carve-out.
 */

import type { PipelineStage } from '../orchestration/DeduplicationOrchestrator.types';

/** Inclusive percentage band each pipeline stage occupies on the 0–100 scale. */
export const STAGE_PROGRESS_BOUNDS: Record<
  PipelineStage,
  { start: number; end: number }
> = {
  preprocessing: { start: 0, end: 5 },
  hash_matching: { start: 5, end: 10 },
  blocking: { start: 10, end: 20 },
  comparison: { start: 20, end: 85 },
  matching: { start: 85, end: 92 },
  clustering: { start: 92, end: 100 },
};

/**
 * Map a stage plus its optional sub-stage work counters onto 0–100.
 *
 * `completed`/`total` are optional: stages that report no sub-progress land
 * on their band start, which keeps the sequence monotonically increasing.
 */
export function computeDeduplicationProgressPercent(
  stage: PipelineStage,
  completed = 0,
  total = 0
): number {
  const { start, end } = STAGE_PROGRESS_BOUNDS[stage];
  if (!Number.isFinite(total) || total <= 0) return start;

  const fraction = Math.min(1, Math.max(0, completed / total));
  return Math.round(start + fraction * (end - start));
}
