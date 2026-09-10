// SPDX-License-Identifier: EUPL-1.2
/**
 * Phonetic matching helpers for contact name scoring.
 *
 * Uses the same `natural.DoubleMetaphone` instance shape as
 * BlockingKeyService / FellegiSunterMatcher so phonetic codes stay aligned
 * across the dedup pipeline.
 *
 * @module deduplication/scoring/phoneticMatching
 */

import natural from 'natural';

const doubleMetaphone = new natural.DoubleMetaphone();

/**
 * Double Metaphone phonetic encoding.
 * Returns primary and alternate phonetic codes for a name.
 */
export function encodeDoubleMetaphone(str: string): [string, string] {
  if (!str) return ['', ''];
  const [primary, alternate] = doubleMetaphone.process(str);
  return [primary ?? '', alternate ?? ''];
}

/**
 * Phonetic similarity between two strings.
 * Returns 1.0 for exact primary match, 0.7–0.8 for alternate matches, else 0.
 */
export function phoneticSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;

  const [primary1, alt1] = encodeDoubleMetaphone(str1);
  const [primary2, alt2] = encodeDoubleMetaphone(str2);

  if (primary1 && primary2 && primary1 === primary2) return 1.0;
  if (primary1 && alt2 && primary1 === alt2) return 0.8;
  if (alt1 && primary2 && alt1 === primary2) return 0.8;
  if (alt1 && alt2 && alt1 === alt2) return 0.7;

  return 0;
}
