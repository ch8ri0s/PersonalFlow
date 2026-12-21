// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.3 AC2-AC5, AC8, AC10 — the Gmail consent gate's reader behaviour.
 *
 * Structural sibling of
 * tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts: policy
 * cases over `vi.fn()` readers, plus explicit "re-reads on every call" cases
 * for BOTH inputs. The interlock's own branches are pinned separately in
 * tests/unit/services/kg/privacy/consentInterlock.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import { createGmailConsentGate } from '../../../../../src/plugins/gmail/services/gmailConsentGate';
import { CONSENT_BACKFILL_SEAL_KEY } from '../../../../../src/services/kg/privacy/consentInterlock';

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
  return createGmailConsentGate({
    consentService: { getConsent: options.getConsent } as any,
    settingsService: { getSetting: options.getSetting },
  });
}

describe('createGmailConsentGate — allow / refuse routing', () => {
  it('refuses with CONSENT_REQUIRED when sealed and consent is absent (AC2)', async () => {
    const gate = makeGate({
      getConsent: consentReader(ABSENT),
      getSetting: sealReader(true),
    });

    await expect(gate()).resolves.toEqual({
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Gmail is missing or has been withdrawn',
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
    expect(getConsent).toHaveBeenCalledWith('gmail');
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

describe('createGmailConsentGate — unreadable store fails CLOSED (AC5)', () => {
  it('maps a failed consent read to CONSENT_UNAVAILABLE, not CONSENT_REQUIRED', async () => {
    const gate = makeGate({
      getConsent: vi
        .fn()
        .mockResolvedValue({ success: false, error: 'db down' }),
      getSetting: sealReader(true),
    });

    await expect(gate()).resolves.toEqual({
      code: 'CONSENT_UNAVAILABLE',
      error: 'Could not verify consent for Gmail',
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
    { success: true, data: 1 },
    { success: true, data: undefined },
    { success: true, data: {} },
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

  it.each([
    {},
    { granted: 'true', revoked_at: null },
    { granted: 1, revoked_at: null },
    { granted: null, revoked_at: null },
    { granted_at: null, revoked_at: null },
  ])(
    'maps a record whose granted is not a boolean (%j) to CONSENT_UNAVAILABLE on both seal branches (retro item 23)',
    async (data) => {
      // Never "declined" on a sealed store, never absence-allows unsealed.
      for (const sealed of [true, false]) {
        const gate = makeGate({
          getConsent: consentReader(data),
          getSetting: sealReader(sealed),
        });

        await expect(gate()).resolves.toEqual({
          code: 'CONSENT_UNAVAILABLE',
          error: 'Could not verify consent for Gmail',
        });
      }
    }
  );
});

describe('createGmailConsentGate — never caches (AC8)', () => {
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
    // and runs after the Gmail plugin has loaded, so a session that starts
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

  // Epic 62 retro item 23 — the re-check goes through the same strict seal
  // decoder as the first read. Reading a malformed re-check as "unsealed"
  // would fall through to the absence-allows branch.
  it.each([{ success: true, data: 'true' }, { success: false }])(
    'refuses with CONSENT_UNAVAILABLE when an unsealed absence re-checks to a malformed seal %j',
    async (recheck) => {
      const getSetting = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: null })
        .mockResolvedValueOnce(recheck);
      const gate = makeGate({ getConsent: consentReader(ABSENT), getSetting });

      await expect(gate()).resolves.toEqual({
        code: 'CONSENT_UNAVAILABLE',
        error: 'Could not verify consent for Gmail',
      });
      expect(getSetting).toHaveBeenCalledTimes(2);
    }
  );
});
