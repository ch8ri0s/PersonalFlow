// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-204 — a main-process consent refusal code maps to translated copy.
 */
import { describe, it, expect } from 'vitest';
import {
  consentRefusalMessage,
  oauthFailureMessage,
} from '../../../src/renderer/src/utils/consentRefusalMessage';
import en from '../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../src/renderer/src/i18n/locales/fr.json';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../src/services/kg/privacy/consentInterlock';

const t = (key: string) => `t:${key}`;

describe('consentRefusalMessage', () => {
  it('maps CONSENT_REQUIRED to the consent-required copy', () => {
    expect(consentRefusalMessage(CONSENT_REQUIRED_CODE, t)).toBe(
      't:settings.integrations.consentRequiredMessage'
    );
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

  // CONSENT_REQUIRED covers never-granted consent too, so the copy it maps to
  // must not claim a withdrawal the user never made (PR #966).
  it.each([
    [
      'en',
      en.settings.integrations.consentRequiredMessage,
      /withdrawn|withdrew/i,
    ],
    ['fr', fr.settings.integrations.consentRequiredMessage, /retiré/i],
  ])(
    'the %s CONSENT_REQUIRED copy never says "withdrawn"',
    (_lang, copy, re) => {
      expect(copy).not.toMatch(re);
      expect(copy.length).toBeGreaterThan(0);
    }
  );
});

describe('oauthFailureMessage', () => {
  it('maps TIMEOUT to the timed-out copy', () => {
    expect(oauthFailureMessage('TIMEOUT', t)).toBe(
      't:settings.integrations.oauthTimedOutMessage'
    );
  });

  it('falls back to the consent refusal copy', () => {
    expect(oauthFailureMessage(CONSENT_REQUIRED_CODE, t)).toBe(
      't:settings.integrations.consentRequiredMessage'
    );
    expect(oauthFailureMessage(CONSENT_UNAVAILABLE_CODE, t)).toBe(
      't:settings.integrations.consentUnavailableMessage'
    );
  });

  it('returns null for any other code', () => {
    expect(oauthFailureMessage(undefined, t)).toBeNull();
    expect(oauthFailureMessage('NOT_FOUND', t)).toBeNull();
  });
});
