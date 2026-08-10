// extensions/linkedin/content/extractor.js
/**
 * LinkedIn Profile Data Extractor
 * Extracts visible contact data from LinkedIn profile pages.
 *
 * Story 44.4 / 57.3 — single live-DOM selector surface:
 * The canonical selector list + DOM parsing helpers live in
 * `src/shared/linkedin/profileExtractor.ts`, bundled to
 * `content/_shared-extractor.bundle.js` (see
 * `scripts/build-extension-bundle.mjs`). The service worker injects
 * that bundle BEFORE this file INTO THE SAME ISOLATED world
 * (service-worker.js `handleExtraction`), so
 * `globalThis.__pf_extract_profile_fields` is callable directly here.
 * This file no longer hand-rolls LinkedIn DOM selectors — the 10 DOM
 * fields come entirely from the shared module.
 *
 * What stays in this file (by design):
 *  - page-type detection (`isProfilePage`/`isNetworkPage`)
 *  - the SPA settle wait (`waitForProfileContent`)
 *  - Story 57.1 `meta` (`extraction_source` / `selectorFailure`) — these
 *    OBSERVE the shared extractor's output; the parsing itself is shared.
 *    The Voyager-vs-DOM branch this used to choose between is gone (the
 *    MAIN-world interceptor was unreachable from this ISOLATED-world
 *    file), so `extraction_source` is now always 'dom'.
 *  - `linkedin_url` from `location.href` (NOT a DOM selector)
 *  - the page-title name fallback and `extractNetworkContacts`
 *  - `splitName` — a pure string helper (not a live-DOM selector),
 *    reused by the page-title fallback and `extractNetworkContacts`
 */

/** The 10 DOM fields the shared extractor resolves (NO `linkedin_url`). */
const PROFILE_DOM_FIELDS = [
  'first_name',
  'last_name',
  'headline',
  'job_title',
  'company',
  'location',
  'profile_photo_url',
  'company_logo_url',
  'email',
  'phone',
];

/**
 * Detect if current page is a LinkedIn profile
 */
function isProfilePage() {
  return /linkedin\.com\/in\/[^/]+/.test(window.location.href);
}

/**
 * Detect if current page is My Network
 */
function isNetworkPage() {
  return /linkedin\.com\/mynetwork/.test(window.location.href);
}

/**
 * Wait until the LinkedIn SPA has rendered profile content.
 * LinkedIn injects content into #profile-content or .scaffold-layout__main.
 * We poll document.title and a few container selectors until something appears,
 * then add a short settle delay for React to finish rendering child nodes.
 */
function waitForProfileContent(timeoutMs = 6000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const SETTLE_MS = 800; // extra wait after container appears

    function check() {
      const elapsed = Date.now() - start;
      const container =
        document.querySelector('.scaffold-layout__main') ||
        document.querySelector('#profile-content') ||
        document.querySelector('main') ||
        document.querySelector('[data-view-name="profile-top-card"]');

      if (container) {
        // Container found — wait for React to finish rendering children
        setTimeout(resolve, SETTLE_MS);
      } else if (elapsed >= timeoutMs) {
        resolve(); // give up, try anyway
      } else {
        setTimeout(check, 300);
      }
    }
    check();
  });
}

/**
 * Empty profile record — every extraction starts from this exact field set
 * (empty-string defaults are part of the validated contract).
 */
function emptyProfileData() {
  return {
    first_name: '',
    last_name: '',
    headline: '',
    job_title: '',
    company: '',
    location: '',
    linkedin_url: '',
    profile_photo_url: '',
    company_logo_url: '',
    email: '',
    phone: '',
  };
}

/**
 * Read the requested DOM fields from the shared extractor bundle.
 *
 * The bundle assigns `globalThis.__pf_extract_profile_fields` (injected
 * ahead of this file, same ISOLATED world). Defensive: if the bundle
 * did not load, return an empty object so every field coerces to '' and
 * the Story 57.1 `selectorFailure` signal flags the miss — NEVER throws
 * (a non-Error throw is stringified rather than dereferenced, so the
 * catch itself can't blow up and lose the whole capture).
 *
 * `fields` lets callers request only what they need. The profile capture
 * asks for all 10; the narrower `computeNeeds` path still exists so a
 * caller wanting only contact/location/photo fields can skip the expensive
 * Experience TreeWalker + getComputedStyle walk.
 *
 * Returns a `Partial<Record<field, string|null>>`; each missing value is
 * `null`, which callers coerce to '' to preserve the empty-string contract.
 */
async function extractSharedProfileFields(fields) {
  const extract = globalThis.__pf_extract_profile_fields;
  if (typeof extract !== 'function') {
    console.warn(
      '[PersonalFLOW] Shared extractor bundle not loaded — DOM fields unavailable'
    );
    return {};
  }
  try {
    return (await extract(fields)) || {};
  } catch (err) {
    console.warn(
      '[PersonalFLOW] Shared extractor failed:',
      err?.message ?? String(err)
    );
    return {};
  }
}

/** Coerce a shared-extractor value (string | null | undefined) to ''. */
function coerceField(value) {
  return value == null ? '' : value;
}

/**
 * Story 57.1 — a DOM capture that failed to resolve core identity/role
 * fields counts as a selector failure (LinkedIn DOM may have drifted).
 */
function hasSelectorFailure(data) {
  return (!data.first_name && !data.last_name) || !data.job_title || !data.company;
}

/**
 * Copy the contact/location/photo DOM fields onto `data`. Kept as its own
 * helper (rather than inlined) because these four were historically read
 * from the DOM on every branch, and isolating them keeps that intent legible.
 */
function applyDomSupplementFields(data, shared) {
  data.location = coerceField(shared.location);
  data.profile_photo_url = coerceField(shared.profile_photo_url);
  data.email = coerceField(shared.email);
  data.phone = coerceField(shared.phone);
}

/**
 * Extract contact data from an individual LinkedIn profile page.
 * Returns { data, meta } — `meta` records which branch produced the core
 * fields (Story 57.1 extraction-source telemetry) without touching the
 * validated `data` field set.
 *
 * DOM field values come from the shared extractor
 * (`__pf_extract_profile_fields`), the single live-DOM selector surface
 * (Story 57.3).
 *
 * `extraction_source` is RETAINED as a wire field — the server schema and
 * the Story 57.2 capture-health panel consume it — but it is now always
 * 'dom'. The Voyager branch it used to distinguish has been removed: the
 * interceptor was a MAIN-world content script writing
 * `window.__pf_voyager_data`, while this file runs in the ISOLATED world
 * (separate JS globals, and no bridge existed), so that branch was never
 * reachable and every capture already took the DOM path. The 57.1 telemetry
 * was therefore always going to report 'dom' in the field; this makes the
 * code honest about it instead of implying a choice that never happened.
 */
async function extractProfileData() {
  const data = emptyProfileData();

  // LinkedIn URL (always available; read from location, not a DOM selector)
  data.linkedin_url = cleanLinkedInUrl(window.location.href);

  const shared = await extractSharedProfileFields(PROFILE_DOM_FIELDS);
  data.first_name = coerceField(shared.first_name);
  data.last_name = coerceField(shared.last_name);
  data.headline = coerceField(shared.headline);
  data.job_title = coerceField(shared.job_title);
  data.company = coerceField(shared.company);
  data.company_logo_url = coerceField(shared.company_logo_url);
  applyDomSupplementFields(data, shared);

  // Parity fallback (P1): the OLD extractor's `parseHeadline` no-match
  // branch imported the WHOLE headline as job_title when neither
  // job_title nor company resolved. The shared `mergeExperienceWithHeadline`
  // only fills from a structured "X at Y" headline, so free-form /
  // career-break / self-employed headlines would otherwise lose the
  // job_title they used to populate. Recompute selectorFailure AFTER,
  // so 57.1 telemetry doesn't flag a now-populated capture.
  if (!data.job_title && !data.company && data.headline) {
    data.job_title = data.headline;
  }

  return {
    data,
    meta: {
      extraction_source: 'dom',
      selectorFailure: hasSelectorFailure(data),
    },
  };
}

// ─── BEGIN out-of-scope live-DOM surface: My-Network multi-contact parsing ───
// Story 57.3 deliberately EXCLUDES the My-Network list parser from the
// single-profile-selector-surface consolidation: it reads a different page
// (a card grid, not a profile) with its own selector set, and the story
// scopes to the profile capture path only. The architecture guard
// (`single-linkedin-dom-extractor.test.ts`) excludes everything between
// these BEGIN/END sentinels from its "no profile selectors in extractor.js"
// assertion. Do NOT route single-profile capture through here.
/**
 * Extract contacts from My Network page
 */
function extractNetworkContacts() {
  const contacts = [];
  const cards = document.querySelectorAll(
    '.mn-connection-card, ' +
      '.discover-entity-type-card, ' +
      '[data-view-name="profile-card"], ' +
      '.scaffold-finite-scroll__content li'
  );

  cards.forEach((card) => {
    const nameEl = card.querySelector(
      '.mn-connection-card__name, ' +
        '.discover-person-card__name, ' +
        '.entity-result__title-text a span[aria-hidden="true"]'
    );
    const headlineEl = card.querySelector(
      '.mn-connection-card__occupation, ' +
        '.discover-person-card__occupation, ' +
        '.entity-result__primary-subtitle'
    );
    const linkEl = card.querySelector('a[href*="/in/"]');
    const imgEl = card.querySelector(
      'img.presence-entity__image, img.EntityPhoto-circle-4'
    );

    if (nameEl) {
      const fullName = nameEl.textContent.trim();
      const parts = splitName(fullName);

      contacts.push({
        first_name: parts.first,
        last_name: parts.last,
        headline: headlineEl ? headlineEl.textContent.trim() : '',
        linkedin_url: linkEl ? cleanLinkedInUrl(linkEl.href) : '',
        profile_photo_url: imgEl ? imgEl.src : '',
      });
    }
  });

  return contacts;
}
// ─── END out-of-scope live-DOM surface: My-Network multi-contact parsing ───

// --- Helper functions ---

/**
 * Split full name into first and last.
 *
 * Pure string helper (NOT a live-DOM selector) — kept here because the
 * page-title name fallback and `extractNetworkContacts` need it and the
 * shared bundle does not expose `splitName` as a global.
 */
function splitName(fullName) {
  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: '' };
  return {
    first: parts[0],
    last: parts.slice(1).join(' '),
  };
}

/**
 * Clean LinkedIn URL (remove query params, trailing slash)
 */
function cleanLinkedInUrl(url) {
  try {
    const parsed = new URL(url);
    return `https://www.linkedin.com${parsed.pathname.replace(/\/$/, '')}`;
  } catch {
    return url;
  }
}

// --- Self-executing extraction ---
// Store result on window so the service worker can read it
// via a follow-up executeScript({ func }) in the same ISOLATED world.
// Uses an async IIFE so we can await DOM readiness before extracting.
(async () => {
  try {
    const url = window.location.href;
    console.log('[PersonalFLOW] Extractor running on:', url);

    if (isProfilePage()) {
      // Wait for LinkedIn's SPA to render the profile container, then settle.
      await waitForProfileContent(6000);

      const { data, meta } = await extractProfileData();

      // Last-resort name fallback: parse from page title ("Name | LinkedIn")
      if (!data.first_name && !data.last_name) {
        const titleMatch = document.title.match(/^(.+?)\s*[\|–]\s*LinkedIn/);
        if (titleMatch) {
          const parts = splitName(titleMatch[1].trim());
          data.first_name = parts.first;
          data.last_name = parts.last;
          console.log('[PersonalFLOW] Name from page title:', data.first_name, data.last_name);
          // Story 57.1 — names were recovered here, so re-evaluate the
          // selector-failure signal for the DOM branch rather than reporting
          // a miss the fallback repaired. Reuse `hasSelectorFailure` so the
          // predicate can't drift from its definition (P6).
          if (meta.extraction_source === 'dom') {
            meta.selectorFailure = hasSelectorFailure(data);
          }
        }
      }

      console.log('[PersonalFLOW] Extracted profile:', data.first_name, data.last_name, '| headline:', !!data.headline, '| job_title:', !!data.job_title, '| source:', meta.extraction_source);
      window.__personalflow_extraction_result = { type: 'profile', data, meta };

    } else if (isNetworkPage()) {
      const data = extractNetworkContacts();
      console.log('[PersonalFLOW] Extracted network contacts:', data.length);
      window.__personalflow_extraction_result = { type: 'network', data };

    } else {
      console.log('[PersonalFLOW] Page not a profile or network page');
      window.__personalflow_extraction_result = { type: 'unsupported', data: null };
    }
  } catch (err) {
    console.error('[PersonalFLOW] Extractor error:', err.message);
    window.__personalflow_extraction_result = { type: 'error', data: null, error: err.message };
  }
})();
