// SPDX-License-Identifier: EUPL-1.2
/**
 * Confidence Utilities
 *
 * Functions for converting confidence scores to levels, labels, and percentages.
 */

import type {
  ConfidenceLevel,
  ConfidenceThresholds,
} from '../../types/ai-confidence';
import { DEFAULT_THRESHOLDS } from '../../types/ai-confidence';

/**
 * Convert a confidence score (0-1) to a discrete level
 */
export function confidenceToLevel(
  score: number,
  thresholds: ConfidenceThresholds = DEFAULT_THRESHOLDS
): ConfidenceLevel {
  if (score >= thresholds.high) return 'high';
  if (score >= thresholds.medium) return 'medium';
  return 'low';
}

/**
 * Convert a confidence score (0-1) to a percentage string
 */
export function confidenceToPercentage(score: number): string {
  return `${Math.round(score * 100)}%`;
}

/**
 * Get a human-readable label for a confidence level
 */
export function confidenceToLabel(level: ConfidenceLevel): string {
  const labels: Record<ConfidenceLevel, string> = {
    high: 'High',
    medium: 'Medium',
    low: 'Low',
  };
  return labels[level];
}

/**
 * Get an accessibility description for a confidence score
 */
export function getConfidenceAriaLabel(
  score: number,
  thresholds: ConfidenceThresholds = DEFAULT_THRESHOLDS
): string {
  const level = confidenceToLevel(score, thresholds);
  const percentage = confidenceToPercentage(score);
  return `Confidence: ${percentage} (${level} confidence)`;
}

/**
 * Check if a confidence score requires review
 */
export function requiresReview(
  score: number,
  thresholds: ConfidenceThresholds = DEFAULT_THRESHOLDS
): boolean {
  return score < thresholds.medium;
}

/**
 * Get a review reason for low confidence items
 */
export function getReviewReason(level: ConfidenceLevel): string | null {
  if (level === 'low') {
    return 'Review recommended - AI confidence is low for this suggestion';
  }
  return null;
}
