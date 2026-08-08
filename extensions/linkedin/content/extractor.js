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
 *  - the Voyager-vs-DOM branch decision and Story 57.1 `meta`
 *    (`extraction_source` / `selectorFailure`) — these OBSERVE the
 *    shared extractor's output; the parsing itself is shared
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
 * Fields Voyager never carries — the only DOM read the primary (Voyager)
 * path needs. Requesting just these keeps `computeNeeds`→experience:false
 * in the shared extractor, so the costly Experience TreeWalker +
 * getComputedStyle walk does NOT run when fresh Voyager data is present
 * (parity with the old code, which ran zero experience parsing on the
 * Voyager path).
 */
const VOYAGER_SUPPLEMENT_FIELDS = [
  'location',
  'profile_photo_url',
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
 * `fields` lets callers request only what they need: the DOM-fallback
 * branch asks for all 10; the Voyager branch asks only for the fields
 * Voyager doesn't carry (location/photo/email/phone) so the expensive
 * Experience-section walk never runs on the primary path.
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
 * Voyager branch — clean, structured fields, no DOM parsing needed.
 */
function applyVoyagerFields(data, voyager) {
  data.first_name = voyager.firstName || '';
  data.last_name = voyager.lastName || '';
  data.headline = voyager.headline || '';
  data.job_title = voyager.jobTitle || '';
  data.company = voyager.company || '';
  data.company_logo_url = voyager.companyLogoUrl || '';
}

/**
 * Story 57.1 — a DOM capture that failed to resolve core identity/role
 * fields counts as a selector failure (LinkedIn DOM may have drifted).
 */
function hasSelectorFailure(data) {
  return (!data.first_name && !data.last_name) || !data.job_title || !data.company;
}

/**
 * Read the Voyager payload the MAIN-world interceptor left behind, if it
 * belongs to the page currently open. Always clears the global (stale data
 * must never leak into the next capture) and returns the fresh payload or
 * null.
 */
function takeFreshVoyagerData() {
  const voyager = window.__pf_voyager_data;
  if (!voyager) return null;
  delete window.__pf_voyager_data;
  const fresh =
    !voyager.profileUrl ||
    voyager.profileUrl.includes(window.location.pathname);
  return fresh ? voyager : null;
}

/**
 * Copy the shared-extractor DOM fields Voyager doesn't carry onto `data`
 * (location / photo / email / phone). Requested for BOTH branches so
 * these always come from the DOM, matching the old always-from-DOM reads.
 */
function applyVoyagerSupplementFields(data, shared) {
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
 * (`__pf_extract_profile_fields`). The Voyager (primary) branch reads
 * ONLY the fields Voyager doesn't carry (no Experience-section walk); the
 * DOM-fallback branch reads all 10.
 */
async function extractProfileData() {
  const data = emptyProfileData();

  // LinkedIn URL (always available; read from location, not a DOM selector)
  data.linkedin_url = cleanLinkedInUrl(window.location.href);

  // --- Voyager API data (primary source) ---
  // voyager-interceptor.js (MAIN world) writes this when it captures a
  // /voyager/api/identity/dash/profiles response. Provides clean, structured
  // firstName/lastName/headline/jobTitle/company — no DOM parsing needed.
  const voyager = takeFreshVoyagerData();

  // Story 57.1 — record which branch produced the core fields.
  let extractionSource = 'voyager';
  let selectorFailure = false;

  if (voyager) {
    console.log('[PersonalFLOW] Using Voyager data');
    applyVoyagerFields(data, voyager);
    // Only the DOM fields Voyager lacks — keeps the Experience walk off
    // the primary path (P3).
    const shared = await extractSharedProfileFields(VOYAGER_SUPPLEMENT_FIELDS);
    applyVoyagerSupplementFields(data, shared);
  } else {
    // --- DOM fallback (Voyager call was not observed, or its data is stale) ---
    console.log('[PersonalFLOW] Voyager data absent — using DOM');
    extractionSource = 'dom';
    const shared = await extractSharedProfileFields(PROFILE_DOM_FIELDS);
    data.first_name = coerceField(shared.first_name);
    data.last_name = coerceField(shared.last_name);
    data.headline = coerceField(shared.headline);
    data.job_title = coerceField(shared.job_title);
    data.company = coerceField(shared.company);
    data.company_logo_url = coerceField(shared.company_logo_url);
    applyVoyagerSupplementFields(data, shared);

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
    selectorFailure = hasSelectorFailure(data);
  }

  return {
    data,
    meta: { extraction_source: extractionSource, selectorFailure },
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
