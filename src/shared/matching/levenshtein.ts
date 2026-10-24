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
 *
 * Two-row dynamic programme: `previous[j]` holds the distance between the
 * first `i - 1` characters of `str2` and the first `j` characters of `str1`.
 */
export function levenshteinDistance(str1: string, str2: string): number {
  let previous = Array.from({ length: str1.length + 1 }, (_, j) => j);

  for (let i = 1; i <= str2.length; i++) {
    const current = [i];
    for (let j = 1; j <= str1.length; j++) {
      const substitutionCost =
        str2.charAt(i - 1) === str1.charAt(j - 1) ? 0 : 1;
      current.push(
        Math.min(
          previous[j - 1] + substitutionCost, // substitution (or match)
          current[j - 1] + 1, // insertion
          previous[j] + 1 // deletion
        )
      );
    }
    previous = current;
  }

  return previous[str1.length];
}
