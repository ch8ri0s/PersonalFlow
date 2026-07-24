// extensions/linkedin/content/extractor.js
/**
 * LinkedIn Profile Data Extractor
 * Extracts visible contact data from LinkedIn profile pages via DOM parsing.
 * Uses multiple fallback selectors for resilience against LinkedIn DOM changes.
 *
 * Story 44.4 — shared extractor module:
 * The canonical selector list + parsing helpers now live in
 * `src/shared/linkedin/profileExtractor.ts`, bundled to
 * `content/_shared-extractor.bundle.js` (see
 * `scripts/build-extension-bundle.mjs`). The service worker injects
 * that bundle BEFORE this file (MAIN world, devtools-observable) so
 * `globalThis.__pf_extract_profile_fields` is available for the AC2
 * behavior-parity smoke against a real LinkedIn profile.
 *
 * The full swap-over of `extractProfileData()` to the shared module
 * (Story 44.4 Task 3.1) is DEFERRED until that manual parity smoke
 * passes — the extension is the contact-import flow's only path and
 * no behavioral regression is allowed. Until then, selector fixes
 * MUST land in `profileExtractor.ts` first, then be mirrored here.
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

/**
 * Extract name, headline, and location from the LinkedIn profile top card.
 *
 * LinkedIn now uses fully obfuscated, deploy-time-generated class names.
 * We use structural heuristics instead:
 *  - The top card is the first <section> inside .scaffold-layout__main
 *  - Within it, leaf text nodes appear in a consistent order:
 *    [0] name (H2 or first meaningful text, ~5-40 chars, no digits)
 *    [1] headline (longest text near top, typically 20-120 chars)
 *    [2] company/location (short, follows headline)
 *  - Location is identified by geo keywords or being preceded by company
 */
function extractTopCardData() {
  const result = { name: '', headline: '', location: '' };

  const main = document.querySelector('.scaffold-layout__main') || document.querySelector('main');
  if (!main) return result;

  // The top card is the first section
  const topSection = main.querySelector('section');
  if (!topSection) return result;

  // Collect all leaf text elements (no children, visible text)
  const leaves = Array.from(topSection.querySelectorAll('h1, h2, h3, p, span'))
    .filter(el => {
      if (el.children.length > 0) return false;
      const text = el.textContent.trim();
      return text.length > 2 && text.length < 200;
    });

  // Name: first H2, or fall back to page title parse
  const nameEl = topSection.querySelector('h1') || topSection.querySelector('h2');
  if (nameEl) {
    result.name = nameEl.textContent.trim();
  }

  // Headline: the first P/SPAN after the name that is longer than 20 chars
  // and doesn't look like a follower count or location
  const locationPatterns = /\b(United States|Canada|UK|Australia|France|Germany|India|Remote|Area)\b/i;
  const followerPattern = /\d[\d,]+ (followers|connections)/i;
  const shortLinkPattern = /^https?:\/\//;

  let headlineFound = false;
  for (const el of leaves) {
    const text = el.textContent.trim();
    if (!headlineFound && text.length >= 20 && !followerPattern.test(text) && !shortLinkPattern.test(text) && el !== nameEl) {
      result.headline = text;
      headlineFound = true;
      continue;
    }
    // Location: short text with geo keywords, or 3rd/4th text block
    if (headlineFound && !result.location && text.length < 80 && (locationPatterns.test(text) || text.includes(','))) {
      result.location = text;
      break;
    }
  }

  return result;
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
 * DOM fallback branch — LinkedIn uses fully obfuscated class names that
 * change with every deploy, so find the top-card container and extract by
 * position and content heuristics.
 */
function applyDomFallbackFields(data) {
  const topCard = extractTopCardData();
  if (topCard.name) {
    const parts = splitName(topCard.name);
    data.first_name = parts.first;
    data.last_name = parts.last;
  }
  if (topCard.headline) data.headline = topCard.headline;
  if (topCard.location) data.location = topCard.location;

  // Experience section — primary source for job_title, company, and company logo
  const experienceData = extractCurrentExperience();
  if (experienceData.jobTitle) data.job_title = experienceData.jobTitle;
  if (experienceData.company) data.company = experienceData.company;
  if (experienceData.companyLogoUrl) data.company_logo_url = experienceData.companyLogoUrl;

  // Fallback: parse headline only if experience section didn't yield results
  if (!data.job_title && !data.company && data.headline) {
    const parsed = parseHeadline(data.headline);
    data.job_title = parsed.jobTitle;
    data.company = parsed.company;
  }
}

/**
 * Story 57.1 — a DOM capture that failed to resolve core identity/role
 * fields counts as a selector failure (LinkedIn DOM may have drifted).
 */
function hasSelectorFailure(data) {
  return (!data.first_name && !data.last_name) || !data.job_title || !data.company;
}

/**
 * Location — only extract from DOM if not already set (the DOM branch and
 * a Voyager payload can both leave it empty).
 */
function applyLocationFallback(data) {
  if (data.location) return;
  const topCard = extractTopCardData();
  if (topCard.location) data.location = topCard.location;
}

/** First non-ghost profile-sized image in the top section, or null. */
function findFallbackPhotoEl() {
  const topSection = (document.querySelector('.scaffold-layout__main') || document.querySelector('main'))?.querySelector('section');
  if (!topSection) return null;
  return Array.from(topSection.querySelectorAll('img')).find(img =>
    img.src && !img.src.includes('ghost') && (img.width >= 48 || img.height >= 48)
  ) || null;
}

/**
 * Profile photo — try known selectors then fall back to the first profile
 * image in the top section.
 */
function applyProfilePhoto(data) {
  const photoEl =
    document.querySelector('.pv-top-card-profile-picture__image--show') ||
    document.querySelector('.pv-top-card__photo') ||
    document.querySelector('img.profile-photo-edit__preview') ||
    document.querySelector('img[data-anonymize="headshot-photo"]') ||
    findFallbackPhotoEl();

  if (photoEl && photoEl.src && !photoEl.src.includes('ghost')) {
    data.profile_photo_url = photoEl.src;
  }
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
 * Extract contact data from an individual LinkedIn profile page.
 * Returns { data, meta } — `meta` records which branch produced the core
 * fields (Story 57.1 extraction-source telemetry) without touching the
 * validated `data` field set.
 */
function extractProfileData() {
  const data = emptyProfileData();

  // LinkedIn URL (always available)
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
  } else {
    // --- DOM fallback (Voyager call was not observed, or its data is stale) ---
    console.log('[PersonalFLOW] Voyager data absent — using DOM');
    extractionSource = 'dom';
    applyDomFallbackFields(data);
    selectorFailure = hasSelectorFailure(data);
  }

  // --- Always from DOM regardless of Voyager ---
  applyLocationFallback(data);
  applyProfilePhoto(data);

  // Contact info (if the section is open/visible)
  const contactInfo = extractContactInfo();
  data.email = contactInfo.email || '';
  data.phone = contactInfo.phone || '';

  return {
    data,
    meta: { extraction_source: extractionSource, selectorFailure },
  };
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
 * Parse headline to extract job title and company
 * Common patterns: "Software Engineer at Acme Corp", "CEO | Acme Corp"
 */
function parseHeadline(headline) {
  // Pattern: "Title at Company" or "Title @ Company"
  const atMatch = headline.match(/^(.+?)\s+(?:at|@)\s+(.+?)$/i);
  if (atMatch) {
    return { jobTitle: atMatch[1].trim(), company: atMatch[2].trim() };
  }

  // Pattern: "Title | Company" or "Title - Company"
  // Only split if there is exactly one separator — multiple separators (e.g.
  // "Banking Expert | Technical lead | Project manager") means it's a list of
  // roles, not a "title | company" pattern. Treat the whole thing as job title.
  const pipeCount = (headline.match(/[|–—]/g) || []).length;
  if (pipeCount === 1) {
    const sepMatch = headline.match(/^(.+?)\s*[|–—]\s*(.+?)$/);
    if (sepMatch) {
      return { jobTitle: sepMatch[1].trim(), company: sepMatch[2].trim() };
    }
  }

  // Pattern: "Title - Company" (dash only, single occurrence)
  const dashCount = (headline.match(/ - /g) || []).length;
  if (dashCount === 1) {
    const dashMatch = headline.match(/^(.+?)\s*-\s*(.+?)$/);
    if (dashMatch) {
      return { jobTitle: dashMatch[1].trim(), company: dashMatch[2].trim() };
    }
  }

  // Pattern: "Title, Company"
  const commaMatch = headline.match(/^(.+?),\s+(.+?)$/);
  if (commaMatch) {
    return { jobTitle: commaMatch[1].trim(), company: commaMatch[2].trim() };
  }

  // No pattern match — treat entire headline as job title
  return { jobTitle: headline, company: '' };
}

/**
 * Extract current job from Experience section.
 *
 * LinkedIn uses two layouts for experience entries:
 *  1. Single-role: company name + job title directly in the entry
 *  2. Multi-role (grouped): company name in a parent group, roles listed below
 *
 * We handle both by first finding the experience section, then inspecting
 * the first list item for grouped vs single layout.
 */
function extractCurrentExperience() {
  const empty = { jobTitle: '', company: '', companyLogoUrl: '' };

  // Find the experience section.
  // LinkedIn renders a hidden <div id="experience"> anchor inside the section,
  // but its position in the DOM varies. Walk all sections and find the one whose
  // heading text contains "Experience".
  let section = null;
  const expAnchor =
    document.querySelector('#experience') ||
    document.querySelector('section.experience-section');
  if (expAnchor) {
    section = expAnchor.closest('section') || expAnchor.parentElement;
  }
  if (!section) {
    // Fallback: find section whose accessible heading says "Experience"
    const allSections = document.querySelectorAll('section');
    for (const s of allSections) {
      const heading = s.querySelector('h2, h3');
      if (heading && /^experience$/i.test(heading.textContent.trim())) {
        section = s;
        break;
      }
    }
  }
  if (!section) return empty;

  // Get the first experience list item
  const firstExp = section.querySelector(
    '.pvs-list__paged-list-item, li.pv-entity__position-group-role-item'
  );
  if (!firstExp) return empty;

  let jobTitle = '';
  let company = '';
  let companyLogoUrl = '';

  // Company logo — try multiple selectors
  const logoEl = firstExp.querySelector(
    'img.ivm-view-attr__img--centered, ' +
      'img.EntityPhoto-square-3, ' +
      'img.pv-entity__logo-img'
  );
  if (logoEl && logoEl.src && !logoEl.src.includes('ghost')) {
    companyLogoUrl = logoEl.src;
  }

  // Collect all visible text spans (aria-hidden="true" holds the visible text)
  const visibleSpans = firstExp.querySelectorAll('span[aria-hidden="true"]');
  const texts = Array.from(visibleSpans)
    .map((s) => s.textContent.trim())
    .filter(Boolean);

  // Check for grouped layout: the entry contains a nested list of roles
  const nestedList = firstExp.querySelector('.pvs-list__paged-list-item');
  const isGrouped = nestedList !== null;

  if (isGrouped) {
    // Grouped layout: first text is company, nested role's first text is job title
    // Pattern: [Company Name, Duration, Role Title, Role Subtitle, Role Duration, ...]
    // The company is at the top-level, roles are nested
    const topSpans = [];
    const topContainer =
      firstExp.querySelector('.pvs-entity--with-path') ||
      firstExp.querySelector('.pvs-entity');
    if (topContainer) {
      topContainer.querySelectorAll(':scope > div span[aria-hidden="true"]')
        .forEach((s) => {
          const t = s.textContent.trim();
          if (t) topSpans.push(t);
        });
    }
    company = topSpans[0] || (texts.length > 0 ? texts[0] : '');

    // First nested role's title
    const nestedSpans = nestedList.querySelectorAll('span[aria-hidden="true"]');
    if (nestedSpans.length > 0) {
      jobTitle = nestedSpans[0].textContent.trim();
    }
  } else {
    // Single-role layout: texts are typically [Title, "Company · Type", Duration, ...]
    if (texts.length >= 1) jobTitle = texts[0];
    if (texts.length >= 2) {
      // Company text often includes " · Full-time" or similar suffix
      company = texts[1].split('·')[0].trim();
    }
  }

  // Legacy fallback selectors
  if (!jobTitle) {
    const titleEl = firstExp.querySelector(
      '.t-bold span[aria-hidden="true"], .pv-entity__summary-info h3'
    );
    if (titleEl) jobTitle = titleEl.textContent.trim();
  }
  if (!company) {
    const companyEl = firstExp.querySelector(
      '.t-14.t-normal span[aria-hidden="true"], .pv-entity__secondary-title'
    );
    if (companyEl) company = companyEl.textContent.trim().replace(/^·\s*/, '');
  }

  return { jobTitle, company, companyLogoUrl };
}

/**
 * Extract contact info from the contact info overlay (if visible)
 */
function extractContactInfo() {
  const info = { email: '', phone: '' };

  // Contact info section
  const contactSection =
    document.querySelector('.pv-contact-info') ||
    document.querySelector('[data-view-name="profile-card-contact-info"]');

  if (!contactSection) return info;

  // Email
  const emailLink = contactSection.querySelector('a[href^="mailto:"]');
  if (emailLink) {
    info.email = emailLink.href.replace('mailto:', '').trim();
  }

  // Phone
  const phoneEl = contactSection.querySelector(
    '.ci-phone .t-14, .pv-contact-info__ci-container .t-14'
  );
  if (phoneEl) {
    info.phone = phoneEl.textContent.trim();
  }

  return info;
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

      const { data, meta } = extractProfileData();

      // Last-resort name fallback: parse from page title ("Name | LinkedIn")
      if (!data.first_name && !data.last_name) {
        const titleMatch = document.title.match(/^(.+?)\s*[\|–]\s*LinkedIn/);
        if (titleMatch) {
          const parts = splitName(titleMatch[1].trim());
          data.first_name = parts.first;
          data.last_name = parts.last;
          console.log('[PersonalFLOW] Name from page title:', data.first_name, data.last_name);
          // Story 57.1 — names were recovered here, so re-evaluate the
          // selector-failure signal for the DOM branch (keep job_title/company
          // terms as-is) rather than reporting a miss the fallback repaired.
          if (meta.extraction_source === 'dom') {
            meta.selectorFailure =
              (!data.first_name && !data.last_name) ||
              !data.job_title ||
              !data.company;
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
