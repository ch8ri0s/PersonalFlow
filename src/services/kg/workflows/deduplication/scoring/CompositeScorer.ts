// SPDX-License-Identifier: EUPL-1.2
/**
 * Composite Scorer
 *
 * Calculates overall match scores by combining field-level similarity scores
 * with configurable weights.
 *
 * @module deduplication/scoring
 * @see FR-033: Weighted composite scoring
 */

import { DEFAULT_DEDUP_CONFIG } from '../config';
import {
  type ISimilarityCalculator,
  type SimilarityResult,
} from '../similarity';

/**
 * Field-specific match result
 */
export interface FieldMatchResult {
  /** Field name */
  field: string;

  /** Similarity result from calculator */
  similarity: SimilarityResult;

  /** Weight applied to this field */
  weight: number;

  /** Weighted contribution to final score */
  contribution: number;
}

/**
 * Complete scoring result for a candidate pair
 */
export interface ScoringResult {
  /** Overall composite score (0-1) */
  score: number;

  /** Individual field match results */
  fieldResults: FieldMatchResult[];

  /** Whether this pair should be auto-merged */
  autoMerge: boolean;

  /** Whether this pair needs review */
  needsReview: boolean;

  /** Classification of the match */
  classification:
    | 'definite'
    | 'probable'
    | 'possible'
    | 'unlikely'
    | 'no_match';

  /** Confidence in the classification */
  confidence: number;
}

/**
 * Calculator assignment for a field
 */
export interface FieldCalculator {
  /** Field name */
  field: string;

  /** Similarity calculator to use */
  calculator: ISimilarityCalculator;

  /** Whether the field is required for a match */
  required?: boolean;
}

/**
 * Configuration for CompositeScorer
 */
export interface CompositeScorerOptions {
  /** Field weights (field name -> weight) */
  weights?: Record<string, number>;

  /** Thresholds for classification */
  thresholds?: {
    autoMerge?: number;
    review?: number;
  };

  /** Minimum score to consider as match */
  minScore?: number;
}

/**
 * Composite scorer for combining field-level scores
 *
 * @example
 * ```typescript
 * const scorer = new CompositeScorer({
 *   weights: { email: 0.35, phone: 0.25, fullName: 0.2, company: 0.1, address: 0.1 }
 * });
 *
 * const result = scorer.score({
 *   email: calc.calculate(email1, email2),
 *   phone: calc.calculate(phone1, phone2),
 *   // ...
 * });
 * ```
 */
export class CompositeScorer {
  private readonly weights: Record<string, number>;
  private readonly autoMergeThreshold: number;
  private readonly reviewThreshold: number;
  private readonly minScore: number;

  constructor(options: CompositeScorerOptions = {}) {
    this.weights = options.weights ?? DEFAULT_DEDUP_CONFIG.contactWeights;
    this.autoMergeThreshold =
      options.thresholds?.autoMerge ??
      DEFAULT_DEDUP_CONFIG.thresholds.autoMerge;
    this.reviewThreshold =
      options.thresholds?.review ??
      DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold;
    this.minScore = options.minScore ?? 0;
  }

  /**
   * Calculate composite score from field-level similarity results
   *
   * @param fieldScores - Map of field name to similarity result
   * @returns Complete scoring result
   */
  score(fieldScores: Record<string, SimilarityResult>): ScoringResult {
    const fieldResults: FieldMatchResult[] = [];
    let weightedSum = 0;
    let totalWeight = 0;

    // Calculate weighted contributions
    for (const [field, similarity] of Object.entries(fieldScores)) {
      const weight = this.weights[field] ?? 0;

      if (weight > 0) {
        const contribution = similarity.score * weight;
        weightedSum += contribution;
        totalWeight += weight;

        fieldResults.push({
          field,
          similarity,
          weight,
          contribution,
        });
      }
    }

    // Calculate final score
    const score = totalWeight > 0 ? weightedSum / totalWeight : 0;

    // Determine classification and thresholds
    const classification = this.classify(score);
    const autoMerge = score >= this.autoMergeThreshold;
    const needsReview = score >= this.reviewThreshold && !autoMerge;
    const confidence = this.calculateConfidence(score, fieldResults);

    return {
      score,
      fieldResults,
      autoMerge,
      needsReview,
      classification,
      confidence,
    };
  }

  /**
   * Score with explicit field calculators
   *
   * @param record1 - First record fields
   * @param record2 - Second record fields
   * @param calculators - Field calculators to use
   * @returns Complete scoring result
   */
  scoreWithCalculators(
    record1: Record<string, string | string[]>,
    record2: Record<string, string | string[]>,
    calculators: FieldCalculator[]
  ): ScoringResult {
    const fieldScores: Record<string, SimilarityResult> = {};

    for (const { field, calculator, required } of calculators) {
      const value1 = record1[field];
      const value2 = record2[field];

      // Handle missing values
      if (
        value1 === undefined ||
        value1 === null ||
        value2 === undefined ||
        value2 === null
      ) {
        if (required) {
          // Required field missing - low score
          fieldScores[field] = {
            score: 0,
            algorithm: calculator.name,
            details: { reason: 'missing_required' },
          };
        }
        continue;
      }

      // Handle arrays vs strings
      if (Array.isArray(value1) || Array.isArray(value2)) {
        const arr1 = Array.isArray(value1) ? value1 : [value1];
        const arr2 = Array.isArray(value2) ? value2 : [value2];
        fieldScores[field] = calculator.calculateBestMatch(arr1, arr2);
      } else {
        fieldScores[field] = calculator.calculate(value1, value2);
      }
    }

    return this.score(fieldScores);
  }

  /**
   * Classify a score into match categories
   */
  private classify(
    score: number
  ): 'definite' | 'probable' | 'possible' | 'unlikely' | 'no_match' {
    if (score >= this.autoMergeThreshold) {
      return 'definite';
    }
    if (score >= this.reviewThreshold) {
      return 'probable';
    }
    if (score >= this.reviewThreshold * 0.8) {
      return 'possible';
    }
    if (score >= this.minScore) {
      return 'unlikely';
    }
    return 'no_match';
  }

  /**
   * Calculate confidence in the classification
   * Based on how decisive the score is relative to thresholds
   */
  private calculateConfidence(
    score: number,
    fieldResults: FieldMatchResult[]
  ): number {
    // Base confidence from score distance to thresholds
    let confidence = 0;

    if (score >= this.autoMergeThreshold) {
      // High score - confidence increases with distance above threshold
      confidence =
        0.8 +
        0.2 *
          ((score - this.autoMergeThreshold) / (1 - this.autoMergeThreshold));
    } else if (score >= this.reviewThreshold) {
      // Middle range - confidence is lower
      confidence =
        0.5 +
        0.3 *
          ((score - this.reviewThreshold) /
            (this.autoMergeThreshold - this.reviewThreshold));
    } else {
      // Low score - confidence increases with distance below threshold
      confidence =
        0.6 + 0.4 * ((this.reviewThreshold - score) / this.reviewThreshold);
    }

    // Adjust for field agreement
    const fieldAgreement = this.calculateFieldAgreement(fieldResults);
    confidence = confidence * 0.7 + fieldAgreement * 0.3;

    return Math.min(1, Math.max(0, confidence));
  }

  /**
   * Calculate how well fields agree with each other
   */
  private calculateFieldAgreement(fieldResults: FieldMatchResult[]): number {
    if (fieldResults.length === 0) return 0;

    const scores = fieldResults.map((r) => r.similarity.score);
    const mean = scores.reduce((a, b) => a + b, 0) / scores.length;

    // Calculate variance
    const variance =
      scores.reduce((sum, s) => sum + Math.pow(s - mean, 2), 0) / scores.length;

    // Low variance = high agreement
    // Normalize to 0-1 where 1 is perfect agreement
    return Math.max(0, 1 - Math.sqrt(variance) * 2);
  }

  /**
   * Get current weight configuration
   */
  getWeights(): Record<string, number> {
    return { ...this.weights };
  }

  /**
   * Get current threshold configuration
   */
  getThresholds(): { autoMerge: number; review: number } {
    return {
      autoMerge: this.autoMergeThreshold,
      review: this.reviewThreshold,
    };
  }
}
