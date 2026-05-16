// SPDX-License-Identifier: EUPL-1.2
/**
 * URL helpers for the Story 44 LinkedIn tab.
 *
 * Pure, side-effect-free string functions — no Electron dependencies.
 * Shared between the main-process URL construction
 * (`LinkedinTabBrowserService.navigateToContactProfile`) and renderer-side
 * pattern matching (Save URL button gate in `LinkedInTab.tsx`).
 */

/**
 * Matches a canonical LinkedIn profile-page URL. Narrower than 44.1's
 * "logged-in detection" pattern — profile pages only.
 */
export const LINKEDIN_PROFILE_URL_PATTERN =
  /^https:\/\/(?:www\.)?linkedin\.com\/in\/[^/?#]+\/?$/;

const PEOPLE_SEARCH_BASE =
  'https://www.linkedin.com/search/results/people/?keywords=';

/**
 * Strictly percent-encode a query string. `encodeURIComponent` leaves
 * apostrophes (and `!*()~`) unencoded; LinkedIn's search URL renders cleaner
 * with `%27`-encoded apostrophes (see Story 44.2 Dev Notes).
 */
function strictEncode(input: string): string {
  return encodeURIComponent(input).replace(/'/g, '%27');
}

/**
 * Canonicalise a stored LinkedIn URL for navigation.
 *
 * - Ensures `https://` prefix (`http://` upgraded, scheme-less prefixed).
 * - Strips a single trailing slash from path-bearing URLs (does not rewrite
 *   path segments themselves).
 * - Pass-through if already canonical.
 *
 * Throws on empty/whitespace input — callers must check upstream.
 */
export function canonicaliseLinkedInUrl(input: string): string {
  if (typeof input !== 'string') {
    throw new TypeError('canonicaliseLinkedInUrl: input must be a string');
  }
  const trimmed = input.trim();
  if (trimmed === '') {
    throw new Error('canonicaliseLinkedInUrl: input must not be empty');
  }

  let url = trimmed;
  if (url.startsWith('http://')) {
    url = `https://${url.slice('http://'.length)}`;
  } else if (!url.startsWith('https://')) {
    url = `https://${url}`;
  }

  // Strip one trailing slash only when it follows a path segment — leave
  // bare-host URLs ("https://www.linkedin.com/") alone. Implemented with
  // string ops instead of a regex (was `^https:\/\/[^/]+\/$`) to keep
  // Sonar rule S5852 (regex super-linear backtracking review) silent —
  // the regex was provably safe (complementary [^/]+ + anchored \/$ has
  // no backtracking surface), but Sonar's static analysis flagged it
  // anyway. The string-op form is unambiguous to both reader and tool.
  const schemeEnd = 'https://'.length;
  if (url.endsWith('/') && url.indexOf('/', schemeEnd) < url.length - 1) {
    url = url.slice(0, -1);
  }

  return url;
}

/**
 * Build a LinkedIn people-search URL pre-filled with `query`.
 *
 * Uses strict percent-encoding so spaces become `%20`, accents survive as
 * UTF-8 byte sequences, and apostrophes become `%27`. Throws on empty input.
 */
export function buildPeopleSearchUrl(query: string): string {
  if (typeof query !== 'string') {
    throw new TypeError('buildPeopleSearchUrl: query must be a string');
  }
  const trimmed = query.trim();
  if (trimmed === '') {
    throw new Error('buildPeopleSearchUrl: query must not be empty');
  }
  return `${PEOPLE_SEARCH_BASE}${strictEncode(trimmed)}`;
}
