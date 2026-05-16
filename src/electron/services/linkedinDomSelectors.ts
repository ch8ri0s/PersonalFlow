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
 * isolated world. The emitted script:
 *
 *  - Encodes the requested fields' selector lists as JSON literals,
 *    so no main-process closure variables leak into the page.
 *  - Tries each candidate selector in order, returning the first
 *    non-empty `textContent` match.
 *  - Returns a plain object whose keys are the requested fields and
 *    whose values are `string` (hit) or `null` (miss).
 *
 * The outermost expression's value is what
 * `webContents.executeJavaScript` resolves with. Each emitted call is
 * pure synchronous DOM reading — no `await`, no async work.
 *
 * @param fields  Subset of {@link ProfileFieldKey}s to read. Caller
 *                MUST pass a statically declared array (per the
 *                privacy-boundary docs above); the function does not
 *                validate this — it trusts the caller.
 */
export function buildProfileExtractionScript(
  fields: readonly ProfileFieldKey[] = EMBEDDED_TAB_DEFAULT_FIELDS
): string {
  // Pick only the selector lists we actually need. JSON.stringify
  // encodes them inline; the runtime script holds no reference to
  // anything from the main-process module scope.
  const selectorMap: Record<string, readonly string[]> = {};
  for (const field of fields) {
    selectorMap[field] = SHARED_SELECTORS[field];
  }
  const selectorMapJson = JSON.stringify(selectorMap);
  const fieldsJson = JSON.stringify(fields);

  return `(() => {
  const selectors = ${selectorMapJson};
  const fields = ${fieldsJson};
  const readFirst = (sels) => {
    for (const sel of sels) {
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
  const out = {};
  for (const f of fields) {
    out[f] = readFirst(selectors[f] || []);
  }
  return out;
})()`;
}
