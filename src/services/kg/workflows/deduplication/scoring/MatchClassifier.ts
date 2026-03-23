// SPDX-License-Identifier: EUPL-1.2
/**
 * Match Classifier
 *
 * Classifies pairs into match/review/no-match categories based on
 * scoring results and business rules.
 *
 * @module deduplication/scoring
 * @see FR-034: Match classification and routing
 */

import { DEFAULT_DEDUP_CONFIG } from '../config';
import { type ScoringResult } from './CompositeScorer';

/**
 * Classification result for a candidate pair
 */
export interface ClassificationResult {
  /** Match category */
  category: 'auto_merge' | 'review' | 'no_match';

  /** Confidence in classification (0-1) */
  confidence: number;

  /** Reasons for the classification */
  reasons: string[];

  /** Priority for review queue (higher = more urgent) */
  priority?: number;

  /** Suggested action */
  action: 'merge' | 'review' | 'skip';

  /** Whether user confirmation is required */
  requiresConfirmation: boolean;
}

/**
 * Business rules for classification
 */
export interface ClassificationRule {
  /** Rule name for debugging */
  name: string;

  /** Condition to match */
  condition: (result: ScoringResult) => boolean;

  /** Classification to apply */
  classification: ClassificationResult['category'];

  /** Priority adjustment */
  priorityBoost?: number;

  /** Additional reasons to add */
  reasons?: string[];
}

/**
 * Configuration for MatchClassifier
 */
export interface MatchClassifierOptions {
  /** Auto-merge threshold */
  autoMergeThreshold?: number;

  /** Review threshold */
  reviewThreshold?: number;

  /** Custom classification rules */
  customRules?: ClassificationRule[];

  /** Whether to require confirmation for auto-merge */
  requireAutoMergeConfirmation?: boolean;
}

/**
 * Match classifier for routing pairs
 *
 * Uses scoring results and business rules to determine
 * whether a pair should be auto-merged, sent for review,
 * or skipped.
 *
 * @example
 * ```typescript
 * const classifier = new MatchClassifier();
 * const classification = classifier.classify(scoringResult);
 *
 * if (classification.action === 'merge') {
 *   await mergeService.merge(pair);
 * } else if (classification.action === 'review') {
 *   await reviewQueue.add(pair, classification.priority);
 * }
 * ```
 */
export class MatchClassifier {
  private readonly autoMergeThreshold: number;
  private readonly reviewThreshold: number;
  private readonly customRules: ClassificationRule[];
  private readonly requireAutoMergeConfirmation: boolean;

  constructor(options: MatchClassifierOptions = {}) {
    this.autoMergeThreshold =
      options.autoMergeThreshold ?? DEFAULT_DEDUP_CONFIG.thresholds.autoMerge;
    this.reviewThreshold =
      options.reviewThreshold ??
      DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold;
    this.customRules = options.customRules ?? [];
    this.requireAutoMergeConfirmation =
      options.requireAutoMergeConfirmation ?? false;
  }

  /**
   * Classify a scoring result
   *
   * @param result - Scoring result from CompositeScorer
   * @returns Classification with action and reasons
   *
   * Note: Classification logic with multiple thresholds and rule processing
   */
  // eslint-disable-next-line sonarjs/cognitive-complexity
  classify(result: ScoringResult): ClassificationResult {
    const reasons: string[] = [];
    let priority = 0;
    let category: ClassificationResult['category'] | undefined;
    let confidence: number = result.confidence;

    // Check custom rules first
    for (const rule of this.customRules) {
      if (rule.condition(result)) {
        category = rule.classification;
        priority += rule.priorityBoost ?? 0;
        if (rule.reasons) {
          reasons.push(...rule.reasons);
        }
        reasons.push(`Matched rule: ${rule.name}`);
      }
    }

    // Default classification based on thresholds (if no custom rule matched)
    if (category === undefined) {
      if (result.score >= this.autoMergeThreshold) {
        category = 'auto_merge';
        reasons.push(
          `Score ${result.score.toFixed(2)} >= auto-merge threshold ${this.autoMergeThreshold}`
        );

        // Check for high-confidence fields
        const highConfidenceFields = result.fieldResults.filter(
          (f) => f.similarity.score >= 0.95
        );
        if (highConfidenceFields.length > 0) {
          reasons.push(
            `High confidence on: ${highConfidenceFields.map((f) => f.field).join(', ')}`
          );
          priority += highConfidenceFields.length;
        }
      } else if (result.score >= this.reviewThreshold) {
        category = 'review';
        reasons.push(
          `Score ${result.score.toFixed(2)} between thresholds (${this.reviewThreshold} - ${this.autoMergeThreshold})`
        );

        // Calculate priority based on how close to auto-merge
        priority =
          Math.round(
            ((result.score - this.reviewThreshold) /
              (this.autoMergeThreshold - this.reviewThreshold)) *
              10
          ) + 5;

        // Check for conflicting fields
        const conflictingFields = result.fieldResults.filter(
          (f) => f.similarity.score < 0.5 && f.weight > 0.1
        );
        if (conflictingFields.length > 0) {
          reasons.push(
            `Conflicts on: ${conflictingFields.map((f) => f.field).join(', ')}`
          );
          priority = Math.max(1, priority - conflictingFields.length * 2);
        }
      } else {
        category = 'no_match';
        confidence = 1 - result.confidence;
        reasons.push(
          `Score ${result.score.toFixed(2)} < review threshold ${this.reviewThreshold}`
        );
      }
    }

    // At this point category is guaranteed to be assigned
    const finalCategory = category;

    // Determine action
    let action: ClassificationResult['action'];
    let requiresConfirmation = false;

    switch (finalCategory) {
      case 'auto_merge':
        action = 'merge';
        requiresConfirmation = this.requireAutoMergeConfirmation;
        break;
      case 'review':
        action = 'review';
        requiresConfirmation = true;
        break;
      case 'no_match':
      default:
        action = 'skip';
        break;
    }

    return {
      category: finalCategory,
      confidence,
      reasons,
      priority: priority > 0 ? priority : undefined,
      action,
      requiresConfirmation,
    };
  }

  /**
   * Classify multiple scoring results
   *
   * @param results - Array of scoring results
   * @returns Classifications sorted by priority
   */
  classifyBatch(
    results: ScoringResult[]
  ): Array<{ result: ScoringResult; classification: ClassificationResult }> {
    const classifications = results.map((result) => ({
      result,
      classification: this.classify(result),
    }));

    // Sort by category priority (auto_merge > review > no_match), then by priority/confidence
    return classifications.sort((a, b) => {
      const categoryOrder = { auto_merge: 0, review: 1, no_match: 2 };
      const catDiff =
        categoryOrder[a.classification.category] -
        categoryOrder[b.classification.category];
      if (catDiff !== 0) return catDiff;

      // Within same category, sort by priority (descending) or confidence
      const aPriority =
        a.classification.priority ?? a.classification.confidence * 10;
      const bPriority =
        b.classification.priority ?? b.classification.confidence * 10;
      return bPriority - aPriority;
    });
  }

  /**
   * Get statistics from a batch of classifications
   */
  getStats(classifications: ClassificationResult[]): {
    total: number;
    autoMerge: number;
    review: number;
    noMatch: number;
    avgConfidence: number;
  } {
    const stats = {
      total: classifications.length,
      autoMerge: 0,
      review: 0,
      noMatch: 0,
      avgConfidence: 0,
    };

    let totalConfidence = 0;

    for (const c of classifications) {
      totalConfidence += c.confidence;
      switch (c.category) {
        case 'auto_merge':
          stats.autoMerge++;
          break;
        case 'review':
          stats.review++;
          break;
        case 'no_match':
          stats.noMatch++;
          break;
      }
    }

    stats.avgConfidence =
      classifications.length > 0 ? totalConfidence / classifications.length : 0;

    return stats;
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
