// extensions/linkedin/popup/popup-logic.js
/**
 * Pure logic for the "Update Existing" capture affordance.
 * No DOM, no chrome.* APIs — safe to unit test in a plain node environment.
 */

// Fields shown in the update preview list. Deliberately excludes
// email/phone (those are add-only arrays, never overwritten) and
// headline (not a form field on the popup).
export const PREVIEW_FIELDS = [
  ['first_name', 'First name'],
  ['last_name', 'Last name'],
  ['job_title', 'Job title'],
  ['company', 'Company'],
  ['location', 'Location'],
  ['linkedin_url', 'LinkedIn URL'],
];

/**
 * True when an API result is PersonalFLOW refusing capture for lack of an
 * explicit in-app consent (HTTP 403 + `code: 'consent_required'`, normalized
 * by `utils/api-client.js` into `consent_required: true`).
 *
 * Callers must treat this as a terminal, actionable refusal — never as an
 * offline blip to retry or queue.
 */
export function isCaptureBlocked(result) {
  return (
    result?.consent_required === true || result?.code === 'consent_required'
  );
}

/**
 * Normalize a stored contact reference into a flat properties object.
 * Accepts either the flat `/check` response contact shape or a full
 * entity with a `.properties` bag.
 */
export function normalizeStoredContact(contact) {
  if (!contact) return null;
  return contact.properties ?? contact;
}

/**
 * Build a display name from a normalized stored contact.
 */
export function matchedDisplayName(stored) {
  return [stored?.first_name, stored?.last_name].filter(Boolean).join(' ').trim();
}

/**
 * Compute the list of fields that will change if the captured data is
 * saved over the stored contact. Never-delete semantics: an empty
 * incoming value is not treated as a change (it would never overwrite
 * existing data), and a "→ empty" row is never produced.
 */
export function computeUpdatePreview(captured, stored) {
  const rows = [];

  for (const [field, label] of PREVIEW_FIELDS) {
    const inc = String(captured?.[field] ?? '').trim();
    const from = String(stored?.[field] ?? '').trim();

    if (!inc) continue; // never-delete: empty incoming is not a change
    if (inc.toLowerCase() === from.toLowerCase()) continue; // unchanged

    rows.push({ field, label, from, to: inc });
  }

  return rows;
}
