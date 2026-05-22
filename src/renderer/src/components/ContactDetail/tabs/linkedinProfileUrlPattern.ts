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

const PROFILE_VANITY_PATH = /^\/in\/([^/]+)/;

/**
 * Extract the lowercased profile vanity from a LinkedIn URL — the slug
 * after `/in/` and before the next `/`, `?`, or `#`. Returns `null` for
 * non-LinkedIn hosts, non-profile paths, or unparseable input.
 *
 * Used to recognise "we're looking at this contact's profile"
 * tolerantly, across LinkedIn's URL variations: trailing slash, query
 * params it appends during in-app navigation (e.g. `?miniProfileUrn=…`,
 * `?utm_source=…`), hash fragments, and sub-pages like
 * `/in/<vanity>/details/about/`. Different from
 * {@link LINKEDIN_PROFILE_URL_PATTERN}, which gates the *Save URL*
 * button and is deliberately strict — we only ever want to persist a
 * canonical profile URL. The `alreadySaved` collapse, by contrast,
 * should fire whenever the user is anywhere on the contact's profile.
 */
export function extractProfileVanity(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) {
      return null;
    }
    const match = parsed.pathname.match(PROFILE_VANITY_PATH);
    if (!match) return null;
    const vanity = decodeURIComponent(match[1]).toLowerCase();
    return vanity.length > 0 ? vanity : null;
  } catch {
    return null;
  }
}
