// SPDX-License-Identifier: EUPL-1.2
/**
 * Name-level similarity for contact deduplication (fuzzy + phonetic + token).
 *
 * @module deduplication/scoring/contactNameSimilarity
 */

import * as fuzz from 'fuzzball';
import { phoneticSimilarity } from './phoneticMatching';

/**
 * 3-step name similarity: fuzzy (typos) + phonetic (sound-alikes) + tokens.
 */
export function calculateNameSimilarity(name1: string, name2: string): number {
  if (!name1 || !name2) return 0;

  const fuzzyScore = fuzz.ratio(name1, name2) / 100;
  const phonScore = phoneticSimilarity(name1, name2);

  const tokens1 = name1.toLowerCase().split(/\s+/);
  const tokens2 = name2.toLowerCase().split(/\s+/);
  const commonTokens = tokens1.filter((t) => tokens2.includes(t)).length;
  const maxTokens = Math.max(tokens1.length, tokens2.length);
  const tokenScore = maxTokens > 0 ? commonTokens / maxTokens : 0;

  const combinedScore =
    Math.max(fuzzyScore, phonScore) * 0.7 + fuzzyScore * 0.1 + tokenScore * 0.2;

  return Math.min(1, combinedScore);
}

/**
 * Full-name similarity across first/last (and swapped order / initials).
 */
export function calculateFullNameSimilarity(
  firstName1: string | undefined,
  lastName1: string | undefined,
  firstName2: string | undefined,
  lastName2: string | undefined
): number {
  const fullName1 = `${firstName1 || ''} ${lastName1 || ''}`.trim();
  const fullName2 = `${firstName2 || ''} ${lastName2 || ''}`.trim();

  if (!fullName1 || !fullName2) return 0;

  const normalOrder = fuzz.ratio(fullName1, fullName2) / 100;
  const reversedName2 = `${lastName2 || ''} ${firstName2 || ''}`.trim();
  const reversedOrder = fuzz.ratio(fullName1, reversedName2) / 100;
  const partialScore = fuzz.partial_ratio(fullName1, fullName2) / 100;

  return Math.max(normalOrder, reversedOrder, partialScore * 0.9);
}
