// SPDX-License-Identifier: EUPL-1.2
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

    const distance = this.levenshteinDistance(str1, str2);
    return (maxLength - distance) / maxLength;
  }

  /**
   * Calculate Levenshtein distance between two strings
   */
  levenshteinDistance(str1: string, str2: string): number {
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

  /**
   * Case- and whitespace-insensitive similarity ratio (0-1 range).
   *
   * Both inputs are lowercased, trimmed, and have internal whitespace collapsed
   * to a single space before comparison, then scored with the same
   * Levenshtein-based `stringSimilarity`.
   */
  similarityRatio(str1: string, str2: string): number {
    const a = this.canonicalize(str1);
    const b = this.canonicalize(str2);
    return this.stringSimilarity(a, b);
  }

  /**
   * True when `similarityRatio(str1, str2)` is at or above `threshold`.
   *
   * @param threshold - Minimum ratio to count as a match (default 0.8)
   */
  isMatch(str1: string, str2: string, threshold: number = 0.8): boolean {
    return this.similarityRatio(str1, str2) >= threshold;
  }

  private canonicalize(value: string): string {
    return value.toLowerCase().trim().replace(/\s+/g, ' ');
  }
}
