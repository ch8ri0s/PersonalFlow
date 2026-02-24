// SPDX-License-Identifier: EUPL-1.2
/**
 * Scoring Module Exports
 *
 * @module deduplication/scoring
 */

export {
  CompositeScorer,
  type FieldMatchResult,
  type ScoringResult,
  type FieldCalculator,
  type CompositeScorerOptions,
} from './CompositeScorer';

export {
  MatchClassifier,
  type ClassificationResult,
  type ClassificationRule,
  type MatchClassifierOptions,
} from './MatchClassifier';
