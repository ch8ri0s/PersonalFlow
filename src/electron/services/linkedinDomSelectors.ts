// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn profile DOM selectors — Story 44.3.
 *
 * This module is the single source of truth for the DOM contract Story
 * 44.3's opt-in diff feature relies on. When LinkedIn ships a layout
 * change, fix is one file.
 *
 * Privacy boundary: Story 44.3 reads exactly TWO fields from the
 * embedded LinkedIn profile — current `company` and current `jobTitle`
 * — via a single `webContents.executeJavaScript` call. No broader
 * extraction, no scraping of activity, posts, connections, education,
 * headline, or any other PII. If you find yourself adding a third
 * selector category here, you are out of Story 44.3's scope — that's a
 * future-epic feature ("expanded profile diff"). Stop.
 *
 * Failure-mode contract (Story 44.3 AC3): when LinkedIn ships a layout
 * change and the script returns `{ company: null, jobTitle: null }`,
 * the renderer surfaces a clear user-facing error
 * ("linkedinTab.checkUpdates.errors.selectorFailure"). There is no
 * silent fallback, no retry loop, and the selector list does NOT
 * broaden to compensate.
 *
 * Verification date: 2026-05-13 (initial draft against the LinkedIn
 * public-profile DOM observed on that date). Update this date and
 * append a note when LinkedIn next changes the DOM.
 */

export interface LinkedInProfileSelectors {
  readonly company: readonly string[];
  readonly jobTitle: readonly string[];
}

/**
 * Ordered candidate selectors. The injected script tries each in order
 * and stops at the first hit. Prefer `[data-test-id]` attributes when
 * LinkedIn exposes them — they are more stable than CSS class names.
 *
 * Lists target the contact's CURRENT position (the top-card area on a
 * public profile), NOT the experience history below. The diff is
 * against the contact's `works_at` relation with `is_current = 1`,
 * which is the present role.
 */
export const LINKEDIN_PROFILE_SELECTORS: LinkedInProfileSelectors = {
  company: [
    '[data-test-id="profile-current-company"]',
    'main h2.top-card__subline-item-text',
    'main [aria-label*="Current position"] h2',
    'main .pv-text-details__right-panel-item-text',
    'main section[data-section="experience"] .experience-item--current h3',
  ],
  jobTitle: [
    '[data-test-id="profile-current-job-title"]',
    'main h1.top-card-layout__title',
    'main .pv-text-details__left-panel h1',
    // NOTE: `top-card__headline` deliberately omitted. On LinkedIn, the
    // "headline" element is the user's free-form tagline (e.g. "Helping
    // startups scale via AI"), NOT their current job title. Including it
    // here would silently compare a tagline against the stored
    // `works_at.properties.job_title` (a category error) AND would
    // breach the privacy boundary stated in this module's header.
    'main section[data-section="experience"] .experience-item--current h4',
  ],
} as const;

/**
 * Build the JavaScript source executed inside the LinkedIn renderer's
 * isolated world. The emitted script is self-contained — selector lists
 * are inlined as `JSON.stringify(...)` literals so no main-process
 * closure variables leak into the page.
 *
 * The returned script evaluates to a Promise<{ company, jobTitle }> via
 * Electron's `executeJavaScript` contract — the outermost expression's
 * value is what `executeJavaScript` resolves with.
 */
export function buildProfileExtractionScript(): string {
  const companySelectors = JSON.stringify(LINKEDIN_PROFILE_SELECTORS.company);
  const jobTitleSelectors = JSON.stringify(LINKEDIN_PROFILE_SELECTORS.jobTitle);
  // Self-invoking arrow function — the outermost expression value is
  // what `webContents.executeJavaScript` resolves with.
  return `(() => {
  const readFirst = (selectors) => {
    for (const sel of selectors) {
      try {
        const el = document.querySelector(sel);
        if (el && typeof el.textContent === 'string') {
          const trimmed = el.textContent.trim();
          if (trimmed.length > 0) return trimmed;
        }
      } catch (_e) {
        // Invalid selector — skip to next candidate.
      }
    }
    return null;
  };
  return {
    company: readFirst(${companySelectors}),
    jobTitle: readFirst(${jobTitleSelectors}),
  };
})()`;
}
