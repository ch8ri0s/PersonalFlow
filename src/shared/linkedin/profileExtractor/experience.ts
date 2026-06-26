// SPDX-License-Identifier: EUPL-1.2
/**
 * Current-experience extraction for the shared LinkedIn profile
 * extractor. Handles class-based layouts (single-role + grouped
 * multi-role), a visual-hierarchy fallback when class selectors miss,
 * and a headline-parse fallback for career-break / self-employed
 * profiles.
 *
 * Requires a `document` in scope (browser / happy-dom).
 *
 * @module shared/linkedin/profileExtractor/experience
 */

import {
  hasLocationKeyword,
  looksLikeFollowerCount,
  looksLikeUrl,
} from './domShared';
import { parseHeadline } from './parsing';

export interface CurrentExperience {
  jobTitle: string;
  company: string;
  companyLogoUrl: string;
}

function findExperienceSection(): Element | null {
  const expAnchor =
    document.querySelector('#experience') ??
    document.querySelector('section.experience-section');
  if (expAnchor) {
    return expAnchor.closest('section') ?? expAnchor.parentElement;
  }
  for (const s of Array.from(document.querySelectorAll('section'))) {
    const heading = s.querySelector('h2, h3');
    if (/^experience$/i.test(heading?.textContent?.trim() ?? '')) {
      return s;
    }
  }
  return null;
}

function readCompanyLogo(firstExp: Element): string {
  const logoEl = firstExp.querySelector(
    'img.ivm-view-attr__img--centered, img.EntityPhoto-square-3, img.pv-entity__logo-img'
  );
  if (!(logoEl instanceof HTMLImageElement)) return '';
  if (!logoEl.src || logoEl.src.includes('ghost')) return '';
  return logoEl.src;
}

function readVisibleTexts(el: Element): string[] {
  return Array.from(el.querySelectorAll('span[aria-hidden="true"]'))
    .map((s) => s.textContent?.trim() ?? '')
    .filter(Boolean);
}

function readGroupedLayout(
  firstExp: Element,
  nestedList: Element,
  fallbackTexts: string[]
): { jobTitle: string; company: string } {
  const topContainer =
    firstExp.querySelector('.pvs-entity--with-path') ??
    firstExp.querySelector('.pvs-entity');
  const topSpans: string[] = [];
  if (topContainer) {
    topContainer
      .querySelectorAll(':scope > div span[aria-hidden="true"]')
      .forEach((s) => {
        const t = s.textContent?.trim() ?? '';
        if (t) topSpans.push(t);
      });
  }
  const company = topSpans[0] ?? fallbackTexts[0] ?? '';
  const nestedSpans = nestedList.querySelectorAll('span[aria-hidden="true"]');
  const jobTitle = nestedSpans[0]?.textContent?.trim() ?? '';
  return { jobTitle, company };
}

function readSingleRoleLayout(texts: string[]): {
  jobTitle: string;
  company: string;
} {
  const jobTitle = texts[0] ?? '';
  const company = texts[1] ? (texts[1].split('·')[0]?.trim() ?? '') : '';
  return { jobTitle, company };
}

function readLegacyFallback(
  firstExp: Element,
  current: { jobTitle: string; company: string }
): { jobTitle: string; company: string } {
  let { jobTitle, company } = current;
  if (!jobTitle) {
    const titleEl = firstExp.querySelector(
      '.t-bold span[aria-hidden="true"], .pv-entity__summary-info h3'
    );
    if (titleEl?.textContent) jobTitle = titleEl.textContent.trim();
  }
  if (!company) {
    const companyEl = firstExp.querySelector(
      '.t-14.t-normal span[aria-hidden="true"], .pv-entity__secondary-title'
    );
    if (companyEl?.textContent) {
      company = companyEl.textContent.trim().replace(/^·\s*/, '');
    }
  }
  return { jobTitle, company };
}

/**
 * Find the first "experience card" inside the Experience section.
 * Class names rotate; the structural shape (list item containing an
 * image and text) is more stable. Falls back to the first `<li>` when
 * the canonical classes are absent.
 */
function findFirstExperienceCard(section: Element): Element | null {
  return (
    section.querySelector(
      '.pvs-list__paged-list-item, li.pv-entity__position-group-role-item'
    ) ?? section.querySelector('li')
  );
}

/**
 * LinkedIn wraps the company name in `<a href="/company/<slug>/">` on
 * every Experience card it serves — even for templates where the
 * class-based selectors miss. When absent (career break, self-employed,
 * education-only profile), this returns `''` and the visual-hierarchy
 * walk takes over.
 */
function extractCompanyFromLink(card: Element): string {
  const link = card.querySelector('a[href*="/company/"]');
  if (!(link instanceof HTMLAnchorElement)) return '';
  const raw = (link.textContent ?? '').trim();
  // " · Full-time" / " · Hybrid" / employment-type suffix.
  return raw.split('·')[0]?.trim() ?? '';
}

interface StyledLeaf {
  text: string;
  weight: number;
  size: number;
  insideCompanyLink: boolean;
}

const DATE_RANGE_HINT = /\b(present|yrs?|mos?|20\d{2}|19\d{2})\b/i;

/**
 * A leaf is plausibly a job title when it isn't a date range, a
 * location string, a follower count, or a URL.
 */
function isPlausibleJobTitle(text: string): boolean {
  if (text.length < 2 || text.length > 120) return false;
  if (DATE_RANGE_HINT.test(text)) return false;
  if (hasLocationKeyword(text)) return false;
  if (looksLikeFollowerCount(text)) return false;
  if (looksLikeUrl(text)) return false;
  return true;
}

function getDefaultView(el: Element): Window | null {
  return el.ownerDocument?.defaultView ?? null;
}

function isElementVisible(el: Element, win: Window): boolean {
  // `visually-hidden` is LinkedIn's SR-only label wrapper — text like
  // "Company:" / "Position:" lives here. Skipping it keeps the visible
  // bold text from being shadowed by an invisible duplicate.
  if (el.classList.contains('visually-hidden')) return false;
  const style = win.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (Number.parseFloat(style.opacity || '1') === 0) return false;
  return true;
}

/**
 * Walk text leaves under `card`, recording each one's computed
 * font-weight + font-size and whether it sits inside the company
 * anchor. Hidden / SR-only spans are skipped so they don't out-vote
 * visible text. De-duplicates on text to avoid double-counting when
 * LinkedIn renders the same string in both an `aria-hidden` span and
 * a sibling text node.
 */
function collectStyledLeaves(card: Element): StyledLeaf[] {
  const win = getDefaultView(card);
  const doc = card.ownerDocument;
  if (!win || !doc) return [];
  const out: StyledLeaf[] = [];
  const seen = new Set<string>();
  const walker = doc.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const parent = node.parentElement;
    const text = (node.textContent ?? '').trim();
    if (
      parent &&
      text.length >= 2 &&
      text.length <= 200 &&
      !seen.has(text) &&
      isElementVisible(parent, win)
    ) {
      const style = win.getComputedStyle(parent);
      out.push({
        text,
        weight: Number.parseInt(style.fontWeight || '400', 10) || 400,
        size: Number.parseFloat(style.fontSize || '0') || 0,
        insideCompanyLink: !!parent.closest('a[href*="/company/"]'),
      });
      seen.add(text);
    }
    node = walker.nextNode();
  }
  return out;
}

function rankByProminence(a: StyledLeaf, b: StyledLeaf): number {
  if (b.weight !== a.weight) return b.weight - a.weight;
  return b.size - a.size;
}

/**
 * Visual-hierarchy extraction for the Experience card's first entry.
 * Used when the class-based selectors miss (the dominant failure mode
 * on modern LinkedIn: rotated class names, collapsed layouts).
 *
 *   1. Company comes from `<a href="/company/...">` when present — the
 *      most stable cross-template signal.
 *   2. Job title = most-prominent (bold + large) leaf that isn't
 *      inside the company anchor and doesn't look like a duration or
 *      location string.
 *   3. Company fallback (no anchor): second-most-prominent leaf,
 *      excluding the job title.
 */
function extractByVisualHierarchy(
  card: Element,
  current: { jobTitle: string; company: string }
): { jobTitle: string; company: string } {
  let { jobTitle, company } = current;
  if (jobTitle && company) return current;

  if (!company) company = extractCompanyFromLink(card);

  const sorted = collectStyledLeaves(card).sort(rankByProminence);

  if (!jobTitle) {
    const titleLeaf = sorted.find(
      (l) =>
        !l.insideCompanyLink &&
        l.text !== company &&
        isPlausibleJobTitle(l.text)
    );
    if (titleLeaf) jobTitle = titleLeaf.text;
  }

  if (!company) {
    const companyLeaf = sorted.find(
      (l) => l.text !== jobTitle && isPlausibleJobTitle(l.text)
    );
    if (companyLeaf) company = companyLeaf.text.split('·')[0]?.trim() ?? '';
  }

  return { jobTitle, company };
}

/**
 * Walk the Experience section's first list item. Handles both
 * single-role and grouped multi-role layouts via the class-based path,
 * then layers a visual-hierarchy fallback when class selectors miss.
 */
export function extractCurrentExperience(): CurrentExperience {
  const empty: CurrentExperience = {
    jobTitle: '',
    company: '',
    companyLogoUrl: '',
  };
  const section = findExperienceSection();
  if (!section) return empty;
  const firstExp = findFirstExperienceCard(section);
  if (!firstExp) return empty;

  const companyLogoUrl = readCompanyLogo(firstExp);
  const texts = readVisibleTexts(firstExp);
  const nestedList = firstExp.querySelector('.pvs-list__paged-list-item');

  const layoutResult =
    nestedList !== null
      ? readGroupedLayout(firstExp, nestedList, texts)
      : readSingleRoleLayout(texts);
  let final = readLegacyFallback(firstExp, layoutResult);

  if (!final.jobTitle || !final.company) {
    final = extractByVisualHierarchy(firstExp, final);
  }

  return { jobTitle: final.jobTitle, company: final.company, companyLogoUrl };
}

/**
 * When the Experience section can't yield title/company but the
 * top-card headline is populated, parse it. Handles career-break /
 * self-employed profiles where there's no `/company/` link AND the
 * Experience card lacks the canonical structural shape.
 */
export function mergeExperienceWithHeadline(
  experience: CurrentExperience,
  headline: string
): CurrentExperience {
  if (experience.jobTitle && experience.company) return experience;
  const parsed = parseHeadline(headline);
  // Only use the parsed headline as a fallback when BOTH parts of a
  // "Title at Company" pattern were detected. `parseHeadline`'s
  // no-match fallback returns the *whole* headline as `jobTitle` with
  // an empty `company` — without this guard a free-form headline
  // ("Turning AI into products | 20yrs SaaS | …") would leak its
  // entire text into the contact's job_title field. We only synthesize
  // when the headline really looks like a structured `X at Y` (so
  // `parsed.company` is non-empty).
  const parseLooksStructured =
    parsed.jobTitle.length > 0 && parsed.company.length > 0;
  return {
    jobTitle:
      experience.jobTitle || (parseLooksStructured ? parsed.jobTitle : ''),
    company: experience.company || (parseLooksStructured ? parsed.company : ''),
    companyLogoUrl: experience.companyLogoUrl,
  };
}
