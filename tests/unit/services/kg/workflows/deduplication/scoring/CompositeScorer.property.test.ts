/**
 * Property-based tests for CompositeScorer (fast-check)
 *
 * Verifies the mathematical contract of weighted composite scoring:
 * the result is a convex combination of the weighted field scores
 * (bounded by their min/max), confidence stays in [0, 1], the
 * autoMerge/needsReview/classification outputs are mutually consistent,
 * and fields without a configured weight can never influence the score.
 *
 * @see FR-033: Weighted composite scoring
 */

import { describe, expect } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import { CompositeScorer } from '../../../../../../../src/services/kg/workflows/deduplication/scoring/CompositeScorer';
import type { SimilarityResult } from '../../../../../../../src/services/kg/workflows/deduplication/similarity';

const FIELD_POOL = [
  'email',
  'phone',
  'fullName',
  'company',
  'address',
  'website',
] as const;

const fieldName = fc.constantFrom(...FIELD_POOL);
const unitScore = fc.double({ min: 0, max: 1, noNaN: true });

const similarity = (score: number): SimilarityResult => ({
  score,
  algorithm: 'property-test',
});

const weightsArb = fc.dictionary(
  fieldName,
  fc.double({ min: 0.01, max: 1, noNaN: true }),
  { minKeys: 1, maxKeys: 6 }
);

const rawScoresArb = fc.dictionary(fieldName, unitScore, {
  minKeys: 0,
  maxKeys: 6,
});

/** review <= autoMerge, both in [0, 1] */
const thresholdsArb = fc
  .tuple(unitScore, unitScore)
  .map(([x, y]) => ({ review: Math.min(x, y), autoMerge: Math.max(x, y) }));

const toFieldScores = (
  rawScores: Record<string, number>
): Record<string, SimilarityResult> =>
  Object.fromEntries(
    Object.entries(rawScores).map(([field, score]) => [
      field,
      similarity(score),
    ])
  );

describe('CompositeScorer properties', () => {
  test.prop([weightsArb, rawScoresArb, thresholdsArb])(
    'score is a convex combination of the weighted field scores',
    (weights, rawScores, thresholds) => {
      const scorer = new CompositeScorer({ weights, thresholds });
      const result = scorer.score(toFieldScores(rawScores));

      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(1);

      const weightedScores = Object.entries(rawScores)
        .filter(([field]) => (weights[field] ?? 0) > 0)
        .map(([, score]) => score);

      if (weightedScores.length === 0) {
        expect(result.score).toBe(0);
        return;
      }

      const epsilon = 1e-9;
      expect(result.score).toBeGreaterThanOrEqual(
        Math.min(...weightedScores) - epsilon
      );
      expect(result.score).toBeLessThanOrEqual(
        Math.max(...weightedScores) + epsilon
      );
    }
  );

  test.prop([weightsArb, rawScoresArb, thresholdsArb])(
    'confidence is always within [0, 1]',
    (weights, rawScores, thresholds) => {
      const scorer = new CompositeScorer({ weights, thresholds });
      const result = scorer.score(toFieldScores(rawScores));
      expect(result.confidence).toBeGreaterThanOrEqual(0);
      expect(result.confidence).toBeLessThanOrEqual(1);
    }
  );

  test.prop([weightsArb, rawScoresArb, thresholdsArb])(
    'autoMerge, needsReview and classification are mutually consistent',
    (weights, rawScores, thresholds) => {
      const scorer = new CompositeScorer({ weights, thresholds });
      const result = scorer.score(toFieldScores(rawScores));

      expect(result.autoMerge).toBe(result.score >= thresholds.autoMerge);
      expect(result.needsReview).toBe(
        result.score >= thresholds.review && !result.autoMerge
      );
      if (result.autoMerge) {
        expect(result.classification).toBe('definite');
      } else if (result.needsReview) {
        expect(result.classification).toBe('probable');
      }
    }
  );

  test.prop([weightsArb, rawScoresArb, unitScore])(
    'fields without a configured weight never change the score',
    (weights, rawScores, extraScore) => {
      const scorer = new CompositeScorer({ weights });
      const base = toFieldScores(rawScores);
      const baseline = scorer.score(base);

      // 'unknownField' is outside FIELD_POOL, so it can never have a weight.
      const withExtra = scorer.score({
        ...base,
        unknownField: similarity(extraScore),
      });

      expect(withExtra.score).toBe(baseline.score);
      expect(withExtra.fieldResults).toHaveLength(baseline.fieldResults.length);
    }
  );

  test.prop([weightsArb, rawScoresArb])(
    'score equals the weighted sum of contributions reported in fieldResults',
    (weights, rawScores) => {
      const scorer = new CompositeScorer({ weights });
      const result = scorer.score(toFieldScores(rawScores));

      const totalWeight = result.fieldResults.reduce(
        (sum, fieldResult) => sum + fieldResult.weight,
        0
      );
      const totalContribution = result.fieldResults.reduce(
        (sum, fieldResult) => sum + fieldResult.contribution,
        0
      );

      if (totalWeight > 0) {
        expect(result.score).toBeCloseTo(totalContribution / totalWeight, 12);
      } else {
        expect(result.score).toBe(0);
      }
    }
  );
});
