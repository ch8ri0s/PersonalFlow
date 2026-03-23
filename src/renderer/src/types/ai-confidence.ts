// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Confidence Types
 *
 * Defines types for confidence levels and thresholds used
 * throughout the AI suggestion UI.
 */

/**
 * Discrete confidence level for UI display
 */
export type ConfidenceLevel = 'high' | 'medium' | 'low';

/**
 * Threshold configuration for confidence levels
 */
export interface ConfidenceThresholds {
  /** Minimum score for high confidence (default: 0.8) */
  high: number;
  /** Minimum score for medium confidence (default: 0.6) */
  medium: number;
  /** Minimum score for low confidence (default: 0.0) */
  low: number;
}

/**
 * Default confidence thresholds
 */
export const DEFAULT_THRESHOLDS: ConfidenceThresholds = {
  high: 0.8,
  medium: 0.6,
  low: 0.0,
};

/**
 * Interface for any item with a confidence score
 */
export interface WithConfidence {
  confidence: number;
}

/**
 * Confidence badge display variant
 */
export type ConfidenceDisplayVariant = 'badge' | 'text' | 'percentage' | 'icon';
