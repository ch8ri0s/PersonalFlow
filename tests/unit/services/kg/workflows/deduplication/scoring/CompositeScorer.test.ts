/**
 * CompositeScorer Unit Tests
 *
 * Tests for weighted composite scoring.
 *
 * @see FR-033: Weighted composite scoring
 */

import { describe, it, expect } from 'vitest';
import {
  CompositeScorer,
  MatchClassifier,
} from '../../../../../../../src/services/kg/workflows/deduplication/scoring';
import { type SimilarityResult } from '../../../../../../../src/services/kg/workflows/deduplication/similarity';

describe('CompositeScorer', () => {
  describe('Basic Scoring', () => {
    it('should calculate weighted average of field scores', () => {
      const scorer = new CompositeScorer({
        weights: { email: 0.5, phone: 0.3, name: 0.2 },
      });

      const result = scorer.score({
        email: { score: 1.0, algorithm: 'exact' },
        phone: { score: 0.0, algorithm: 'exact' },
        name: { score: 0.5, algorithm: 'jaro-winkler' },
      });

      // Expected: (1.0 * 0.5 + 0.0 * 0.3 + 0.5 * 0.2) / 1.0 = 0.6
      expect(result.score).toBeCloseTo(0.6, 2);
    });

    it('should ignore fields not in weight config', () => {
      const scorer = new CompositeScorer({
        weights: { email: 1.0 },
      });

      const result = scorer.score({
        email: { score: 0.8, algorithm: 'exact' },
        unknownField: { score: 1.0, algorithm: 'exact' },
      });

      expect(result.score).toBe(0.8);
    });

    it('should return 0 for empty field scores', () => {
      const scorer = new CompositeScorer();
      const result = scorer.score({});

      expect(result.score).toBe(0);
    });
  });

  describe('Field Results', () => {
    it('should include field-level contributions', () => {
      const scorer = new CompositeScorer({
        weights: { email: 0.5, phone: 0.5 },
      });

      const result = scorer.score({
        email: { score: 1.0, algorithm: 'exact' },
        phone: { score: 0.6, algorithm: 'exact' },
      });

      expect(result.fieldResults).toHaveLength(2);

      const emailResult = result.fieldResults.find((r) => r.field === 'email');
      expect(emailResult?.contribution).toBe(0.5);
      expect(emailResult?.weight).toBe(0.5);

      const phoneResult = result.fieldResults.find((r) => r.field === 'phone');
      expect(phoneResult?.contribution).toBe(0.3);
    });
  });

  describe('Classification', () => {
    it('should classify as auto-merge above threshold', () => {
      const scorer = new CompositeScorer({
        weights: { email: 1.0 },
        thresholds: { autoMerge: 0.85, review: 0.65 },
      });

      const result = scorer.score({
        email: { score: 0.9, algorithm: 'exact' },
      });

      expect(result.autoMerge).toBe(true);
      expect(result.needsReview).toBe(false);
      expect(result.classification).toBe('definite');
    });

    it('should classify as review between thresholds', () => {
      const scorer = new CompositeScorer({
        weights: { email: 1.0 },
        thresholds: { autoMerge: 0.85, review: 0.65 },
      });

      const result = scorer.score({
        email: { score: 0.75, algorithm: 'exact' },
      });

      expect(result.autoMerge).toBe(false);
      expect(result.needsReview).toBe(true);
      expect(result.classification).toBe('probable');
    });

    it('should classify as unlikely/no_match below review threshold', () => {
      const scorer = new CompositeScorer({
        weights: { email: 1.0 },
        thresholds: { autoMerge: 0.85, review: 0.65 },
      });

      const result = scorer.score({
        email: { score: 0.4, algorithm: 'exact' },
      });

      expect(result.autoMerge).toBe(false);
      expect(result.needsReview).toBe(false);
      // Score 0.4 is above minScore (0) so classified as 'unlikely'
      // Use toMatch for flexibility between unlikely/no_match
      expect(['unlikely', 'no_match']).toContain(result.classification);
    });
  });

  describe('Confidence Calculation', () => {
    it('should have high confidence for clear matches', () => {
      const scorer = new CompositeScorer({
        weights: { email: 0.5, phone: 0.5 },
      });

      const result = scorer.score({
        email: { score: 1.0, algorithm: 'exact' },
        phone: { score: 1.0, algorithm: 'exact' },
      });

      expect(result.confidence).toBeGreaterThan(0.9);
    });

    it('should have lower confidence for mixed scores', () => {
      const scorer = new CompositeScorer({
        weights: { email: 0.5, phone: 0.5 },
      });

      const result = scorer.score({
        email: { score: 1.0, algorithm: 'exact' },
        phone: { score: 0.0, algorithm: 'exact' },
      });

      expect(result.confidence).toBeLessThan(0.8);
    });
  });

  describe('Configuration', () => {
    it('should use default weights from config', () => {
      const scorer = new CompositeScorer();
      const weights = scorer.getWeights();

      expect(weights).toHaveProperty('email');
      expect(weights).toHaveProperty('phone');
      expect(weights).toHaveProperty('fullName');
    });

    it('should use custom thresholds', () => {
      const scorer = new CompositeScorer({
        thresholds: { autoMerge: 0.95, review: 0.8 },
      });

      const thresholds = scorer.getThresholds();
      expect(thresholds.autoMerge).toBe(0.95);
      expect(thresholds.review).toBe(0.8);
    });
  });
});

describe('MatchClassifier', () => {
  describe('Basic Classification', () => {
    it('should classify high scores as auto_merge', () => {
      const classifier = new MatchClassifier();

      const scoringResult = {
        score: 0.95,
        fieldResults: [],
        autoMerge: true,
        needsReview: false,
        classification: 'definite' as const,
        confidence: 0.95,
      };

      const result = classifier.classify(scoringResult);

      expect(result.category).toBe('auto_merge');
      expect(result.action).toBe('merge');
    });

    it('should classify medium scores as review', () => {
      const classifier = new MatchClassifier();

      const scoringResult = {
        score: 0.75,
        fieldResults: [],
        autoMerge: false,
        needsReview: true,
        classification: 'probable' as const,
        confidence: 0.75,
      };

      const result = classifier.classify(scoringResult);

      expect(result.category).toBe('review');
      expect(result.action).toBe('review');
      expect(result.requiresConfirmation).toBe(true);
    });

    it('should classify low scores as no_match', () => {
      const classifier = new MatchClassifier();

      const scoringResult = {
        score: 0.3,
        fieldResults: [],
        autoMerge: false,
        needsReview: false,
        classification: 'no_match' as const,
        confidence: 0.3,
      };

      const result = classifier.classify(scoringResult);

      expect(result.category).toBe('no_match');
      expect(result.action).toBe('skip');
    });
  });

  describe('Priority Calculation', () => {
    it('should assign higher priority to higher review scores', () => {
      const classifier = new MatchClassifier();

      const high = classifier.classify({
        score: 0.82,
        fieldResults: [],
        autoMerge: false,
        needsReview: true,
        classification: 'probable' as const,
        confidence: 0.82,
      });

      const low = classifier.classify({
        score: 0.68,
        fieldResults: [],
        autoMerge: false,
        needsReview: true,
        classification: 'probable' as const,
        confidence: 0.68,
      });

      expect(high.priority).toBeGreaterThan(low.priority!);
    });
  });

  describe('Reasons', () => {
    it('should include score-based reasons', () => {
      const classifier = new MatchClassifier();

      const result = classifier.classify({
        score: 0.9,
        fieldResults: [],
        autoMerge: true,
        needsReview: false,
        classification: 'definite' as const,
        confidence: 0.9,
      });

      // Check that reasons array has at least one entry containing score info
      expect(result.reasons.length).toBeGreaterThan(0);
      expect(result.reasons.some((r) => r.includes('Score'))).toBe(true);
    });

    it('should include high-confidence field reasons', () => {
      const classifier = new MatchClassifier();

      const result = classifier.classify({
        score: 0.95,
        fieldResults: [
          {
            field: 'email',
            similarity: { score: 1.0, algorithm: 'exact' },
            weight: 0.35,
            contribution: 0.35,
          },
        ],
        autoMerge: true,
        needsReview: false,
        classification: 'definite' as const,
        confidence: 0.95,
      });

      // Check that we have reasons that mention high confidence or the field
      expect(result.reasons.length).toBeGreaterThan(0);
      expect(
        result.reasons.some(
          (r) => r.includes('confidence') || r.includes('email')
        )
      ).toBe(true);
    });
  });

  describe('Batch Classification', () => {
    it('should sort by category then priority', () => {
      const classifier = new MatchClassifier();

      const results = [
        {
          score: 0.7,
          fieldResults: [],
          autoMerge: false,
          needsReview: true,
          classification: 'probable' as const,
          confidence: 0.7,
        },
        {
          score: 0.95,
          fieldResults: [],
          autoMerge: true,
          needsReview: false,
          classification: 'definite' as const,
          confidence: 0.95,
        },
        {
          score: 0.3,
          fieldResults: [],
          autoMerge: false,
          needsReview: false,
          classification: 'no_match' as const,
          confidence: 0.3,
        },
      ];

      const sorted = classifier.classifyBatch(results);

      expect(sorted[0].classification.category).toBe('auto_merge');
      expect(sorted[1].classification.category).toBe('review');
      expect(sorted[2].classification.category).toBe('no_match');
    });
  });

  describe('Statistics', () => {
    it('should calculate batch statistics', () => {
      const classifier = new MatchClassifier();

      const classifications = [
        {
          category: 'auto_merge' as const,
          confidence: 0.95,
          reasons: [],
          action: 'merge' as const,
          requiresConfirmation: false,
        },
        {
          category: 'review' as const,
          confidence: 0.75,
          reasons: [],
          action: 'review' as const,
          requiresConfirmation: true,
          priority: 5,
        },
        {
          category: 'no_match' as const,
          confidence: 0.3,
          reasons: [],
          action: 'skip' as const,
          requiresConfirmation: false,
        },
      ];

      const stats = classifier.getStats(classifications);

      expect(stats.total).toBe(3);
      expect(stats.autoMerge).toBe(1);
      expect(stats.review).toBe(1);
      expect(stats.noMatch).toBe(1);
      expect(stats.avgConfidence).toBeCloseTo(0.67, 1);
    });
  });

  describe('Configuration', () => {
    it('should use custom thresholds', () => {
      const classifier = new MatchClassifier({
        autoMergeThreshold: 0.95,
        reviewThreshold: 0.8,
      });

      const thresholds = classifier.getThresholds();
      expect(thresholds.autoMerge).toBe(0.95);
      expect(thresholds.review).toBe(0.8);
    });

    it('should require confirmation when configured', () => {
      const classifier = new MatchClassifier({
        requireAutoMergeConfirmation: true,
      });

      const result = classifier.classify({
        score: 0.95,
        fieldResults: [],
        autoMerge: true,
        needsReview: false,
        classification: 'definite' as const,
        confidence: 0.95,
      });

      expect(result.requiresConfirmation).toBe(true);
    });
  });

  describe('Custom Rules', () => {
    it('should apply custom classification rules', () => {
      const classifier = new MatchClassifier({
        customRules: [
          {
            name: 'email-only-match',
            condition: (result) =>
              result.fieldResults.some(
                (f) => f.field === 'email' && f.similarity.score === 1
              ) && result.score < 0.85,
            classification: 'review',
            priorityBoost: 10,
            reasons: ['Email exact match requires verification'],
          },
        ],
      });

      const result = classifier.classify({
        score: 0.75,
        fieldResults: [
          {
            field: 'email',
            similarity: { score: 1.0, algorithm: 'exact' },
            weight: 0.35,
            contribution: 0.35,
          },
        ],
        autoMerge: false,
        needsReview: true,
        classification: 'probable' as const,
        confidence: 0.75,
      });

      expect(result.reasons).toContain(
        'Email exact match requires verification'
      );
      expect(result.reasons).toContain('Matched rule: email-only-match');
    });
  });
});
