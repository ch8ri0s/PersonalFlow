// SPDX-License-Identifier: EUPL-1.2
/**
 * Composite contact similarity from already-normalized entities.
 *
 * Extracted from ContactDeduplicationStrategy so field scoring and boost
 * rules stay under the cognitive-complexity budget.
 *
 * @module deduplication/scoring/contactCompositeScore
 */

import * as fuzz from 'fuzzball';
import type {
  NormalizedEntity,
  SimilarityScore,
  FieldWeights,
} from '../interfaces';
import {
  calculateNameSimilarity,
  calculateFullNameSimilarity,
} from './contactNameSimilarity';

interface ScoreAccumulator {
  fieldScores: Record<string, number>;
  weightedSum: number;
  totalWeight: number;
}

function scoreExactField(options: {
  value1: string | undefined;
  value2: string | undefined;
  field: string;
  weight: number;
  acc: ScoreAccumulator;
}): void {
  const { value1, value2, field, weight, acc } = options;
  if (!value1 || !value2) return;
  const score = value1 === value2 ? 1.0 : 0.0;
  acc.fieldScores[field] = score;
  acc.weightedSum += score * weight;
  acc.totalWeight += weight;
}

function scoreNameField(options: {
  value1: string | undefined;
  value2: string | undefined;
  field: string;
  weight: number;
  acc: ScoreAccumulator;
}): void {
  const { value1, value2, field, weight, acc } = options;
  if (!value1 || !value2) return;
  const score = calculateNameSimilarity(value1, value2);
  acc.fieldScores[field] = score;
  acc.weightedSum += score * weight;
  acc.totalWeight += weight;
}

function scoreCompanyField(options: {
  value1: string | undefined;
  value2: string | undefined;
  weight: number;
  acc: ScoreAccumulator;
}): void {
  const { value1, value2, weight, acc } = options;
  if (!value1 || !value2) return;
  const score = fuzz.ratio(value1, value2) / 100;
  acc.fieldScores.company = score;
  acc.weightedSum += score * weight;
  acc.totalWeight += weight;
}

function applyFullNameBoost(overall: number, fullNameScore: number): number {
  if (fullNameScore <= 0.85) return overall;
  const boost = (fullNameScore - 0.85) * 1.0;
  return Math.min(1, overall + boost);
}

function applyEmailExactBoost(
  overall: number,
  fieldScores: Record<string, number>,
  fullNameScore: number
): number {
  if (
    fieldScores.email === 1.0 &&
    ((fieldScores.lastName ?? 0) >= 0.6 || fullNameScore >= 0.5)
  ) {
    return Math.max(overall, 0.95);
  }
  return overall;
}

function applySameNameDifferentEmailBoost(
  overall: number,
  fieldScores: Record<string, number>,
  fullNameScore: number
): number {
  if (fullNameScore === 1 && fieldScores.email === 0) {
    return Math.max(overall, 0.87);
  }
  return overall;
}

/**
 * Score two already-normalized contact entities with field weights.
 */
export function scoreContactComposite(
  normalized1: NormalizedEntity,
  normalized2: NormalizedEntity,
  fieldWeights: FieldWeights
): SimilarityScore {
  const acc: ScoreAccumulator = {
    fieldScores: {},
    weightedSum: 0,
    totalWeight: 0,
  };
  const f1 = normalized1.normalizedFields;
  const f2 = normalized2.normalizedFields;

  scoreExactField({
    value1: f1.email,
    value2: f2.email,
    field: 'email',
    weight: fieldWeights.email,
    acc,
  });
  scoreExactField({
    value1: f1.phone,
    value2: f2.phone,
    field: 'phone',
    weight: fieldWeights.phone,
    acc,
  });
  scoreNameField({
    value1: f1.firstName,
    value2: f2.firstName,
    field: 'firstName',
    weight: fieldWeights.firstName,
    acc,
  });
  scoreNameField({
    value1: f1.lastName,
    value2: f2.lastName,
    field: 'lastName',
    weight: fieldWeights.lastName,
    acc,
  });

  const fullNameScore = calculateFullNameSimilarity(
    f1.firstName,
    f1.lastName,
    f2.firstName,
    f2.lastName
  );
  if (fullNameScore > 0.8) {
    acc.fieldScores.fullName = fullNameScore;
  }

  scoreCompanyField({
    value1: f1.company,
    value2: f2.company,
    weight: fieldWeights.company,
    acc,
  });

  let overall = acc.totalWeight > 0 ? acc.weightedSum / acc.totalWeight : 0;
  overall = applyFullNameBoost(overall, fullNameScore);
  overall = applyEmailExactBoost(overall, acc.fieldScores, fullNameScore);
  overall = applySameNameDifferentEmailBoost(
    overall,
    acc.fieldScores,
    fullNameScore
  );

  return { overall, fieldScores: acc.fieldScores };
}
