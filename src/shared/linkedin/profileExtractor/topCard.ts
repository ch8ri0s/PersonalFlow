// SPDX-License-Identifier: EUPL-1.2
/**
 * Top-card section extraction — name, headline, location — using
 * structural heuristics over obfuscated LinkedIn class names.
 *
 * Requires a `document` in scope (browser / happy-dom).
 *
 * @module shared/linkedin/profileExtractor/topCard
 */

import {
  findMainColumn,
  hasLocationKeyword,
  looksLikeFollowerCount,
  looksLikeUrl,
} from './domShared';

export interface TopCardData {
  name: string;
  headline: string;
  location: string;
}

function findTopSection(): Element | null {
  return findMainColumn()?.querySelector('section') ?? null;
}

function findNameElement(section: Element): Element | null {
  return section.querySelector('h1') ?? section.querySelector('h2');
}

function collectLeafTexts(section: Element): Element[] {
  return Array.from(section.querySelectorAll('h1, h2, h3, p, span')).filter(
    (el) => {
      if (el.children.length > 0) return false;
      const text = el.textContent?.trim() ?? '';
      return text.length > 2 && text.length < 200;
    }
  );
}

function isHeadlineCandidate(text: string): boolean {
  return (
    text.length >= 20 && !looksLikeFollowerCount(text) && !looksLikeUrl(text)
  );
}

function isLocationCandidate(text: string): boolean {
  return text.length < 80 && (hasLocationKeyword(text) || text.includes(','));
}

/**
 * Walk the top-card section using structural heuristics over obfuscated
 * LinkedIn class names. Returns empty strings when nothing usable is
 * found.
 */
export function extractTopCardData(): TopCardData {
  const result: TopCardData = { name: '', headline: '', location: '' };
  const section = findTopSection();
  if (!section) return result;

  const nameEl = findNameElement(section);
  if (nameEl?.textContent) result.name = nameEl.textContent.trim();

  let headlineFound = false;
  for (const el of collectLeafTexts(section)) {
    const text = el.textContent?.trim() ?? '';
    if (!headlineFound && el !== nameEl && isHeadlineCandidate(text)) {
      result.headline = text;
      headlineFound = true;
      continue;
    }
    if (headlineFound && !result.location && isLocationCandidate(text)) {
      result.location = text;
      break;
    }
  }
  return result;
}
