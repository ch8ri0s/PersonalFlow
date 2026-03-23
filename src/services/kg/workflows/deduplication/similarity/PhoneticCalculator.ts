// SPDX-License-Identifier: EUPL-1.2
/**
 * Phonetic Similarity Calculator
 *
 * Calculates similarity using phonetic encoding (Double Metaphone).
 * Useful for matching names that sound alike but are spelled differently.
 *
 * @module deduplication/similarity
 * @see FR-032: Field-specific similarity algorithms
 */

import {
  BaseSimilarityCalculator,
  type SimilarityResult,
} from './SimilarityCalculator';

/**
 * Configuration for Phonetic calculator
 */
export interface PhoneticConfig {
  /**
   * Whether to normalize strings before encoding
   * @default true
   */
  normalize?: boolean;

  /**
   * Maximum code length
   * @default 4
   */
  maxCodeLength?: number;
}

/**
 * Phonetic (Double Metaphone) similarity calculator
 *
 * @example
 * ```typescript
 * const calc = new PhoneticCalculator();
 * calc.calculate('Smith', 'Smyth'); // { score: 1, algorithm: 'phonetic' }
 * calc.calculate('Stephen', 'Steven'); // { score: 1, algorithm: 'phonetic' }
 * ```
 */
export class PhoneticCalculator extends BaseSimilarityCalculator {
  readonly name = 'phonetic';

  private readonly shouldNormalize: boolean;
  private readonly maxCodeLength: number;

  constructor(config: PhoneticConfig = {}) {
    super();
    this.shouldNormalize = config.normalize ?? true;
    this.maxCodeLength = config.maxCodeLength ?? 4;
  }

  /**
   * Calculate phonetic similarity
   */
  calculate(value1: string, value2: string): SimilarityResult {
    const s1 = this.shouldNormalize ? this.normalize(value1) : value1;
    const s2 = this.shouldNormalize ? this.normalize(value2) : value2;

    // Handle empty strings
    if (!s1 && !s2) {
      return {
        score: 1,
        algorithm: this.name,
        details: { reason: 'both_empty' },
      };
    }
    if (!s1 || !s2) {
      return {
        score: 0,
        algorithm: this.name,
        details: { reason: 'one_empty' },
      };
    }

    // Generate phonetic codes
    const code1 = this.doubleMetaphone(s1);
    const code2 = this.doubleMetaphone(s2);

    // Check if primary or secondary codes match
    const primaryMatch = code1.primary === code2.primary;
    const secondaryMatch =
      code1.secondary === code2.secondary ||
      code1.primary === code2.secondary ||
      code1.secondary === code2.primary;

    let score = 0;
    if (primaryMatch) {
      score = 1;
    } else if (secondaryMatch) {
      score = 0.9;
    } else {
      // Calculate partial match
      score = this.partialCodeMatch(code1.primary, code2.primary);
    }

    return {
      score,
      algorithm: this.name,
      details: {
        code1: code1.primary,
        code2: code2.primary,
        primaryMatch,
        secondaryMatch,
      },
    };
  }

  /**
   * Double Metaphone phonetic encoding
   * Generates primary and secondary phonetic codes
   *
   * Note: This is a well-known algorithm implementation with inherent complexity.
   * The switch statement covers all alphabet letters with specific phonetic rules.
   */
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity, max-lines-per-function
  private doubleMetaphone(word: string): {
    primary: string;
    secondary: string;
  } {
    if (!word) return { primary: '', secondary: '' };

    let input = word.toUpperCase();
    let primary = '';
    let secondary = '';
    let current = 0;

    // Skip initial sounds that are silent
    if (
      input.startsWith('GN') ||
      input.startsWith('KN') ||
      input.startsWith('PN') ||
      input.startsWith('WR') ||
      input.startsWith('PS')
    ) {
      current = 1;
    }

    // Handle initial 'X' -> 'S'
    if (input.startsWith('X')) {
      primary += 'S';
      secondary += 'S';
      current = 1;
    }

    // Handle initial 'WH' -> 'W'
    if (input.startsWith('WH')) {
      primary += 'A';
      secondary += 'A';
      current = 2;
    }

    while (current < input.length && primary.length < this.maxCodeLength) {
      const char = input[current];
      const next = input[current + 1] || '';
      const prev = input[current - 1] || '';

      switch (char) {
        case 'A':
        case 'E':
        case 'I':
        case 'O':
        case 'U':
          if (current === 0) {
            primary += 'A';
            secondary += 'A';
          }
          current++;
          break;

        case 'B':
          primary += 'P';
          secondary += 'P';
          current += next === 'B' ? 2 : 1;
          break;

        case 'C':
          if (next === 'H') {
            primary += 'X';
            secondary += 'X';
            current += 2;
          } else if (['I', 'E', 'Y'].includes(next)) {
            primary += 'S';
            secondary += 'S';
            current += 1;
          } else {
            primary += 'K';
            secondary += 'K';
            current += next === 'C' ? 2 : 1;
          }
          break;

        case 'D':
          if (
            next === 'G' &&
            ['I', 'E', 'Y'].includes(input[current + 2] || '')
          ) {
            primary += 'J';
            secondary += 'J';
            current += 3;
          } else {
            primary += 'T';
            secondary += 'T';
            current += next === 'D' ? 2 : 1;
          }
          break;

        case 'F':
          primary += 'F';
          secondary += 'F';
          current += next === 'F' ? 2 : 1;
          break;

        case 'G':
          if (next === 'H') {
            // GH is silent before consonant at end, or sounds like F
            current += 2;
          } else if (['I', 'E', 'Y'].includes(next)) {
            primary += 'J';
            secondary += 'K';
            current += 1;
          } else if (next === 'N') {
            current += 2;
          } else {
            primary += 'K';
            secondary += 'K';
            current += next === 'G' ? 2 : 1;
          }
          break;

        case 'H':
          // H is silent except between vowels
          if (
            ['A', 'E', 'I', 'O', 'U'].includes(prev) &&
            ['A', 'E', 'I', 'O', 'U'].includes(next)
          ) {
            primary += 'H';
            secondary += 'H';
          }
          current++;
          break;

        case 'J':
          primary += 'J';
          secondary += 'J';
          current += next === 'J' ? 2 : 1;
          break;

        case 'K':
          primary += 'K';
          secondary += 'K';
          current += next === 'K' ? 2 : 1;
          break;

        case 'L':
          primary += 'L';
          secondary += 'L';
          current += next === 'L' ? 2 : 1;
          break;

        case 'M':
          primary += 'M';
          secondary += 'M';
          current += next === 'M' ? 2 : 1;
          break;

        case 'N':
          primary += 'N';
          secondary += 'N';
          current += next === 'N' ? 2 : 1;
          break;

        case 'P':
          if (next === 'H') {
            primary += 'F';
            secondary += 'F';
            current += 2;
          } else {
            primary += 'P';
            secondary += 'P';
            current += next === 'P' ? 2 : 1;
          }
          break;

        case 'Q':
          primary += 'K';
          secondary += 'K';
          current += next === 'U' ? 2 : 1;
          break;

        case 'R':
          primary += 'R';
          secondary += 'R';
          current += next === 'R' ? 2 : 1;
          break;

        case 'S':
          if (next === 'H') {
            primary += 'X';
            secondary += 'X';
            current += 2;
          } else if (
            ['I', 'E', 'Y'].includes(next) &&
            input.substring(current, current + 4) === 'SION'
          ) {
            primary += 'X';
            secondary += 'S';
            current += 4;
          } else {
            primary += 'S';
            secondary += 'S';
            current += next === 'S' ? 2 : 1;
          }
          break;

        case 'T':
          if (next === 'I' && ['O', 'A'].includes(input[current + 2] || '')) {
            primary += 'X';
            secondary += 'X';
            current += 3;
          } else if (next === 'H') {
            primary += '0';
            secondary += 'T';
            current += 2;
          } else if (next === 'C' && input[current + 2] === 'H') {
            current += 3;
          } else {
            primary += 'T';
            secondary += 'T';
            current += next === 'T' ? 2 : 1;
          }
          break;

        case 'V':
          primary += 'F';
          secondary += 'F';
          current += next === 'V' ? 2 : 1;
          break;

        case 'W':
        case 'Y':
          // W and Y are semivowels, treated the same - get 'A' when followed by vowel
          if (['A', 'E', 'I', 'O', 'U'].includes(next)) {
            primary += 'A';
            secondary += 'A';
          }
          current++;
          break;

        case 'X':
          primary += 'KS';
          secondary += 'KS';
          current += next === 'X' ? 2 : 1;
          break;

        case 'Z':
          primary += 'S';
          secondary += 'S';
          current += next === 'Z' ? 2 : 1;
          break;

        default:
          current++;
      }
    }

    return {
      primary: primary.substring(0, this.maxCodeLength),
      secondary: secondary.substring(0, this.maxCodeLength),
    };
  }

  /**
   * Calculate partial match between two phonetic codes
   */
  private partialCodeMatch(code1: string, code2: string): number {
    if (!code1 || !code2) return 0;

    const maxLen = Math.max(code1.length, code2.length);
    let matches = 0;

    for (let i = 0; i < Math.min(code1.length, code2.length); i++) {
      if (code1[i] === code2[i]) {
        matches++;
      } else {
        break; // Stop at first mismatch
      }
    }

    return matches / maxLen;
  }
}
