// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — progress percentage mapping for the deduplication pipeline.
 *
 * The pipeline's six stages are mapped onto a single 0–100 scale so the
 * renderer can show one determinate progress bar instead of a spinner.
 *
 * Pure-leaf carve-out under ADR-009 (numbers in, number out) — imports only
 * the progress module, never orchestration internals.
 */

import { describe, it, expect } from 'vitest';
import {
  STAGE_PROGRESS_BOUNDS,
  computeDeduplicationProgressPercent,
} from '../../../../../../../src/services/kg/workflows/deduplication/progress/deduplicationProgress';

type PipelineStage = keyof typeof STAGE_PROGRESS_BOUNDS;

const STAGE_ORDER: PipelineStage[] = [
  'preprocessing',
  'hash_matching',
  'blocking',
  'comparison',
  'matching',
  'clustering',
];

describe('computeDeduplicationProgressPercent', () => {
  it('returns the stage start when no sub-stage work is reported', () => {
    for (const stage of STAGE_ORDER) {
      expect(computeDeduplicationProgressPercent(stage)).toBe(
        STAGE_PROGRESS_BOUNDS[stage].start
      );
    }
  });

  it('never decreases across the stage sequence', () => {
    const percents = STAGE_ORDER.map((stage) =>
      computeDeduplicationProgressPercent(stage)
    );
    for (let i = 1; i < percents.length; i++) {
      expect(percents[i]).toBeGreaterThan(percents[i - 1]!);
    }
  });

  it('interpolates within the stage band from completed/total work', () => {
    const { start, end } = STAGE_PROGRESS_BOUNDS.comparison;
    expect(computeDeduplicationProgressPercent('comparison', 0, 100)).toBe(
      start
    );
    expect(computeDeduplicationProgressPercent('comparison', 50, 100)).toBe(
      Math.round((start + end) / 2)
    );
    expect(computeDeduplicationProgressPercent('comparison', 100, 100)).toBe(
      end
    );
  });

  it('clamps out-of-range work counts into the stage band', () => {
    const { start, end } = STAGE_PROGRESS_BOUNDS.comparison;
    expect(computeDeduplicationProgressPercent('comparison', -10, 100)).toBe(
      start
    );
    expect(computeDeduplicationProgressPercent('comparison', 500, 100)).toBe(
      end
    );
  });

  it('falls back to the stage start when total is zero or negative', () => {
    const { start } = STAGE_PROGRESS_BOUNDS.comparison;
    expect(computeDeduplicationProgressPercent('comparison', 10, 0)).toBe(
      start
    );
    expect(computeDeduplicationProgressPercent('comparison', 10, -5)).toBe(
      start
    );
  });

  it('ends the pipeline at 100 on the final stage', () => {
    expect(STAGE_PROGRESS_BOUNDS.clustering.end).toBe(100);
    expect(computeDeduplicationProgressPercent('clustering', 1, 1)).toBe(100);
  });
});
