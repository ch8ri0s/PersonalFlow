// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 54.1 — the generic plugin activation-consent gate
 * (`src/plugins/core/activationConsent.ts`), exercised for `outlook`.
 *
 * Mirrors tests/unit/plugins/gmail/services/gmailConsentGate.test.ts branch for
 * branch — the two gates share one algorithm over the one
 * `classifyConsentAccess` predicate — plus the core-specific surface: the
 * `integration_type` parameter, the display name in the messages, and the
 * re-exported interlock codes. The interlock's own branches are pinned
 * separately in tests/unit/services/kg/privacy/consentInterlock.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  createActivationConsentGate,
  CONSENT_BACKFILL_SEAL_KEY as CORE_SEAL_KEY,
  CONSENT_REQUIRED_CODE as CORE_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE as CORE_UNAVAILABLE_CODE,
} from '../../../../src/plugins/core/activationConsent';
import * as coreIndex from '../../../../src/plugins/core/index';
import {
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../src/services/kg/privacy/consentInterlock';

const GRANTED = { granted: true, revoked_at: null };
const REVOKED = { granted: false, revoked_at: '2026-08-10T00:00:00Z' };
/** What `getConsent` synthesises when no Consent entity exists. */
const ABSENT = { granted: false, granted_at: null, revoked_at: null };

function sealReader(sealed: boolean) {
  return vi.fn().mockResolvedValue({ success: true, data: sealed || null });
}

function consentReader(data: unknown) {
  return vi.fn().mockResolvedValue({ success: true, data });
}

function makeGate(options: {
  getConsent: ReturnType<typeof vi.fn>;
  getSetting: ReturnType<typeof vi.fn>;
}) {
  return createActivationConsentGate(
    'outlook',
    {
      consentService: { getConsent: options.getConsent } as any,
      settingsService: { getSetting: options.getSetting },
    },
    'Outlook'
  );
}

describe('createActivationConsentGate — core surface', () => {
  it('re-exports the shared interlock codes and seal key unchanged', () => {
    expect(CORE_REQUIRED_CODE).toBe(CONSENT_REQUIRED_CODE);
    expect(CORE_UNAVAILABLE_CODE).toBe(CONSENT_UNAVAILABLE_CODE);
    expect(CORE_SEAL_KEY).toBe(CONSENT_BACKFILL_SEAL_KEY);
  });

  it('is exported from the core barrel', () => {
    expect(coreIndex.createActivationConsentGate).toBe(
      createActivationConsentGate
    );
    expect(coreIndex.CONSENT_REQUIRED_CODE).toBe('CONSENT_REQUIRED');
  });

  it('reads the integration type it was built for', async () => {
    const getConsent = consentReader(GRANTED);
    const gate = createActivationConsentGate('linkedin', {
      consentService: { getConsent } as any,
      settingsService: { getSetting: sealReader(true) },
    });
    await expect(gate()).resolves.toBeNull();
    expect(getConsent).toHaveBeenCalledWith('linkedin');
  });

  it('names the integration type in its messages when no display name is given', async () => {
    const gate = createActivationConsentGate('outlook', {
      consentService: { getConsent: consentReader(REVOKED) } as any,
      settingsService: { getSetting: sealReader(true) },
    });
    await expect(gate()).resolves.toEqual({
      code: 'CONSENT_REQUIRED',
      error: 'Consent for outlook is missing or has been withdrawn',
    });
  });

  it('returns a fresh refusal object per call (callers may mutate it)', async () => {
    const gate = makeGate({
      getConsent: consentReader(REVOKED),
      getSetting: sealReader(true),
    });
    const first = await gate();
    const second = await gate();
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it('re-checks an unsealed absence and fails closed when the second seal read fails', async () => {
    const getSetting = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: null })
      .mockResolvedValueOnce({ success: false });
    const gate = makeGate({ getConsent: consentReader(ABSENT), getSetting });
    await expect(gate()).resolves.toEqual({
      code: 'CONSENT_UNAVAILABLE',
      error: 'Could not verify consent for Outlook',
    });
  });

  it('does not re-read the seal for a genuine grant on an unsealed store', async () => {
    const getSetting = sealReader(false);
    const gate = makeGate({ getConsent: consentReader(GRANTED), getSetting });
    await expect(gate()).resolves.toBeNull();
    expect(getSetting).toHaveBeenCalledTimes(1);
  });
});

describe('createActivationConsentGate — allow / refuse routing', () => {
  it('refuses with CONSENT_REQUIRED when sealed and consent is absent (AC2)', async () => {
    const gate = makeGate({
      getConsent: consentReader(ABSENT),
      getSetting: sealReader(true),
    });

    await expect(gate()).resolves.toEqual({
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Outlook is missing or has been withdrawn',
    });
  });

  it('allows when the seal is absent and consent is absent (AC3)', async () => {
    const gate = makeGate({
      getConsent: consentReader(ABSENT),
      getSetting: sealReader(false),
    });

    await expect(gate()).resolves.toBeNull();
  });

  it('allows a genuine grant', async () => {
    const getConsent = consentReader(GRANTED);
    const gate = makeGate({ getConsent, getSetting: sealReader(true) });

    await expect(gate()).resolves.toBeNull();
    expect(getConsent).toHaveBeenCalledWith('outlook');
  });

  it('refuses an explicit revocation on BOTH seal branches (AC4)', async () => {
    for (const sealed of [true, false]) {
      const gate = makeGate({
        getConsent: consentReader(REVOKED),
        getSetting: sealReader(sealed),
      });
      const refusal = await gate();
      expect(refusal?.code).toBe('CONSENT_REQUIRED');
    }
  });

  it('reads the seal from the canonical backfill key', async () => {
    const getSetting = sealReader(true);
    await makeGate({ getConsent: consentReader(GRANTED), getSetting })();

    expect(getSetting).toHaveBeenCalledWith(CONSENT_BACKFILL_SEAL_KEY);
  });

  it('allows only successful null/false seal payloads to mean unsealed', async () => {
    for (const payload of [
      { success: true, data: null },
      { success: true, data: false },
    ]) {
      const gate = makeGate({
        getConsent: consentReader(ABSENT),
        getSetting: vi.fn().mockResolvedValue(payload),
      });
      await expect(gate()).resolves.toBeNull();
    }
  });
});

describe('createActivationConsentGate — unreadable store fails CLOSED (AC5)', () => {
  it('maps a failed consent read to CONSENT_UNAVAILABLE, not CONSENT_REQUIRED', async () => {
    const gate = makeGate({
      getConsent: vi
        .fn()
        .mockResolvedValue({ success: false, error: 'db down' }),
      getSetting: sealReader(true),
    });

    await expect(gate()).resolves.toEqual({
      code: 'CONSENT_UNAVAILABLE',
      error: 'Could not verify consent for Outlook',
    });
  });

  it('maps a THROWN consent read to CONSENT_UNAVAILABLE', async () => {
    const gate = makeGate({
      getConsent: vi.fn().mockRejectedValue(new Error('store exploded')),
      getSetting: sealReader(true),
    });

    const refusal = await gate();
    expect(refusal?.code).toBe('CONSENT_UNAVAILABLE');
  });

  it('refuses with CONSENT_UNAVAILABLE even when the seal is absent', async () => {
    // The unsealed branch softens ABSENCE, not unreadability — an unreadable
    // store must never be reported as "you declined", nor silently allowed.
    const gate = makeGate({
      getConsent: vi.fn().mockResolvedValue({ success: false }),
      getSetting: sealReader(false),
    });

    const refusal = await gate();
    expect(refusal?.code).toBe('CONSENT_UNAVAILABLE');
  });

  it('maps a THROWN seal read to CONSENT_UNAVAILABLE rather than assuming unsealed', async () => {
    const gate = makeGate({
      getConsent: consentReader(ABSENT),
      getSetting: vi.fn().mockRejectedValue(new Error('settings exploded')),
    });

    const refusal = await gate();
    expect(refusal?.code).toBe('CONSENT_UNAVAILABLE');
  });

  it.each([
    { success: false, data: true },
    { success: true, data: 'true' },
    null,
  ])(
    'maps a failed or malformed seal read to CONSENT_UNAVAILABLE',
    async (payload) => {
      const gate = makeGate({
        getConsent: consentReader(ABSENT),
        getSetting: vi.fn().mockResolvedValue(payload),
      });

      await expect(gate()).resolves.toMatchObject({
        code: 'CONSENT_UNAVAILABLE',
      });
    }
  );

  it.each([undefined, null, 'not-a-consent-record'])(
    'maps a successful malformed consent payload to CONSENT_UNAVAILABLE',
    async (data) => {
      const gate = makeGate({
        getConsent: vi.fn().mockResolvedValue({ success: true, data }),
        getSetting: sealReader(false),
      });

      await expect(gate()).resolves.toMatchObject({
        code: 'CONSENT_UNAVAILABLE',
      });
    }
  );
});

describe('createActivationConsentGate — never caches (AC8)', () => {
  it('re-reads consent on every call, so a revocation binds immediately', async () => {
    const getConsent = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: GRANTED })
      .mockResolvedValueOnce({ success: true, data: REVOKED });
    const gate = makeGate({ getConsent, getSetting: sealReader(true) });

    await expect(gate()).resolves.toBeNull();
    expect((await gate())?.code).toBe('CONSENT_REQUIRED');
    expect(getConsent).toHaveBeenCalledTimes(2);
  });

  it('re-reads the SEAL on every call — the same instance flips allow → refuse', async () => {
    // Kills a construction-time seal cache: the backfill is fire-and-forget
    // and runs after the plugin has loaded, so a session that starts
    // unsealed would otherwise stay ungated for its entire lifetime.
    const getSetting = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: null })
      .mockResolvedValueOnce({ success: true, data: null })
      .mockResolvedValueOnce({ success: true, data: true });
    const gate = makeGate({ getConsent: consentReader(ABSENT), getSetting });

    await expect(gate()).resolves.toBeNull();
    expect((await gate())?.code).toBe('CONSENT_REQUIRED');
    expect(getSetting).toHaveBeenCalledTimes(3);
  });

  it('re-checks an unsealed absence before allowing it', async () => {
    const getSetting = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: null })
      .mockResolvedValueOnce({ success: true, data: true });
    const gate = makeGate({ getConsent: consentReader(ABSENT), getSetting });

    await expect(gate()).resolves.toMatchObject({
      code: 'CONSENT_REQUIRED',
    });
    expect(getSetting).toHaveBeenCalledTimes(2);
  });
});
