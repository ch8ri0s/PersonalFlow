// SPDX-License-Identifier: EUPL-1.2
/**
 * Renderer-side mirror of the LinkedIn profile-URL pattern from
 * `src/electron/services/linkedinTabUrls.ts`. Duplicated (not imported)
 * to keep the renderer from reaching into `src/electron/`. The two
 * patterns MUST stay synchronized — a covering test asserts they match.
 *
 * Story 44.2 Task 4.3.
 */
export const LINKEDIN_PROFILE_URL_PATTERN =
  /^https:\/\/(?:www\.)?linkedin\.com\/in\/[^/?#]+\/?$/;
