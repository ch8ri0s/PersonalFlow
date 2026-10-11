// SPDX-License-Identifier: EUPL-1.2
/**
 * `--write-baseline` promotion semantics (Story 51.7). `buildBaselineMetrics`
 * is the pure merge that produces the metrics object written to
 * `baselines/baseline.json` on promotion — distinct from the run's own
 * `latest-metrics.json`. It must NOT silently drop a committed baseline metric
 * that produced no results this run (a partial/filtered eval), and must carry
 * its bootstrap floor and `review_required_before_gating` marker forward.
 *
 * The function is imported directly (run-eval.mjs now guards `main()` behind an
 * isMain check, so importing it does NOT spawn promptfoo). Tested as pure data.
 */
import { describe, expect, it } from 'vitest';

import { buildBaselineMetrics } from '../../../eval/prompts/scripts/run-eval.mjs';

describe('buildBaselineMetrics (Story 51.7 --write-baseline)', () => {
  it('carries a committed metric forward when this run produced no results for it', () => {
    // This run only observed extraction_f1; injection_resistance is committed
    // but absent from the run (partial/filtered eval).
    const observed = {
      extraction_f1: { score: 0.75, fixtures: 12, tolerance: 0.05 },
    };
    const existing = {
      extraction_f1: { score: 0.73, tolerance: 0.05 },
      injection_resistance: { score: 0.9, tolerance: 0.02 },
    };

    const merged = buildBaselineMetrics(observed, existing);

    // Promoted metric reflects this run's observation.
    expect(merged.extraction_f1).toMatchObject({ score: 0.75, tolerance: 0.05 });
    // Absent-this-run metric is NOT dropped — its committed entry survives.
    expect(merged.injection_resistance).toEqual(existing.injection_resistance);
  });

  it('preserves a bootstrap floor + review_required_before_gating for a metric absent this run', () => {
    const observed = {
      extraction_f1: { score: 0.75, fixtures: 12, tolerance: 0.05 },
    };
    const existing = {
      extraction_f1: { score: 0.73, tolerance: 0.05 },
      injection_resistance: {
        score: null,
        bootstrap: true,
        tolerance: 0.02,
        review_required_before_gating: true,
      },
    };

    const merged = buildBaselineMetrics(observed, existing);

    // The still-bootstrapping safety metric carries forward untouched — its
    // unresolved floor and review marker are not lost by a promotion.
    expect(merged.injection_resistance).toEqual(existing.injection_resistance);
    expect(merged.injection_resistance.bootstrap).toBe(true);
    expect(merged.injection_resistance.review_required_before_gating).toBe(true);
  });

  it('re-stamps review_required_before_gating onto a metric that WAS observed this run', () => {
    // injection_resistance ran this run — a plain automated re-measure must NOT
    // silently clear the maintainer-review marker (that is a manual sign-off,
    // not a --write-baseline side effect).
    const observed = {
      injection_resistance: { score: 0.95, fixtures: 6, tolerance: 0.02 },
    };
    const existing = {
      injection_resistance: {
        score: 0.9,
        tolerance: 0.02,
        review_required_before_gating: true,
      },
    };

    const merged = buildBaselineMetrics(observed, existing);

    expect(merged.injection_resistance).toMatchObject({
      score: 0.95,
      tolerance: 0.02,
      review_required_before_gating: true,
    });
  });

  it('does not invent a review marker for an observed metric that never had one', () => {
    const observed = {
      extraction_f1: { score: 0.75, fixtures: 12, tolerance: 0.05 },
    };
    const existing = {
      extraction_f1: { score: 0.73, tolerance: 0.05 },
    };

    const merged = buildBaselineMetrics(observed, existing);

    expect(merged.extraction_f1).not.toHaveProperty(
      'review_required_before_gating'
    );
  });
});
