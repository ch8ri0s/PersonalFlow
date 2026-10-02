// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar Google-token path under the Gmail consent gate.
 *
 * Drives the real `createGmailConsentGate` over `vi.fn()` readers, same as
 * `GmailService.consentGate.test.ts`, so withdrawal refuses Calendar token
 * acquisition before the inner provider (keychain / refresh POST) runs.
 */
import { describe, it, expect, vi } from 'vitest';
import { createGmailConsentGate } from '../../../../src/plugins/gmail/services/gmailConsentGate';
import { wrapWithGmailConsentGate } from '../../../../src/plugins/calendar/services/gmailConsentGatedTokenProvider';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../src/services/kg/privacy/consentInterlock';

const GRANTED = { granted: true, revoked_at: null };
const REVOKED = { granted: false, revoked_at: '2026-08-10T00:00:00Z' };

function sealReader(sealed: boolean) {
  return vi.fn().mockResolvedValue({ success: true, data: sealed || null });
}

function consentReader(data: unknown) {
  return vi.fn().mockResolvedValue({ success: true, data });
}

function wrap(readers: {
  getConsent: ReturnType<typeof vi.fn>;
  getSetting: ReturnType<typeof vi.fn>;
}) {
  const inner = {
    getValidAccessToken: vi.fn().mockResolvedValue({
      success: true,
      data: 'access-token',
    }),
  };
  const gate = createGmailConsentGate({
    consentService: { getConsent: readers.getConsent } as never,
    settingsService: { getSetting: readers.getSetting },
  });
  return { provider: wrapWithGmailConsentGate(inner, gate), inner };
}

describe('wrapWithGmailConsentGate', () => {
  it('returns the inner token when Gmail consent is granted', async () => {
    const { provider, inner } = wrap({
      getConsent: consentReader(GRANTED),
      getSetting: sealReader(true),
    });

    await expect(provider.getValidAccessToken('acct-1')).resolves.toEqual({
      success: true,
      data: 'access-token',
    });
    expect(inner.getValidAccessToken).toHaveBeenCalledWith('acct-1');
  });

  it('refuses with CONSENT_REQUIRED and never calls the inner provider after withdrawal', async () => {
    const { provider, inner } = wrap({
      getConsent: consentReader(REVOKED),
      getSetting: sealReader(true),
    });

    const result = await provider.getValidAccessToken('acct-1');
    expect(result).toEqual({
      success: false,
      code: CONSENT_REQUIRED_CODE,
      error: 'Consent for Gmail is missing or has been withdrawn',
    });
    expect(inner.getValidAccessToken).not.toHaveBeenCalled();
  });

  it('refuses an explicit revocation on the unsealed (pre-backfill) branch too', async () => {
    const { provider, inner } = wrap({
      getConsent: consentReader(REVOKED),
      getSetting: sealReader(false),
    });

    const result = await provider.getValidAccessToken('acct-1');
    expect(result.success).toBe(false);
    expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    expect(inner.getValidAccessToken).not.toHaveBeenCalled();
  });

  it('maps an unreadable consent store to CONSENT_UNAVAILABLE, not CONSENT_REQUIRED', async () => {
    const { provider, inner } = wrap({
      getConsent: vi
        .fn()
        .mockResolvedValue({ success: false, error: 'db down' }),
      getSetting: sealReader(true),
    });

    const result = await provider.getValidAccessToken('acct-1');
    expect(result).toEqual({
      success: false,
      code: CONSENT_UNAVAILABLE_CODE,
      error: 'Could not verify consent for Gmail',
    });
    expect(inner.getValidAccessToken).not.toHaveBeenCalled();
  });
});
