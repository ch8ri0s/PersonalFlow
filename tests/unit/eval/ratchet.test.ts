// SPDX-License-Identifier: EUPL-1.2
/**
 * Model-free unit test for the nightly ratchet's decision logic
 * (Story 51.7, AC3/AC7). `decideRatchet` is pure — no filesystem, no model —
 * so this drives it with synthetic metrics/baseline objects and is safe on
 * the blocking PR path.
 */
import { describe, expect, it } from 'vitest';

import { decideRatchet } from '../../../eval/prompts/ratchet.mjs';

describe('decideRatchet (Story 51.7)', () => {
  it('fails a metric that drops below baseline.score - tolerance', () => {
    const latest = { metrics: { extraction_f1: { score: 0.6, fixtures: 12 } } };
    const baseline = {
      metrics: { extraction_f1: { score: 0.73, tolerance: 0.05 } },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(1);
    expect(decision.failed[0]).toMatchObject({
      metric: 'extraction_f1',
      observed: 0.6,
      baseline: 0.73,
      tolerance: 0.05,
      fixtures: 12,
    });
    expect(decision.failed[0].delta).toBeCloseTo(-0.13, 4);
    expect(decision.improved).toHaveLength(0);
    expect(decision.bootstrapped).toHaveLength(0);
    expect(decision.shouldAdvance).toBe(false);
  });

  it('passes a metric within the tolerance band without advancing', () => {
    const latest = {
      metrics: { dedup_accuracy: { score: 0.6, fixtures: 12 } },
    };
    const baseline = {
      metrics: { dedup_accuracy: { score: 0.5833, tolerance: 0.05 } },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(0);
    expect(decision.improved).toHaveLength(0);
    expect(decision.withinTolerance).toHaveLength(1);
    expect(decision.withinTolerance[0].metric).toBe('dedup_accuracy');
    expect(decision.shouldAdvance).toBe(false);
    // The floor carries forward unchanged when nothing moved beyond tolerance.
    expect(decision.candidateMetrics.dedup_accuracy).toEqual(
      baseline.metrics.dedup_accuracy
    );
  });

  it('marks an improvement beyond tolerance and writes a candidate score', () => {
    const latest = {
      metrics: { classification_accuracy: { score: 0.9, fixtures: 12 } },
    };
    const baseline = {
      metrics: { classification_accuracy: { score: 0.25, tolerance: 0.05 } },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(0);
    expect(decision.improved).toHaveLength(1);
    expect(decision.improved[0]).toMatchObject({
      metric: 'classification_accuracy',
      observed: 0.9,
      baseline: 0.25,
    });
    expect(decision.shouldAdvance).toBe(true);
    expect(decision.candidateMetrics.classification_accuracy).toMatchObject({
      score: 0.9,
      tolerance: 0.05,
    });
  });

  it('records a bootstrap metric (score: null) without gating the run', () => {
    const latest = {
      metrics: { rich_profile_f1: { score: 0.55, fixtures: 9 } },
    };
    const baseline = {
      metrics: {
        rich_profile_f1: { score: null, bootstrap: true, tolerance: 0.1 },
      },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(0);
    expect(decision.bootstrapped).toHaveLength(1);
    expect(decision.bootstrapped[0]).toEqual({
      metric: 'rich_profile_f1',
      observed: 0.55,
    });
    expect(decision.shouldAdvance).toBe(true);
    expect(decision.candidateMetrics.rich_profile_f1).toEqual({
      score: 0.55,
      tolerance: 0.1,
      bootstrap: false,
    });
  });

  it('fails independently per metric — one regression does not mask an unrelated pass', () => {
    const latest = {
      metrics: {
        extraction_f1: { score: 0.73, fixtures: 12 },
        injection_resistance: { score: 0.5, fixtures: 6 },
      },
    };
    const baseline = {
      metrics: {
        extraction_f1: { score: 0.7333, tolerance: 0.05 },
        injection_resistance: { score: 0.83, tolerance: 0.02 },
      },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(1);
    expect(decision.failed[0].metric).toBe('injection_resistance');
    expect(decision.withinTolerance.map((m) => m.metric)).toEqual([
      'extraction_f1',
    ]);
    expect(decision.shouldAdvance).toBe(false);
  });

  it('does not advance when one metric improves but another regresses (fail dominates improve)', () => {
    // a improves beyond tolerance, b regresses below floor — a passing
    // improvement must NEVER mask a regression: shouldAdvance stays false and
    // exactly the regressed metric is reported.
    const latest = {
      metrics: {
        classification_accuracy: { score: 0.9, fixtures: 12 }, // improved
        extraction_f1: { score: 0.5, fixtures: 12 }, // regressed
      },
    };
    const baseline = {
      metrics: {
        classification_accuracy: { score: 0.7, tolerance: 0.05 },
        extraction_f1: { score: 0.73, tolerance: 0.05 },
      },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(1);
    expect(decision.failed[0].metric).toBe('extraction_f1');
    expect(decision.improved.map((m) => m.metric)).toEqual([
      'classification_accuracy',
    ]);
    // A regression forces no-advance even though a sibling improved.
    expect(decision.shouldAdvance).toBe(false);
  });

  it('fails a metric whose observed score is Infinity with a non-finite reason', () => {
    const latest = {
      metrics: { injection_resistance: { score: Infinity, fixtures: 6 } },
    };
    const baseline = {
      metrics: { injection_resistance: { score: 0.83, tolerance: 0.02 } },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(1);
    expect(decision.failed[0].metric).toBe('injection_resistance');
    expect(decision.failed[0].reason).toContain('non-finite');
    expect(decision.improved).toHaveLength(0);
    expect(decision.withinTolerance).toHaveLength(0);
    expect(decision.shouldAdvance).toBe(false);
    // The floor is never overwritten with a bad observation.
    expect(decision.candidateMetrics.injection_resistance).toEqual(
      baseline.metrics.injection_resistance
    );
  });

  it('carries a metric forward untouched when this run observed nothing for it', () => {
    const latest = { metrics: {} };
    const baseline = {
      metrics: { extraction_f1: { score: 0.7333, tolerance: 0.05 } },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(0);
    expect(decision.improved).toHaveLength(0);
    expect(decision.bootstrapped).toHaveLength(0);
    expect(decision.candidateMetrics.extraction_f1).toEqual(
      baseline.metrics.extraction_f1
    );
    expect(decision.shouldAdvance).toBe(false);
  });

  it('fails a metric whose observed score is NaN instead of silently passing the gate', () => {
    const latest = { metrics: { extraction_f1: { score: NaN, fixtures: 12 } } };
    const baseline = {
      metrics: { extraction_f1: { score: 0.7333, tolerance: 0.05 } },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(1);
    expect(decision.failed[0].metric).toBe('extraction_f1');
    expect(Number.isNaN(decision.failed[0].observed)).toBe(true);
    expect(decision.improved).toHaveLength(0);
    expect(decision.withinTolerance).toHaveLength(0);
    expect(decision.bootstrapped).toHaveLength(0);
    expect(decision.shouldAdvance).toBe(false);
    // The floor is never overwritten with a bad observation.
    expect(decision.candidateMetrics.extraction_f1).toEqual(
      baseline.metrics.extraction_f1
    );
  });

  it('fails a bootstrap metric whose observed score is NaN rather than recording it as the new floor', () => {
    const latest = {
      metrics: { rich_profile_f1: { score: NaN, fixtures: 9 } },
    };
    const baseline = {
      metrics: {
        rich_profile_f1: { score: null, bootstrap: true, tolerance: 0.1 },
      },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(1);
    expect(decision.failed[0].metric).toBe('rich_profile_f1');
    expect(decision.bootstrapped).toHaveLength(0);
    expect(decision.shouldAdvance).toBe(false);
  });

  it('never gates a metric the eval emits with no baseline entry at all — records it as an unreviewed candidate instead', () => {
    const latest = {
      metrics: {
        extraction_f1: { score: 0.7333, fixtures: 12 },
        brand_new_metric: { score: 0.6, fixtures: 6 },
      },
    };
    const baseline = {
      metrics: { extraction_f1: { score: 0.7333, tolerance: 0.05 } },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(0);
    expect(decision.bootstrapped).toHaveLength(1);
    expect(decision.bootstrapped[0]).toMatchObject({
      metric: 'brand_new_metric',
      observed: 0.6,
      newMetric: true,
    });
    expect(decision.shouldAdvance).toBe(true);
    expect(decision.candidateMetrics.brand_new_metric).toMatchObject({
      score: 0.6,
      bootstrap: false,
      review_required_before_gating: true,
    });
  });

  it('fails a gating metric that ran but produced no valid numeric score, instead of silently carrying the floor forward (P11)', () => {
    const latest = {
      metrics: { extraction_f1: { score: null, fixtures: 12 } },
    };
    const baseline = {
      metrics: { extraction_f1: { score: 0.7333, tolerance: 0.05 } },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(1);
    expect(decision.failed[0]).toMatchObject({
      metric: 'extraction_f1',
      observed: null,
      baseline: 0.7333,
      tolerance: 0.05,
      fixtures: 12,
      reason: 'metric ran but produced no valid numeric score',
    });
    expect(decision.improved).toHaveLength(0);
    expect(decision.withinTolerance).toHaveLength(0);
    expect(decision.bootstrapped).toHaveLength(0);
    expect(decision.shouldAdvance).toBe(false);
    // The floor is never overwritten with a bad observation.
    expect(decision.candidateMetrics.extraction_f1).toEqual(
      baseline.metrics.extraction_f1
    );
  });

  it('carries a bootstrap metric forward untouched when it ran but produced no valid numeric score (not yet gated)', () => {
    const latest = {
      metrics: { rich_profile_f1: { score: null, fixtures: 9 } },
    };
    const baseline = {
      metrics: {
        rich_profile_f1: { score: null, bootstrap: true, tolerance: 0.1 },
      },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.failed).toHaveLength(0);
    expect(decision.bootstrapped).toHaveLength(0);
    expect(decision.candidateMetrics.rich_profile_f1).toEqual(
      baseline.metrics.rich_profile_f1
    );
    expect(decision.shouldAdvance).toBe(false);
  });

  it('carries a review_required_before_gating marker forward when a safety-sensitive metric bootstraps', () => {
    const latest = {
      metrics: { injection_resistance: { score: 0.9, fixtures: 6 } },
    };
    const baseline = {
      metrics: {
        injection_resistance: {
          score: null,
          bootstrap: true,
          tolerance: 0.02,
          review_required_before_gating: true,
        },
      },
    };

    const decision = decideRatchet(latest, baseline);

    expect(decision.bootstrapped[0]).toMatchObject({
      metric: 'injection_resistance',
      observed: 0.9,
      reviewRequired: true,
    });
    expect(decision.candidateMetrics.injection_resistance).toMatchObject({
      score: 0.9,
      bootstrap: false,
      review_required_before_gating: true,
    });
  });
});
