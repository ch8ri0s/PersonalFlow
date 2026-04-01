// extensions/linkedin/content/voyager-interceptor.js
/**
 * LinkedIn Voyager API Interceptor
 * Runs in the MAIN world to intercept LinkedIn's internal Voyager API calls.
 * When a /voyager/api/identity/dash/profiles response is observed, extracts
 * structured profile fields and stores them on window.__pf_voyager_data for
 * extractor.js to read.
 *
 * Falls back silently (leaves __pf_voyager_data unset) on any error.
 */

(function () {
  const VOYAGER_PATTERN = '/voyager/api/identity/dash/profiles';

  /**
   * Extract structured fields from a Voyager profile API response body.
   * Returns null if the response doesn't contain the expected profile data.
   */
  function parseVoyagerProfile(responseText) {
    const json = JSON.parse(responseText);

    // The profile object is at the top level or inside included[]
    // Try top-level first (single profile fetch)
    const profile = json.data || json;

    const firstName = profile.firstName || '';
    const lastName = profile.lastName || '';
    const headline = profile.headline || '';

    // Current position: first entry without an endDate
    let jobTitle = '';
    let company = '';
    let companyLogoUrl = '';

    // Try positionView.elements (classic layout)
    const elements =
      profile.positionView?.elements ||
      profile.profilePositionGroups?.elements ||
      [];

    for (const el of elements) {
      // Grouped layout: el has sub-positions in profilePositionInGroup.elements
      const subElements = el.profilePositionInGroup?.elements;
      if (subElements && subElements.length > 0) {
        const current = subElements.find((s) => !s.timePeriod?.endDate);
        if (current) {
          jobTitle = current.title || '';
          company =
            current.companyName ||
            el.companyName ||
            current.company?.name ||
            '';
          companyLogoUrl = extractLogoUrl(current) || extractLogoUrl(el) || '';
          break;
        }
      } else {
        // Single-role layout
        if (!el.timePeriod?.endDate) {
          jobTitle = el.title || '';
          company = el.companyName || el.company?.name || '';
          companyLogoUrl = extractLogoUrl(el) || '';
          break;
        }
      }
    }

    // Only return if we got at least a name
    if (!firstName && !lastName) return null;

    return { firstName, lastName, headline, jobTitle, company, companyLogoUrl };
  }

  /**
   * Extract company logo URL from a position element.
   */
  function extractLogoUrl(el) {
    const logo = el?.company?.logo?.vectorImage || el?.companyLogo?.vectorImage;
    if (!logo) return '';
    const rootUrl = logo.rootUrl || '';
    const artifacts = logo.artifacts || [];
    // Pick the largest artifact
    const best = artifacts.reduce(
      (max, a) => (a.width > (max?.width || 0) ? a : max),
      null
    );
    return best ? rootUrl + best.fileIdentifyingUrlPathSegment : rootUrl;
  }

  /**
   * Handle a captured Voyager response body.
   */
  function handleVoyagerResponse(url, responseText) {
    if (!url.includes(VOYAGER_PATTERN)) return;
    try {
      const data = parseVoyagerProfile(responseText);
      if (data) {
        window.__pf_voyager_data = { ...data, profileUrl: url };
        console.log(
          '[PersonalFLOW] Voyager data captured:',
          data.firstName,
          data.lastName,
          '| job:', data.jobTitle,
          '| company:', data.company
        );
      }
    } catch (err) {
      console.warn('[PersonalFLOW] Voyager interceptor error:', err.message);
    }
  }

  // --- Wrap XMLHttpRequest ---
  const OriginalXHR = window.XMLHttpRequest;
  function PatchedXHR() {
    const xhr = new OriginalXHR();
    let _url = '';

    const originalOpen = xhr.open.bind(xhr);
    xhr.open = function (method, url, ...args) {
      _url = url;
      return originalOpen(method, url, ...args);
    };

    xhr.addEventListener('load', function () {
      if (xhr.status === 200) {
        handleVoyagerResponse(_url, xhr.responseText);
      }
    });

    return xhr;
  }
  PatchedXHR.prototype = OriginalXHR.prototype;
  window.XMLHttpRequest = PatchedXHR;

  // --- Wrap fetch ---
  const originalFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : input?.url || '';
    const response = await originalFetch(input, init);

    if (url.includes(VOYAGER_PATTERN) && response.ok) {
      try {
        const clone = response.clone();
        clone.text().then((text) => handleVoyagerResponse(url, text)).catch(() => {});
      } catch {
        // Ignore clone errors
      }
    }

    return response;
  };
})();
