// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared LinkedIn Profile Extractor — Story 44.4.
 *
 * Single source of truth for LinkedIn profile DOM selectors and pure
 * parsing helpers, consumed by:
 *
 *   1. The Chrome extension content script
 *      (`extensions/linkedin/content/extractor.js`), which reads all 10
 *      fields and POSTs them to the local API server. Privacy boundary
 *      for the extension: the user explicitly installed it and grants
 *      the host permission via `manifest.json`.
 *
 *   2. The embedded LinkedIn tab `executeJavaScript` payload built by
 *      `src/electron/services/linkedinDomSelectors.ts`. Story 44.3
 *      shipped a narrow two-field read (`company` + `jobTitle`); Story
 *      44.4 extends it to four (`headline`, `location` added). Privacy
 *      boundary for the embedded tab: ISOLATED world, single-shot,
 *      user-gestured (`executeJavaScript(script, true)`), and the
 *      caller statically passes the field subset — NEVER from runtime
 *      input or plugin config.
 *
 * @module shared/linkedin/profileExtractor
 *
 * This entry composes the cohesive parsing units that live under
 * `./profileExtractor/` and re-exports the SAME public API the two
 * surfaces (extension bundle + embedded tab) and the unit tests have
 * always imported. The split is behaviour-preserving — see
 * `./profileExtractor/*` for the per-section implementations:
 *
 *   - `types`       — public type surface (ProfileFieldKey, ProfileData, …)
 *   - `selectors`   — ordered candidate selector lists
 *   - `parsing`     — pure string helpers (splitName, parseHeadline, …)
 *   - `topCard`     — top-card section DOM extraction
 *   - `experience`  — current-experience DOM extraction + fallbacks
 *   - `contact`     — contact-info + profile-photo DOM extraction
 *   - `extract`     — public entry points + field routing
 *
 * LinkedIn DOM contract verification date: 2026-07-24. Update this
 * date and append a note when LinkedIn next changes the DOM and we
 * adjust selectors.
 *
 * Story 57.3: this module is now the SINGLE live-DOM selector surface.
 * The extension content script `extensions/linkedin/content/extractor.js`
 * consumes it via the injected bundle global
 * `__pf_extract_profile_fields` (same ISOLATED world) instead of
 * hand-rolling its own selectors — no selector migration was needed
 * (this module was already a strict superset for the 10 DOM fields).
 *
 * Why no Voyager interception here: this module is DOM-only by design,
 * for every caller. The Chrome extension used to layer intercepted
 * Voyager data on top of this output via a MAIN-world content script that
 * monkeypatched `XMLHttpRequest` / `fetch`; that interceptor has been
 * REMOVED. It wrote `window.__pf_voyager_data` in the MAIN world while the
 * extension's extractor runs in the ISOLATED world — separate JS globals,
 * with no bridge — so the overlay was never readable and never actually
 * contributed a field. The embedded tab (44.3) could not have adopted that
 * pattern either without breaking its isolated-world privacy boundary; it
 * captures Voyager JSON through its own channel instead.
 */

// ─────────────────────────────────────────────────────────────────────
// Public types
// ─────────────────────────────────────────────────────────────────────
export type {
  ProfileFieldKey,
  ProfileData,
  LinkedInProfileSelectors,
} from './profileExtractor/types';

// ─────────────────────────────────────────────────────────────────────
// Selector constant
// ─────────────────────────────────────────────────────────────────────
export { LINKEDIN_PROFILE_SELECTORS } from './profileExtractor/selectors';

// ─────────────────────────────────────────────────────────────────────
// Pure parsing helpers (string-in, string-out — fully unit-testable)
// ─────────────────────────────────────────────────────────────────────
export {
  splitName,
  parseHeadline,
  cleanLinkedInUrl,
} from './profileExtractor/parsing';

// ─────────────────────────────────────────────────────────────────────
// Public entry points (require a `document` in scope)
// ─────────────────────────────────────────────────────────────────────
export {
  extractProfileFields,
  extractProfileContentBlob,
} from './profileExtractor/extract';

import { extractTopCardData } from './profileExtractor/topCard';
import { extractCurrentExperience } from './profileExtractor/experience';
import {
  extractContactInfo,
  extractProfilePhoto,
} from './profileExtractor/contact';

/**
 * Internal exports for the embedded tab's script builder
 * (`src/electron/services/linkedinDomSelectors.ts`). Consumers other
 * than the script-bundler SHOULD NOT import these — use
 * `extractProfileFields` instead.
 */
export const __internal = {
  extractTopCardData,
  extractCurrentExperience,
  extractContactInfo,
  extractProfilePhoto,
};
