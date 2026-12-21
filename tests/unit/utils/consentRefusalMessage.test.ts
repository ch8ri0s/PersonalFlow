// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-204 — a main-process consent refusal code maps to translated copy.
 */
import { describe, it, expect } from 'vitest';
import {
  consentRefusalKey,
  consentRefusalMessage,
  isConsentRefusalCode,
} from '../../../src/renderer/src/utils/consentRefusalMessage';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../src/services/kg/privacy/consentInterlock';
import enLocale from '../../../src/renderer/src/i18n/locales/en.json';
import frLocale from '../../../src/renderer/src/i18n/locales/fr.json';

const t = (key: string) => `t:${key}`;

describe('consentRefusalKey', () => {
  it('maps each consent refusal code to its key, anything else to null', () => {
    expect(consentRefusalKey(CONSENT_REQUIRED_CODE)).toBe(
      'settings.integrations.consentInactiveMessage'
    );
    expect(consentRefusalKey(CONSENT_UNAVAILABLE_CODE)).toBe(
      'settings.integrations.consentUnavailableMessage'
    );
    expect(consentRefusalKey('RATE_LIMIT_EXCEEDED')).toBeNull();
    expect(consentRefusalKey(undefined)).toBeNull();
  });
});

describe('consentRefusalMessage', () => {
  // DW-308 — callers do not read the consent record, so the copy must stay
  // true whether consent was withdrawn or never given.
  it('maps CONSENT_REQUIRED to the neutral consent-inactive copy', () => {
    expect(consentRefusalMessage(CONSENT_REQUIRED_CODE, t)).toBe(
      't:settings.integrations.consentInactiveMessage'
    );
  });

  it('the consent-inactive copy exists in en.json and fr.json and claims no withdrawal', () => {
    const en = enLocale.settings.integrations.consentInactiveMessage;
    const fr = frLocale.settings.integrations.consentInactiveMessage;
    expect(en).toBe(
      'Access is stopped because consent for this integration is not active.'
    );
    expect(fr).toBe(
      "L'accès est arrêté car le consentement pour cette intégration n'est pas actif."
    );
    expect(en).not.toMatch(/withdrawn/i);
    expect(fr).not.toMatch(/retiré/i);
  });

  it('maps CONSENT_UNAVAILABLE to the consent-unavailable copy', () => {
    expect(consentRefusalMessage(CONSENT_UNAVAILABLE_CODE, t)).toBe(
      't:settings.integrations.consentUnavailableMessage'
    );
  });

  it.each(['NOT_FOUND', 'consent_required', ''])(
    'returns null for the non-consent code %j',
    (code) => {
      expect(consentRefusalMessage(code, t)).toBeNull();
    }
  );

  it('returns null when the result carries no code', () => {
    expect(consentRefusalMessage(undefined, t)).toBeNull();
  });

  it.each([
    [CONSENT_REQUIRED_CODE, true],
    [CONSENT_UNAVAILABLE_CODE, true],
    ['NOT_FOUND', false],
    [undefined, false],
    [null, false],
  ])('isConsentRefusalCode(%j) is %s', (code, expected) => {
    expect(isConsentRefusalCode(code)).toBe(expected);
  });
});
