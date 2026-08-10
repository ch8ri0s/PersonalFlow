// extensions/linkedin/content/extractor.js
/**
 * LinkedIn Profile Data Extractor
 * Extracts visible contact data from LinkedIn profile pages.
 *
 * Story 44.4 Task 3.1 — SWAP COMPLETE. There is now exactly ONE
 * implementation of the LinkedIn profile selectors + parsing helpers:
 * `src/shared/linkedin/profileExtractor.ts`, bundled to
 * `content/_shared-extractor.bundle.js` by
 * `scripts/build-extension-bundle.mjs`. This file no longer carries a
 * mirrored copy of that logic — it is a thin wrapper that adds the
 * two things the shared module deliberately does not do:
 *
 *   1. the My Network page card walk (the shared module is
 *      profile-page only),
 *   2. SPA readiness waiting + the page-title name fallback.
 *
 * The Voyager API interceptor that used to overlay this data was
 * REMOVED. It was a MAIN-world content script writing
 * `window.__pf_voyager_data`, but this file runs in the ISOLATED world,
 * which has a separate JS global — so the overlay could never actually
 * be read here and every capture had always fallen through to the DOM
 * path below. Rather than bridge the two worlds (which would have meant
 * genuinely harvesting LinkedIn's private internal API), the patch of
 * LinkedIn's `fetch`/`XMLHttpRequest` was deleted outright: it carried
 * real page-breaking and terms-of-service risk while delivering nothing.
 *
 * The service worker injects the bundle BEFORE this file into the SAME
 * (default, ISOLATED) world, so `globalThis.__pf_extract_profile_fields`
 * is callable here. It is NOT injected into the page's MAIN world: the
 * extension has no reason to place its code alongside LinkedIn's own
 * page JS.
 *
 * The AC2 manual parity smoke that blocked this swap is now automated:
 * `tests/unit/shared/linkedin/profileExtractorParity.test.ts` runs both
 * implementations against the committed LinkedIn fixtures and asserts
 * field-by-field equality, plus pins the handful of deliberate
 * divergences. Selector fixes now land in `profileExtractor.ts` ONLY —
 * there is nothing left to mirror here.
 */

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

// Every field the shared module reads for a profile capture. One list:
// the DOM is the only source since the Voyager interceptor was removed.
const PROFILE_FIELDS = [
  'first_name',
  'last_name',
  'headline',
  'job_title',
  'company',
  'company_logo_url',
  'location',
  'profile_photo_url',
  'email',
  'phone',
];

/**
 * Resolve the shared extractor the service worker injected ahead of this
 * file (`content/_shared-extractor.bundle.js`, same ISOLATED world).
 *
 * Throws rather than degrading: a missing global means the injection
 * order broke, and silently returning an empty contact would let the
 * popup save a blank record over a good one.
 */
function getSharedExtractor() {
  const fn = globalThis.__pf_extract_profile_fields;
  if (typeof fn !== 'function') {
    throw new Error(
      'Shared extractor bundle not injected — expected ' +
        'globalThis.__pf_extract_profile_fields (content/_shared-extractor.bundle.js)'
    );
  }
  return fn;
}

/**
 * Extract contact data from an individual LinkedIn profile page.
 *
 * One DOM traversal: the shared module reads each section (top card,
 * experience, contact, photo) at most once for the whole requested
 * field set.
 */
async function extractProfileData() {
  const extractFields = getSharedExtractor();

  const data = {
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

  // LinkedIn URL (always available)
  data.linkedin_url = cleanLinkedInUrl(window.location.href);

  // --- DOM read via the shared module (the single implementation) ---
  const dom = await extractFields(PROFILE_FIELDS);
  for (const field of PROFILE_FIELDS) {
    // The shared module returns `null` for "requested but unreadable".
    if (dom[field]) data[field] = dom[field];
  }

  // Last-resort job title. The shared module deliberately refuses to
  // synthesize job_title/company from a headline that has no
  // "<title> at <company>" structure, so a free-form headline never
  // leaks into BOTH fields. The extension has always kept the
  // headline as a job-title-of-last-resort when nothing else was
  // found, and dropping that silently would empty a field users
  // currently see pre-filled in the popup. Pinned as divergence D1 in
  // `tests/unit/shared/linkedin/profileExtractorParity.test.ts`.
  if (!data.job_title && !data.company && data.headline) {
    data.job_title = data.headline;
  }

  return data;
}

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

// --- Helper functions ---
//
// Only the two pure string helpers the My Network card walk needs live
// here. They mirror `splitName` / `cleanLinkedInUrl` from
// `src/shared/linkedin/profileExtractor` byte-for-byte in behaviour; the
// parity test asserts that equivalence over a shared input table so the
// copies cannot drift. They are NOT re-implemented selector logic — the
// bundle exposes only `__pf_extract_profile_fields`, and the network
// page is outside the shared (profile-only) module's scope.

/**
 * Split full name into first and last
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

      const data = await extractProfileData();

      // Last-resort name fallback: parse from page title ("Name | LinkedIn")
      if (!data.first_name && !data.last_name) {
        const titleMatch = document.title.match(/^(.+?)\s*[\|–]\s*LinkedIn/);
        if (titleMatch) {
          const parts = splitName(titleMatch[1].trim());
          data.first_name = parts.first;
          data.last_name = parts.last;
          console.log('[PersonalFLOW] Name from page title:', data.first_name, data.last_name);
        }
      }

      console.log('[PersonalFLOW] Extracted profile:', data.first_name, data.last_name, '| headline:', !!data.headline, '| job_title:', !!data.job_title);
      window.__personalflow_extraction_result = { type: 'profile', data };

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
