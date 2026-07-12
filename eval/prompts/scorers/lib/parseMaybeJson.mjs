// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared scorer helper (Story 51.1 review follow-up): promptfoo hands scorers
 * the provider output as a string and test vars as strings or objects — this
 * normalizes both. Returns null when a string is not valid JSON.
 *
 * @param {unknown} value
 * @returns {any}
 */
export function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
