// SPDX-License-Identifier: EUPL-1.2
/**
 * NameParser - Story 5.7: Smart Gmail Contact Suggestion Intelligence
 *
 * Deterministic regex-based name parsing for email display names.
 * Pure heuristic — no AI model dependency.
 *
 * Decision tree:
 * 1. Trim and normalize whitespace
 * 2. Strip salutations (Mr., Mrs., Dr., Prof., etc.)
 * 3. Strip suffixes (Jr., Sr., III, Ph.D., MBA, etc.)
 * 4. If "Last, First" (contains comma) → split on comma, swap
 * 5. Split by whitespace → first and last word
 *
 * Privacy-first: Only processes display names from email headers.
 */

/** Result of parsing a display name */
export interface ParsedName {
  first_name: string | null;
  last_name: string | null;
  confidence: number; // 0.0-1.0
}

/** Salutations to strip from the beginning of names */
const SALUTATION_REGEX =
  /^(?:Mr\.?|Mrs\.?|Ms\.?|Miss\.?|Dr\.?|Prof\.?|Rev\.?|Sir|Dame|Mx\.?)\s+/i;

/** Suffixes to strip from the end of names */
const SUFFIX_REGEX =
  /\s+(?:Jr\.?|Sr\.?|III?|IV|V|Ph\.?D\.?|M\.?D\.?|Esq\.?|MBA|CPA|DDS|RN)\.?$/i;

/** Capitalize first letter of a word */
function capitalize(word: string): string {
  if (!word) return word;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export class NameParser {
  /**
   * Parse a display name into first_name and last_name.
   * Optionally falls back to email prefix extraction.
   *
   * @param displayName - The display name from email headers
   * @param email - Optional email address for fallback extraction
   */
  parse(displayName?: string, email?: string): ParsedName {
    // Normalize input
    const trimmed = (displayName || '').trim().replace(/\s+/g, ' ');

    if (!trimmed) {
      // Fall back to email prefix if display name is empty
      if (email) {
        return this.parseFromEmail(email);
      }
      return { first_name: null, last_name: null, confidence: 0.0 };
    }

    const cleaned = this.stripTitles(trimmed);

    if (!cleaned) {
      return { first_name: null, last_name: null, confidence: 0.0 };
    }

    // Handle "Last, First" format
    if (cleaned.includes(',')) {
      return this.parseCommaFormat(cleaned);
    }

    return this.parseSpaceSeparated(cleaned);
  }

  /** Strip salutations and suffixes from a name string. */
  private stripTitles(name: string): string {
    let cleaned = name.replace(SALUTATION_REGEX, '').trim();

    // Strip suffixes (may need multiple passes for edge cases like "Jr. Ph.D.")
    let prevCleaned = '';
    while (prevCleaned !== cleaned) {
      prevCleaned = cleaned;
      cleaned = cleaned.replace(SUFFIX_REGEX, '').trim();
    }
    return cleaned;
  }

  /** Parse "Last, First" comma-separated format. */
  private parseCommaFormat(cleaned: string): ParsedName {
    const [lastPart, firstPart] = cleaned.split(',', 2);
    const last = lastPart?.trim() || null;
    const firstWords = (firstPart?.trim() || '').split(/\s+/);

    if (firstWords.length === 0 || !firstWords[0]) {
      return { first_name: null, last_name: last, confidence: 0.5 };
    }

    const first = firstWords[0];
    const confidence = firstWords.length > 1 ? 0.8 : 0.9;
    return { first_name: first, last_name: last, confidence };
  }

  /** Parse space-separated name parts. */
  private parseSpaceSeparated(cleaned: string): ParsedName {
    const parts = cleaned.split(/\s+/);

    if (parts.length === 1) {
      return { first_name: parts[0], last_name: null, confidence: 0.5 };
    }

    if (parts.length === 2) {
      return { first_name: parts[0], last_name: parts[1], confidence: 0.9 };
    }

    // 3+ parts: take first and last, treat middle as middle names/initials
    return {
      first_name: parts[0],
      last_name: parts[parts.length - 1],
      confidence: 0.8,
    };
  }

  /**
   * Extract name hint from email prefix when no display name is available.
   *
   * john.doe@example.com → { "John", "Doe", 0.3 }
   * john_doe@example.com → { "John", "Doe", 0.3 }
   * jdoe@example.com     → { "Jdoe", null, 0.2 }
   */
  parseFromEmail(email: string): ParsedName {
    if (!email || !email.includes('@')) {
      return { first_name: null, last_name: null, confidence: 0.0 };
    }

    const prefix = email.split('@')[0];
    if (!prefix) {
      return { first_name: null, last_name: null, confidence: 0.0 };
    }

    // Split on . or _ (common separators in email prefixes)
    const parts = prefix.split(/[._]/).filter(Boolean);

    if (parts.length >= 2) {
      return {
        first_name: capitalize(parts[0]),
        last_name: capitalize(parts[parts.length - 1]),
        confidence: 0.3,
      };
    }

    if (parts.length === 1 && parts[0]) {
      return {
        first_name: capitalize(parts[0]),
        last_name: null,
        confidence: 0.2,
      };
    }

    return { first_name: null, last_name: null, confidence: 0.0 };
  }
}
