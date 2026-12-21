// SPDX-License-Identifier: EUPL-1.2
/**
 * Deterministic email matching for the contacts search (Story 90.3). Pure,
 * no I/O, no model: `ContactLookupService` scans the current contact
 * addresses with it, and Story 90.6 reuses it for assistant lookups.
 *
 * A query is an email query when it is one whitespace-free token that holds
 * an `@` or has at least {@link MIN_EMAIL_QUERY_CHARS} characters, so a
 * two-letter name prefix stays on the FTS leg. An address matches when its
 * fold contains the folded token: a full address, a local part, a domain
 * (`@gmail.com`) or any fragment, in any case and with or without accents.
 *
 * ReDoS: one regex (`\p{M}` strip), a single character class with no
 * quantifier nesting, run on a token capped at {@link MAX_EMAIL_QUERY_CHARS}.
 */

/** RFC 5321 caps an address at 254 characters; longer tokens never match. */
export const MAX_EMAIL_QUERY_CHARS = 254;

/** A token without `@` needs this many characters to run the email leg. */
export const MIN_EMAIL_QUERY_CHARS = 3;

const COMBINING_MARKS = /\p{M}/gu;

/**
 * Case- and accent-insensitive form of `text`: NFD, combining marks
 * stripped, lowercase. `Zoé` → `zoe`, `ÅNGSTRÖM` → `angstrom`.
 */
export function foldSearchText(text: string): string {
  return text.normalize('NFD').replaceAll(COMBINING_MARKS, '').toLowerCase();
}

/**
 * The folded email token of a search query, or null when the query does not
 * run the email leg (blank, several words, too short, too long).
 */
export function emailQueryToken(query: string): string | null {
  const token = query.trim();
  if (!token || token.length > MAX_EMAIL_QUERY_CHARS) return null;
  if (/\s/.test(token)) return null;
  if (!token.includes('@') && token.length < MIN_EMAIL_QUERY_CHARS) {
    return null;
  }
  return foldSearchText(token);
}

/** True when `address` contains the folded `token` (from `emailQueryToken`). */
export function emailMatches(token: string, address: string | null): boolean {
  return typeof address === 'string' && foldSearchText(address).includes(token);
}
