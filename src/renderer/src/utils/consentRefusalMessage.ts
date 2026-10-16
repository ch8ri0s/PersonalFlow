// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-204 — translated copy for a main-process consent refusal.
 *
 * A consent-gated channel refuses with `{ success: false, error, code }`,
 * where `error` is backend English naming the internal integration id
 * (`mac_contacts`). Surfaces show the Settings consent copy instead, keyed on
 * the refusal `code`. Anything that is not a consent refusal maps to `null`
 * so the caller keeps its own message.
 */
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../services/kg/privacy/consentInterlock';

export function consentRefusalMessage(
  code: string | undefined,
  t: (key: string) => string
): string | null {
  if (code === CONSENT_REQUIRED_CODE) {
    return t('settings.integrations.consentRequiredMessage');
  }
  if (code === CONSENT_UNAVAILABLE_CODE) {
    return t('settings.integrations.consentUnavailableMessage');
  }
  return null;
}
