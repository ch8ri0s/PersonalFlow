// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-204 — a main-process consent refusal code maps to translated copy.
 */
import { describe, it, expect } from 'vitest';
import { consentRefusalMessage } from '../../../src/renderer/src/utils/consentRefusalMessage';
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
});
