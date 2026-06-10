// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines -- This module is the documented single source of
 * truth for LinkedIn DOM extraction (selectors + class-based + visual-hierarchy
 * fallback + headline-parse fallback). Splitting fragments the contract the
 * bundle build (`scripts/build-extension-bundle.mjs`) relies on. Future
 * LinkedIn DOM changes are tracked in one file by design. */
/**
 * Shared LinkedIn Profile Extractor — Story 44.4.
 *
 * Single source of truth for LinkedIn profile DOM selectors and pure
 * parsing helpers, consumed by:
 *
 *   1. The Chrome extension content script
 *      (`extensions/linkedin/content/extractor.js`), which reads all 10
 *      fields and POSTs them to the local API server. Privacy boundary
 *      for the extension: the user explicitly installed it and grants
 *      the host permission via `manifest.json`.
 *
 *   2. The embedded LinkedIn tab `executeJavaScript` payload built by
 *      `src/electron/services/linkedinDomSelectors.ts`. Story 44.3
 *      shipped a narrow two-field read (`company` + `jobTitle`); Story
 *      44.4 extends it to four (`headline`, `location` added). Privacy
 *      boundary for the embedded tab: ISOLATED world, single-shot,
 *      user-gestured (`executeJavaScript(script, true)`), and the
 *      caller statically passes the field subset — NEVER from runtime
 *      input or plugin config.
 *
 * @module shared/linkedin/profileExtractor
 *
 * LinkedIn DOM contract verification date: 2026-05-14. Update this
 * date and append a note when LinkedIn next changes the DOM and we
 * adjust selectors.
 *
 * Why no Voyager interceptor here: that path
 * (`extensions/linkedin/content/voyager-interceptor.js`) runs in the
 * MAIN world to monkeypatch `XMLHttpRequest` / `fetch`. The embedded
 * tab cannot adopt that pattern without breaking 44.3's isolated-world
 * privacy boundary. The extension layers Voyager on top of this
 * module's DOM output in its own wrapper — this module is DOM-only.
 */

// ─────────────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────────────

/**
 * All profile field keys this module knows how to extract. Both
 * surfaces (extension + embedded tab) draw from this set; each caller
 * picks the subset it wants per `extractProfileFields(fields)`.
 */
export type ProfileFieldKey =
  | 'company'
  | 'job_title'
  | 'headline'
  | 'location'
  | 'first_name'
  | 'last_name'
  | 'profile_photo_url'
  | 'company_logo_url'
  | 'email'
  | 'phone';

/**
 * Full profile data shape — every field this module can extract.
 * Consumers receive `Partial<ProfileData>` from `extractProfileFields`
 * because fields the caller didn't request are absent (not null).
 *
 * Snake_case field names match the wire contract the Chrome extension
 * has been using since Story 35.
 */
export interface ProfileData {
  company: string;
  job_title: string;
  headline: string;
  location: string;
  first_name: string;
  last_name: string;
  profile_photo_url: string;
  company_logo_url: string;
  email: string;
  phone: string;
}

/**
 * Ordered candidate selectors per field. Each runtime helper tries
 * candidates in order and stops at the first hit. Prefer
 * `[data-test-id]` attributes when LinkedIn exposes them — they
 * survive class-name churn.
 *
 * The lists target the contact's CURRENT position (the top-card area
 * on a public profile), NOT the experience history. The diff is
 * against `works_at` rows with `is_current = 1`.
 */
export interface LinkedInProfileSelectors {
  readonly company: readonly string[];
  readonly job_title: readonly string[];
  readonly headline: readonly string[];
  readonly location: readonly string[];
  readonly first_name: readonly string[];
  readonly last_name: readonly string[];
  readonly profile_photo_url: readonly string[];
  readonly company_logo_url: readonly string[];
  readonly email: readonly string[];
  readonly phone: readonly string[];
}

/** Shared root selectors used for both first_name and last_name. */
const NAME_SELECTORS = [
  'main h1.top-card-layout__title',
  'main section[data-view-name="profile-top-card"] h1',
] as const;

export const LINKEDIN_PROFILE_SELECTORS: LinkedInProfileSelectors = {
  // Top-card current position
  company: [
    '[data-test-id="profile-current-company"]',
    'main h2.top-card__subline-item-text',
    'main [aria-label*="Current position"] h2',
    'main .pv-text-details__right-panel-item-text',
    'main section[data-section="experience"] .experience-item--current h3',
  ],
  job_title: [
    '[data-test-id="profile-current-job-title"]',
    'main h1.top-card-layout__title',
    'main .pv-text-details__left-panel h1',
    // `top-card__headline` deliberately omitted — that's the tagline,
    // not the job title (Story 44.3 P-review patch).
    'main section[data-section="experience"] .experience-item--current h4',
  ],
  headline: [
    'main .top-card__headline',
    'main section[data-view-name="profile-top-card"] .top-card-layout__headline',
  ],
  location: [
    'main .top-card__subline-item-text--location',
    'main section[data-view-name="profile-top-card"] .top-card__subline-item-text',
  ],
  // first_name + last_name share the same root selectors — both
  // extract from the H1; `splitName` splits the resulting string.
  first_name: NAME_SELECTORS,
  last_name: NAME_SELECTORS,
  profile_photo_url: [
    '.pv-top-card-profile-picture__image--show',
    '.pv-top-card__photo',
    'img.profile-photo-edit__preview',
    'img[data-anonymize="headshot-photo"]',
  ],
  company_logo_url: [
    'img.ivm-view-attr__img--centered',
    'img.EntityPhoto-square-3',
    'img.pv-entity__logo-img',
  ],
  email: [
    '.pv-contact-info a[href^="mailto:"]',
    '[data-view-name="profile-card-contact-info"] a[href^="mailto:"]',
  ],
  phone: [
    '.pv-contact-info .ci-phone .t-14',
    '[data-view-name="profile-card-contact-info"] .ci-phone .t-14',
    '.pv-contact-info__ci-container .t-14',
  ],
} as const;

// ─────────────────────────────────────────────────────────────────────
// Pure parsing helpers (string-in, string-out — fully unit-testable)
// ─────────────────────────────────────────────────────────────────────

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

interface HeadlineMatch {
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
    (h) => splitOnSeparator(h, [' | ', ' – ', ' — '], { maxCount: 1 }),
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

// ─────────────────────────────────────────────────────────────────────
// DOM extraction helpers (require a `document` in scope)
// ─────────────────────────────────────────────────────────────────────

interface TopCardData {
  name: string;
  headline: string;
  location: string;
}

function findTopSection(): Element | null {
  const main =
    document.querySelector('.scaffold-layout__main') ??
    document.querySelector('main');
  return main?.querySelector('section') ?? null;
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

function hasLocationKeyword(text: string): boolean {
  const lower = text.toLowerCase();
  return LOCATION_KEYWORDS.some((kw) => lower.includes(kw));
}

function looksLikeFollowerCount(text: string): boolean {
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

function looksLikeUrl(text: string): boolean {
  return text.startsWith('http://') || text.startsWith('https://');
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
function extractTopCardData(): TopCardData {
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

interface CurrentExperience {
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
function extractCurrentExperience(): CurrentExperience {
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
function mergeExperienceWithHeadline(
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

function extractContactInfo(): { email: string; phone: string } {
  const info = { email: '', phone: '' };
  const contactSection =
    document.querySelector('.pv-contact-info') ??
    document.querySelector('[data-view-name="profile-card-contact-info"]');
  if (!contactSection) return info;

  const emailLink = contactSection.querySelector('a[href^="mailto:"]');
  if (emailLink instanceof HTMLAnchorElement) {
    info.email = emailLink.href.replace('mailto:', '').trim();
  }

  const phoneEl = contactSection.querySelector(
    '.ci-phone .t-14, .pv-contact-info__ci-container .t-14'
  );
  if (phoneEl?.textContent) info.phone = phoneEl.textContent.trim();

  return info;
}

function findDirectPhotoEl(): HTMLImageElement | null {
  const direct =
    document.querySelector('.pv-top-card-profile-picture__image--show') ??
    document.querySelector('.pv-top-card__photo') ??
    document.querySelector('img.profile-photo-edit__preview') ??
    document.querySelector('img[data-anonymize="headshot-photo"]');
  if (direct instanceof HTMLImageElement && !direct.src.includes('ghost')) {
    return direct;
  }
  return null;
}

function findStructuralPhotoFallback(): string {
  const topSection = (
    document.querySelector('.scaffold-layout__main') ??
    document.querySelector('main')
  )?.querySelector('section');
  if (!topSection) return '';

  for (const img of Array.from(topSection.querySelectorAll('img'))) {
    if (!(img instanceof HTMLImageElement)) continue;
    if (!img.src || img.src.includes('ghost')) continue;
    const w = img.width || img.naturalWidth || 0;
    const h = img.height || img.naturalHeight || 0;
    if (w >= 48 || h >= 48) return img.src;
  }
  return '';
}

function extractProfilePhoto(): string {
  const direct = findDirectPhotoEl();
  if (direct) return direct.src;
  return findStructuralPhotoFallback();
}

// ─────────────────────────────────────────────────────────────────────
// Public entry point
// ─────────────────────────────────────────────────────────────────────

interface FieldNeeds {
  topCard: boolean;
  experience: boolean;
  contact: boolean;
  photo: boolean;
}

function computeNeeds(wanted: Set<ProfileFieldKey>): FieldNeeds {
  const experience =
    wanted.has('company') ||
    wanted.has('job_title') ||
    wanted.has('company_logo_url');
  return {
    // Force top-card read when experience is requested — its headline
    // is the headline-parse fallback when the Experience section can't
    // yield company/job_title (career break, self-employed, modern DOM
    // missing both class anchors AND a /company/ link).
    topCard:
      wanted.has('headline') ||
      wanted.has('location') ||
      wanted.has('first_name') ||
      wanted.has('last_name') ||
      experience,
    experience,
    contact: wanted.has('email') || wanted.has('phone'),
    photo: wanted.has('profile_photo_url'),
  };
}

interface ExtractedSections {
  topCard: TopCardData;
  experience: CurrentExperience;
  contact: { email: string; phone: string };
  photo: string;
}

function readSections(needs: FieldNeeds): ExtractedSections {
  const topCard = needs.topCard
    ? extractTopCardData()
    : { name: '', headline: '', location: '' };
  const experienceRaw = needs.experience
    ? extractCurrentExperience()
    : { jobTitle: '', company: '', companyLogoUrl: '' };
  const experience =
    needs.experience && topCard.headline
      ? mergeExperienceWithHeadline(experienceRaw, topCard.headline)
      : experienceRaw;
  return {
    topCard,
    experience,
    contact: needs.contact ? extractContactInfo() : { email: '', phone: '' },
    photo: needs.photo ? extractProfilePhoto() : '',
  };
}

type FieldReader = (s: ExtractedSections) => string;

/**
 * Map each public field key to a function that pulls its value from
 * the pre-read sections. Centralising the routing here keeps
 * `extractProfileFields` flat — adding a field is one entry, not a
 * new `if` branch. A `Map` (not a plain object) sidesteps the lint
 * rule against dynamic object property access; keys remain
 * TS-checked through the `Map<ProfileFieldKey, …>` signature.
 */
const FIELD_READERS: Map<ProfileFieldKey, FieldReader> = new Map([
  ['first_name', (s: ExtractedSections) => splitName(s.topCard.name).first],
  ['last_name', (s: ExtractedSections) => splitName(s.topCard.name).last],
  ['headline', (s: ExtractedSections) => s.topCard.headline],
  ['location', (s: ExtractedSections) => s.topCard.location],
  ['company', (s: ExtractedSections) => s.experience.company],
  ['job_title', (s: ExtractedSections) => s.experience.jobTitle],
  ['company_logo_url', (s: ExtractedSections) => s.experience.companyLogoUrl],
  ['email', (s: ExtractedSections) => s.contact.email],
  ['phone', (s: ExtractedSections) => s.contact.phone],
  ['profile_photo_url', (s: ExtractedSections) => s.photo],
]);

/**
 * Read the requested fields from the LinkedIn profile DOM.
 *
 * Returns ONLY the requested fields. Fields the caller didn't ask for
 * are absent from the result (not `null`, not the empty string) so
 * consumers can distinguish "not requested" from "requested but
 * unreadable" (the latter is `null`).
 *
 * The function is async to leave room for future evolution; the
 * current implementation is synchronous internally.
 */
export async function extractProfileFields(
  fields: readonly ProfileFieldKey[]
): Promise<Partial<Record<ProfileFieldKey, string | null>>> {
  const wanted = new Set<ProfileFieldKey>(fields);
  const sections = readSections(computeNeeds(wanted));
  const out = new Map<ProfileFieldKey, string | null>();
  for (const field of wanted) {
    const reader = FIELD_READERS.get(field);
    if (!reader) continue;
    const value = reader(sections);
    out.set(field, value === '' ? null : value);
  }
  return Object.fromEntries(out) as Partial<
    Record<ProfileFieldKey, string | null>
  >;
}

/** The main profile container (the same root the field readers scope to). */
function getProfileRoot(): HTMLElement | null {
  return (document.querySelector('.scaffold-layout__main') ??
    document.querySelector('main')) as HTMLElement | null;
}

/**
 * Capture the profile's visible text as a single blob for LLM-assisted
 * extraction (P2). Unlike `extractProfileFields` — which reads brittle
 * per-field selectors and only the current role — this returns the whole
 * main-column text (top card + about + full experience + education + skills)
 * so a model can parse the rich structure that selectors miss, resiliently
 * to LinkedIn's deploy-time class-name churn.
 *
 * Returns visible text only (no network, no Voyager interception here — the
 * caller may attach intercepted Voyager JSON separately). Capped so a huge
 * DOM can't blow the model's context window.
 */
export function extractProfileContentBlob(maxChars = 12_000): {
  visibleText: string;
} {
  const root = getProfileRoot() ?? document.body;
  // innerText (real Chromium) collapses hidden/script text; textContent is the
  // happy-dom / fallback path. Normalise runs of blank lines.
  const raw = (root as HTMLElement)?.innerText || root?.textContent || '';
  const text = raw
    // Strip trailing whitespace per line without a regex (trimEnd is linear and
    // sidesteps the S5852 backtracking heuristic), then collapse blank runs.
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return {
    visibleText: text.length > maxChars ? text.slice(0, maxChars) : text,
  };
}

/**
 * Internal exports for the embedded tab's script builder
 * (`src/electron/services/linkedinDomSelectors.ts`). Consumers other
 * than the script-bundler SHOULD NOT import these — use
 * `extractProfileFields` instead.
 */
export const __internal = {
  extractTopCardData,
  extractCurrentExperience,
  extractContactInfo,
  extractProfilePhoto,
};
