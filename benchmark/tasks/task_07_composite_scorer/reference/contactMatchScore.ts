// SPDX-License-Identifier: EUPL-1.2
/**
 * Composite contact-pair match scoring + classification.
 *
 * Aggregates per-field similarities into a single confidence score using the
 * configured field weights, then classifies the pair against the thresholds.
 * Only fields actually present participate; their weights are renormalized so
 * that missing fields never drag the score toward zero.
 */
import {
  DEFAULT_CONTACT_WEIGHTS,
  DEFAULT_THRESHOLDS,
  type ContactField,
  type ContactWeightsConfig,
  type ThresholdConfig,
} from './dedupConfig';

export type MatchClassification = 'auto_merge' | 'review' | 'no_match';

export interface ContactMatchResult {
  score: number;
  classification: MatchClassification;
}

export type FieldSimilarities = Partial<Record<ContactField, number>>;

/**
 * Score a candidate contact pair from its per-field similarities.
 *
 * @param fieldSimilarities - Map of field → similarity in [0, 1]. Absent fields
 *   (undefined/null) are ignored and their weight is redistributed.
 * @param weights - Field weights (defaults to the canonical contact weights).
 * @param thresholds - Classification thresholds (defaults to the canonical set).
 * @throws RangeError if any provided similarity is outside [0, 1] or not a number.
 */
export function scoreContactPair(
  fieldSimilarities: FieldSimilarities,
  weights: ContactWeightsConfig = DEFAULT_CONTACT_WEIGHTS,
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): ContactMatchResult {
  const present = Object.entries(fieldSimilarities).filter(
    ([, v]) => v !== undefined && v !== null
  ) as Array<[ContactField, number]>;

  for (const [field, sim] of present) {
    if (typeof sim !== 'number' || Number.isNaN(sim) || sim < 0 || sim > 1) {
      throw new RangeError(
        `similarity for "${field}" must be within [0, 1], got ${String(sim)}`
      );
    }
  }

  if (present.length === 0) {
    return { score: 0, classification: 'no_match' };
  }

  const totalWeight = present.reduce(
    (sum, [field]) => sum + (weights[field] ?? 0),
    0
  );

  let score: number;
  if (totalWeight > 0) {
    score = present.reduce(
      (sum, [field, sim]) => sum + ((weights[field] ?? 0) / totalWeight) * sim,
      0
    );
  } else {
    // Present fields carry no configured weight — fall back to equal weighting.
    score = present.reduce((sum, [, sim]) => sum + sim, 0) / present.length;
  }

  score = Math.min(1, Math.max(0, score));

  return { score, classification: classify(score, thresholds) };
}

function classify(
  score: number,
  thresholds: ThresholdConfig
): MatchClassification {
  if (score >= thresholds.autoMerge) return 'auto_merge';
  if (score >= thresholds.reviewThreshold) return 'review';
  return 'no_match';
}
