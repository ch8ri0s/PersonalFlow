// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure parsing helpers for the shared LinkedIn profile extractor
 * (string-in, string-out — fully unit-testable, no `document`).
 *
 * @module shared/linkedin/profileExtractor/parsing
 */

/**
 * Split a full name into first + last. Single-token names become
 * `first` only; the rest joins into `last`.
 *
 * @pure
 */
export function splitName(fullName: string): {
  first: string;
  last: string;
} {
  const parts = fullName.split(/\s+/).filter(Boolean);
  const [first = '', ...rest] = parts;
  return { first, last: rest.join(' ') };
}

export interface HeadlineMatch {
  jobTitle: string;
  company: string;
}

/** Count total occurrences of any separator in `haystack`. */
function countOccurrences(
  haystack: string,
  separators: readonly string[]
): number {
  let total = 0;
  for (const sep of separators) {
    let idx = haystack.indexOf(sep);
    while (idx !== -1) {
      total++;
      idx = haystack.indexOf(sep, idx + sep.length);
    }
  }
  return total;
}

/** Find the earliest-positioned separator. */
function findEarliestSeparator(
  haystack: string,
  separators: readonly string[]
): { index: number; sep: string } | null {
  let earliest = -1;
  let earliestSep = '';
  for (const sep of separators) {
    const idx = haystack.indexOf(sep);
    if (idx === -1) continue;
    if (earliest === -1 || idx < earliest) {
      earliest = idx;
      earliestSep = sep;
    }
  }
  return earliest === -1 ? null : { index: earliest, sep: earliestSep };
}

/**
 * Single separator-based parser. Splits `headline` at the first
 * occurrence of any separator (case-insensitive when
 * `caseInsensitive`), with an optional `maxCount` guard — when the
 * separators combined appear more than `maxCount` times the headline
 * is treated as a list (e.g. `"Expert | Lead | Manager"`), not a
 * pattern, and `null` is returned.
 *
 * Avoids `String.prototype.match` entirely — bounded-time indexOf
 * splits sidestep Sonar's regex-backtracking hotspot rule (S5852).
 */
function splitOnSeparator(
  headline: string,
  separators: readonly string[],
  options: { caseInsensitive?: boolean; maxCount?: number } = {}
): HeadlineMatch | null {
  const haystack = options.caseInsensitive ? headline.toLowerCase() : headline;

  if (
    typeof options.maxCount === 'number' &&
    countOccurrences(haystack, separators) > options.maxCount
  ) {
    return null;
  }

  const hit = findEarliestSeparator(haystack, separators);
  if (!hit) return null;

  return {
    jobTitle: headline.substring(0, hit.index).trim(),
    company: headline.substring(hit.index + hit.sep.length).trim(),
  };
}

/**
 * Strategy table for `parseHeadline`. Order matters — earliest match
 * wins. Each entry encodes its separator(s) and maxCount guard as
 * data, not a per-pattern function body, so adding a new pattern is a
 * single row (and the duplication detector has nothing to flag).
 */
const HEADLINE_STRATEGIES: ReadonlyArray<(h: string) => HeadlineMatch | null> =
  [
    (h) => splitOnSeparator(h, [' at ', ' @ '], { caseInsensitive: true }),
    // Bare `|` / en-dash / em-dash — NOT space-padded. LinkedIn headlines
    // are hand-typed and `"CTO|Acme"` (no spaces) is common; requiring
    // `" | "` silently dropped both job_title and company for those
    // profiles. `splitOnSeparator` trims each side, so the padded form
    // parses identically. Measured divergence D2 in
    // `tests/unit/shared/linkedin/profileExtractorParity.test.ts`.
    (h) => splitOnSeparator(h, ['|', '–', '—'], { maxCount: 1 }),
    // ` - ` stays space-padded on purpose: a bare `-` would split
    // hyphenated words ("Co-founder", "e-commerce").
    (h) => splitOnSeparator(h, [' - '], { maxCount: 1 }),
    (h) => splitOnSeparator(h, [', '], {}),
  ];

/**
 * Parse a LinkedIn headline string into job title + company by
 * matching common separator patterns. Order:
 *
 *   "Software Engineer at Acme"   → { jobTitle: "Software Engineer", company: "Acme" }
 *   "CEO @ Acme"                  → ditto
 *   "Software Engineer | Acme"    → ditto (single separator only)
 *   "Software Engineer|Acme"      → ditto (separator need not be padded)
 *   "Software Engineer - Acme"    → ditto (single ` - ` only)
 *   "Software Engineer, Acme"     → ditto
 *   "Expert | Lead | Manager"     → { jobTitle: "<whole>", company: "" }  (list, not pattern)
 *
 * No pattern match → entire headline is the job title.
 *
 * @pure
 */
export function parseHeadline(headline: string): HeadlineMatch {
  for (const strategy of HEADLINE_STRATEGIES) {
    const result = strategy(headline);
    if (result) return result;
  }
  return { jobTitle: headline, company: '' };
}

/**
 * Normalize a LinkedIn profile URL — drop the protocol+host (always
 * `https://www.linkedin.com`), drop query params + hash, drop trailing
 * slash. Falls back to the original string when parsing fails.
 *
 * @pure
 */
export function cleanLinkedInUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `https://www.linkedin.com${parsed.pathname.replace(/\/$/, '')}`;
  } catch {
    return url;
  }
}
