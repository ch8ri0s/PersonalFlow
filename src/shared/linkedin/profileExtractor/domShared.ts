// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared text predicates + DOM root lookups used by more than one
 * section extractor (top-card, experience). Kept in one place so the
 * heuristics stay identical across sections.
 *
 * These require a `document` in scope (browser / happy-dom).
 *
 * @module shared/linkedin/profileExtractor/domShared
 */

const LOCATION_KEYWORDS = [
  'united states',
  'canada',
  'uk',
  'australia',
  'france',
  'germany',
  'india',
  'remote',
  'area',
];

export function hasLocationKeyword(text: string): boolean {
  const lower = text.toLowerCase();
  return LOCATION_KEYWORDS.some((kw) => lower.includes(kw));
}

export function looksLikeFollowerCount(text: string): boolean {
  // "1,234 followers" / "500+ connections" — both have a digit
  // followed by " followers" or " connections" somewhere. Plain
  // substring checks avoid the unbounded-quantifier regex Sonar
  // flags as a hotspot.
  const lower = text.toLowerCase();
  if (!(lower.includes('followers') || lower.includes('connections'))) {
    return false;
  }
  return /\d/.test(text);
}

export function looksLikeUrl(text: string): boolean {
  return text.startsWith('http://') || text.startsWith('https://');
}

/**
 * The main profile container — `.scaffold-layout__main` when present,
 * else the document `<main>`. Returns `null` when neither exists.
 */
export function findMainColumn(): Element | null {
  return (
    document.querySelector('.scaffold-layout__main') ??
    document.querySelector('main')
  );
}
