# LinkedIn Voyager API Interception Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Intercept LinkedIn's internal Voyager API responses in the Chrome extension to reliably extract job title and company, falling back to DOM extraction when no Voyager call is observed.

**Architecture:** A new MAIN-world content script (`voyager-interceptor.js`) wraps `XMLHttpRequest` and `fetch` to capture `/voyager/api/identity/dash/profiles` responses and write structured data to `window.__pf_voyager_data`. The existing `extractor.js` reads this global first; if absent, it falls back to existing DOM extraction. The service worker injects the interceptor (MAIN world) before the extractor (ISOLATED world).

**Tech Stack:** Chrome Extension MV3, `chrome.scripting.executeScript` with `world: "MAIN"`, vanilla JS (no build step).

---

## File Map

| File | Action |
|---|---|
| `extensions/linkedin/content/voyager-interceptor.js` | **Create** — MAIN-world XHR/fetch interceptor |
| `extensions/linkedin/content/extractor.js` | **Modify** — add Voyager priority check at top of `extractProfileData()` |
| `extensions/linkedin/background/service-worker.js` | **Modify** — inject interceptor before extractor in `handleExtraction()` |
| `extensions/linkedin/manifest.json` | **Modify** — version bump to 1.0.2 |

---

## Task 1: Create the Voyager interceptor

**Files:**
- Create: `extensions/linkedin/content/voyager-interceptor.js`

This script runs in the page's MAIN world, wraps XHR and fetch, and writes structured profile data to `window.__pf_voyager_data` when it sees a Voyager profile API response.

- [ ] **Step 1: Create `extensions/linkedin/content/voyager-interceptor.js`**

```js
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
        window.__pf_voyager_data = data;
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
        clone.text().then((text) => handleVoyagerResponse(url, text));
      } catch {
        // Ignore clone errors
      }
    }

    return response;
  };
})();
```

- [ ] **Step 2: Verify the file exists**

```bash
ls -la extensions/linkedin/content/voyager-interceptor.js
```

Expected: file present, non-zero size.

- [ ] **Step 3: Commit**

```bash
git add extensions/linkedin/content/voyager-interceptor.js
git commit -m "feat(extension): add Voyager API interceptor for reliable job/company extraction"
```

---

## Task 2: Update the service worker to inject the interceptor

**Files:**
- Modify: `extensions/linkedin/background/service-worker.js:54-57`

Add the interceptor injection (MAIN world) as the first step of `handleExtraction()`, before the existing extractor injection.

- [ ] **Step 1: Edit `handleExtraction()` in `background/service-worker.js`**

Replace:
```js
    // Inject extractor — runs an async IIFE that waits for DOM readiness,
    // then stores result on window.__personalflow_extraction_result.
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/extractor.js'],
    });
```

With:
```js
    // Inject Voyager interceptor into MAIN world first so it can wrap
    // XHR/fetch before LinkedIn's SPA makes any further API calls.
    // Silently ignored if the interceptor was already injected on this tab.
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/voyager-interceptor.js'],
        world: 'MAIN',
      });
    } catch {
      // Injection may fail on restricted pages — extractor DOM fallback handles it
    }

    // Inject extractor — runs an async IIFE that waits for DOM readiness,
    // then stores result on window.__personalflow_extraction_result.
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/extractor.js'],
    });
```

- [ ] **Step 2: Verify the file looks correct**

```bash
grep -n "voyager-interceptor" extensions/linkedin/background/service-worker.js
```

Expected output:
```
      files: ['content/voyager-interceptor.js'],
```

- [ ] **Step 3: Commit**

```bash
git add extensions/linkedin/background/service-worker.js
git commit -m "feat(extension): inject Voyager interceptor before DOM extractor in service worker"
```

---

## Task 3: Update extractor.js to use Voyager data when available

**Files:**
- Modify: `extensions/linkedin/content/extractor.js:117-186`

Add a Voyager priority check at the top of `extractProfileData()`. If `window.__pf_voyager_data` is present, map its fields and skip DOM name/headline/job/company extraction. Always run DOM extraction for `linkedin_url`, `profile_photo_url`, `email`, `phone`, `location`.

- [ ] **Step 1: Edit `extractProfileData()` in `content/extractor.js`**

Replace the entire `extractProfileData()` function (lines 117–186) with:

```js
function extractProfileData() {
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

  // --- Voyager API data (primary source) ---
  // voyager-interceptor.js (MAIN world) writes this when it captures a
  // /voyager/api/identity/dash/profiles response. Provides clean, structured
  // firstName/lastName/headline/jobTitle/company — no DOM parsing needed.
  const voyager = window.__pf_voyager_data;
  if (voyager) {
    delete window.__pf_voyager_data;
    console.log('[PersonalFLOW] Using Voyager data');
    data.first_name = voyager.firstName || '';
    data.last_name = voyager.lastName || '';
    data.headline = voyager.headline || '';
    data.job_title = voyager.jobTitle || '';
    data.company = voyager.company || '';
    data.company_logo_url = voyager.companyLogoUrl || '';
  } else {
    // --- DOM fallback (used when Voyager call was not observed) ---
    console.log('[PersonalFLOW] Voyager data absent — using DOM');

    // LinkedIn now uses fully obfuscated class names that change with every deploy.
    // Strategy: find the top-card container, then extract by position and content heuristics.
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

  // --- Always from DOM regardless of Voyager ---

  // Location — only set from DOM if Voyager didn't provide it
  if (!data.location) {
    const topCard = voyager ? extractTopCardData() : null;
    // topCard already extracted in DOM branch above; re-extract only in Voyager branch
    if (topCard && topCard.location) data.location = topCard.location;
  }

  // Profile photo — try known selectors then fall back to first profile img in top section
  const topSection = (document.querySelector('.scaffold-layout__main') || document.querySelector('main'))?.querySelector('section');
  const photoEl =
    document.querySelector('.pv-top-card-profile-picture__image--show') ||
    document.querySelector('.pv-top-card__photo') ||
    document.querySelector('img.profile-photo-edit__preview') ||
    document.querySelector('img[data-anonymize="headshot-photo"]') ||
    (topSection ? Array.from(topSection.querySelectorAll('img')).find(img =>
      img.src && !img.src.includes('ghost') && (img.width >= 48 || img.height >= 48)
    ) : null);

  if (photoEl && photoEl.src && !photoEl.src.includes('ghost')) {
    data.profile_photo_url = photoEl.src;
  }

  // Contact info (if the section is open/visible)
  const contactInfo = extractContactInfo();
  data.email = contactInfo.email || '';
  data.phone = contactInfo.phone || '';

  return data;
}
```

- [ ] **Step 2: Verify the function was replaced correctly**

```bash
grep -n "Voyager data" extensions/linkedin/content/extractor.js
```

Expected output:
```
    console.log('[PersonalFLOW] Using Voyager data');
    console.log('[PersonalFLOW] Voyager data absent — using DOM');
```

- [ ] **Step 3: Commit**

```bash
git add extensions/linkedin/content/extractor.js
git commit -m "feat(extension): use Voyager API data as primary source in extractProfileData"
```

---

## Task 4: Version bump

**Files:**
- Modify: `extensions/linkedin/manifest.json`

- [ ] **Step 1: Bump version in `manifest.json`**

Change:
```json
  "version": "1.0.1",
```

To:
```json
  "version": "1.0.2",
```

- [ ] **Step 2: Verify**

```bash
grep '"version"' extensions/linkedin/manifest.json
```

Expected:
```
  "version": "1.0.2",
```

- [ ] **Step 3: Commit**

```bash
git add extensions/linkedin/manifest.json
git commit -m "chore(extension): bump version to 1.0.2 for Voyager interception feature"
```

---

## Task 5: Manual verification

No automated tests exist for the Chrome extension (it requires a real browser + LinkedIn session). Verify manually after reloading the extension.

- [ ] **Step 1: Reload the extension in Chrome**

1. Open `chrome://extensions`
2. Find "PersonalFLOW LinkedIn Grabber"
3. Click the reload icon (circular arrow)

- [ ] **Step 2: Test on a fresh profile page navigation**

1. Open a new LinkedIn profile page (navigate directly — don't use back/forward)
2. Open the extension popup
3. Open DevTools console on the extension background page (`chrome://extensions` → "service worker" link)
4. Expected console output sequence:
   ```
   [PersonalFLOW] Extractor running on: https://www.linkedin.com/in/...
   [PersonalFLOW] Voyager data captured: John Doe | job: Software Engineer | company: Acme Corp
   [PersonalFLOW] Using Voyager data
   [PersonalFLOW] Extracted profile: John Doe | headline: true | job_title: true
   ```
5. Expected popup: `job_title` and `company` fields filled correctly

- [ ] **Step 3: Test on a cached/revisited profile (DOM fallback)**

1. Navigate to a profile you've already visited in the same session (LinkedIn won't re-fetch from Voyager)
2. Open the popup
3. Expected console output:
   ```
   [PersonalFLOW] Voyager data absent — using DOM
   ```
4. Expected popup: fields filled (possibly less complete than Voyager path, but no crash)

- [ ] **Step 4: Test error resilience**

1. In DevTools console on the LinkedIn tab (NOT the extension), run:
   ```js
   window.__pf_voyager_data = undefined;
   ```
2. Open popup — should show DOM fallback path, no errors

---

## Notes for maintainers

**If LinkedIn changes the Voyager URL:** Update the `VOYAGER_PATTERN` constant in `voyager-interceptor.js` (line 7). The DOM fallback continues to work until you do.

**If the Voyager JSON schema changes:** The interceptor's `parseVoyagerProfile()` will return `null` (no name found) or a partial result. The `__pf_voyager_data` won't be set, triggering DOM fallback automatically.

**If both paths produce empty job_title/company:** The `parseHeadline()` fallback in the DOM branch still runs as the last resort.
