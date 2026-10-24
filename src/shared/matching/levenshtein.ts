// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable security/detect-object-injection -- matrix indices are loop counters, never user-controlled keys (the rule is already off for the services/utils/renderer files this was moved from) */
/**
 * Levenshtein edit distance, shared by main and renderer.
 *
 * Pure leaf (see ./README.md): no imports, no I/O. Compares UTF-16 code
 * units, case-sensitively — callers normalize first when they need to.
 *
 * @module shared/matching/levenshtein
 */

/**
 * Minimum number of single-character insertions, deletions or substitutions
 * needed to turn `str1` into `str2`.
 */
export function levenshteinDistance(str1: string, str2: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1, // insertion
          matrix[i - 1][j] + 1 // deletion
        );
      }
    }
  }

  return matrix[str2.length][str1.length];
}
