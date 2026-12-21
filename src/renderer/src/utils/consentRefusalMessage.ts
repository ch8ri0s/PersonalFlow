// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-204 — translated copy for a main-process consent refusal.
 *
 * A consent-gated channel refuses with `{ success: false, error, code }`,
 * where `error` is backend English naming the internal integration id
 * (`mac_contacts`). Surfaces show the Settings consent copy instead, keyed on
 * the refusal `code`. Anything that is not a consent refusal maps to `null`
 * so the caller keeps its own message.
 *
 * DW-308 — these surfaces do not read the consent record, so a
 * `CONSENT_REQUIRED` refusal may mean withdrawn OR never given. The copy is
 * the neutral "not active" message, true for both. The Settings Integrations
 * card keeps its record-aware withdrawn / never-given copy (DW-258).
 */
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../services/kg/privacy/consentInterlock';

/** True for a main-process consent refusal code (`CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`). */
export function isConsentRefusalCode(code: unknown): code is string {
  return code === CONSENT_REQUIRED_CODE || code === CONSENT_UNAVAILABLE_CODE;
}

/** The translation key for a consent refusal code; null for any other code. */
export function consentRefusalKey(code: string | undefined): string | null {
  if (code === CONSENT_REQUIRED_CODE) {
    return 'settings.integrations.consentInactiveMessage';
  }
  if (code === CONSENT_UNAVAILABLE_CODE) {
    return 'settings.integrations.consentUnavailableMessage';
  }
  return null;
}

export function consentRefusalMessage(
  code: string | undefined,
  t: (key: string) => string
): string | null {
  const key = consentRefusalKey(code);
  return key === null ? null : t(key);
}
