// SPDX-License-Identifier: EUPL-1.2
import { levenshteinDistance } from '../../../../shared/matching/levenshtein';

/**
 * Helper class for string similarity calculations
 * Extracted from DuplicateSearchService to reduce file size
 */
export class StringSimilarityHelper {
  /**
   * Calculate similarity between two strings (0-1 range)
   */
  stringSimilarity(str1: string, str2: string): number {
    // Simple Levenshtein distance-based similarity
    const maxLength = Math.max(str1.length, str2.length);
    if (maxLength === 0) return 1;

    const distance = levenshteinDistance(str1, str2);
    return (maxLength - distance) / maxLength;
  }
}
