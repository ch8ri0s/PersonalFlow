// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedded LinkedIn tab — DOM extraction script builder.
 *
 * Story 44.3 shipped a narrow 2-field read (`company` + `jobTitle`) via
 * a single `webContents.executeJavaScript` call in the
 * `WebContentsView`'s isolated world. Story 44.4 lifts this to 4
 * fields (`headline`, `location` added) AND moves the selector list
 * to a shared module (`src/shared/linkedin/profileExtractor.ts`) so
 * the Chrome extension and the embedded tab fix layout changes in one
 * file.
 *
 * Privacy boundary (unchanged from 44.3):
 *  - ISOLATED world only (default for `executeJavaScript`).
 *  - Single-shot read on user click, no background polling.
 *  - The `fields` argument is statically declared by the caller —
 *    NEVER taken from runtime input or plugin config.
 *  - The emitted script is self-contained: no main-process closure
 *    variables leak through interpolation (only selector lists + the
 *    requested field set, both encoded as JSON literals).
 *
 * Failure-mode contract (Story 44.3 AC3 — unchanged): when LinkedIn
 * ships a layout change and the script returns every field as `null`,
 * the renderer surfaces a clear user-facing error
 * (`linkedinTab.checkUpdates.errors.selectorFailure`). No silent
 * fallback, no retry loop, and the selector list does NOT broaden to
 * compensate.
 *
 * Verification date: 2026-05-14 (Story 44.4 — shared selectors).
 */

import {
  LINKEDIN_PROFILE_SELECTORS as SHARED_SELECTORS,
  type ProfileFieldKey,
} from '../../shared/linkedin/profileExtractor';

/**
 * Re-export for tests + downstream consumers that want to read the
 * raw selector list. The canonical home is
 * `src/shared/linkedin/profileExtractor`; this module exists only as
 * the embedded-tab's script builder.
 */
export const LINKEDIN_PROFILE_SELECTORS = SHARED_SELECTORS;

/**
 * Default field set for the embedded LinkedIn tab's diff feature.
 * Story 44.3 shipped `company` + `job_title`; Story 44.4 added
 * `headline` + `location`. Photo URLs and contact-info fields are
 * extension-only — they are NOT in this default and callers MUST NOT
 * widen the array from runtime input.
 */
export const EMBEDDED_TAB_DEFAULT_FIELDS: readonly ProfileFieldKey[] = [
  'company',
  'job_title',
  'headline',
  'location',
] as const;

/**
 * Build the JavaScript source executed inside the LinkedIn renderer's
 * isolated world.
 *
 * The emitted script:
 *
 *  - Inlines the pre-built shared extractor bundle
 *    (`extensions/linkedin/content/_shared-extractor.bundle.js`), which
 *    installs `globalThis.__pf_extract_profile_fields` — the SAME
 *    extractor the Chrome extension uses. This gives the embedded tab
 *    the full class-based + visual-hierarchy + headline-parse fallback
 *    chain that survives LinkedIn's frequent class-name rotations
 *    (modern LinkedIn DOM ships with obfuscated, rotating class names,
 *    so a CSS-selector-only path bails on most live profiles).
 *  - Calls `__pf_extract_profile_fields(fields)` with the caller's
 *    statically-declared field subset and resolves to a plain object
 *    whose keys are the requested fields and whose values are `string`
 *    (hit) or `null` (miss).
 *
 * Privacy boundary (unchanged from Story 44.3/44.4):
 *  - The bundle source is a committed build artifact derived from
 *    `src/shared/linkedin/profileExtractor.ts`. CI guard
 *    (`tests/unit/architecture/extension-bundle-sync.test.ts`) keeps it
 *    in sync with the TS source.
 *  - Bundle source is passed in as a parameter — no `fs` calls happen
 *    inside this module. Callers (`LinkedInTabBrowserService`) own the
 *    disk read so this module stays unit-testable without IO.
 *  - `fields` is a statically-declared array from the caller — never
 *    taken from runtime input or plugin config.
 *  - No main-process closure variables leak: only the bundle source
 *    (from a vetted shared module) and the inlined `fields` JSON.
 *
 * The outermost expression's value is what
 * `webContents.executeJavaScript` resolves with. The bundle's
 * `extractProfileFields` is `async`, so the wrapper is an async IIFE.
 *
 * @param bundleSource  Source text of the shared-extractor bundle.
 *                      Loaded once and cached by the caller.
 * @param fields        Subset of {@link ProfileFieldKey}s to read.
 *                      Caller MUST pass a statically declared array.
 */
export function buildProfileExtractionScriptFromBundle(
  bundleSource: string,
  fields: readonly ProfileFieldKey[] = EMBEDDED_TAB_DEFAULT_FIELDS
): string {
  const fieldsJson = JSON.stringify(fields);

  return `(async () => {
${bundleSource}
  const fn = globalThis.__pf_extract_profile_fields;
  if (typeof fn !== 'function') return null;
  return await fn(${fieldsJson});
})()`;
}

/**
 * Build the `executeJavaScript` payload for the P3 AI-enrich path: it inlines
 * the same shared-extractor bundle and calls `extractProfileContentBlob()` to
 * return the whole main-column visible text as one blob (for LLM extraction).
 *
 * Same privacy boundary as {@link buildProfileExtractionScriptFromBundle}:
 * ISOLATED world, single-shot, user-gestured; `maxChars` is a static caller
 * argument, never runtime/plugin input. Returns `{ visibleText }` or `null`
 * if the global is missing.
 *
 * @param bundleSource  Source text of the shared-extractor bundle.
 * @param maxChars      Hard cap on the returned blob length.
 */
export function buildContentBlobScriptFromBundle(
  bundleSource: string,
  maxChars = 12_000
): string {
  const maxCharsJson = JSON.stringify(maxChars);
  return `(async () => {
${bundleSource}
  const fn = globalThis.__pf_extract_profile_content;
  if (typeof fn !== 'function') return null;
  return fn(${maxCharsJson});
})()`;
}
