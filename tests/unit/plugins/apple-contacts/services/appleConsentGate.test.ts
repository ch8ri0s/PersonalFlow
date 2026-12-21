// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the Apple consent gate + sync-health helpers.
 *
 * The gate's END-TO-END enforcement (seal + absent record → refuse, revoke →
 * write-back queue refuses, re-grant → resumes) is pinned by
 * tests/integration/plugins/consent-revoke-gate.test.ts against real
 * services. These tests pin the POLICY ROUTING and the two read failures,
 * which is the part that must not drift.
 *
 * Story 62.4 INVERTED this file's central claim. It used to assert that
 * "absent consent is not a revocation", to protect pre-Story-6-4 installs
 * from a silently bricked sync. The Story 62.1 backfill seal is what made
 * that argument obsolete: once the store is sealed every legacy install has
 * been grandfathered, so an absent record is genuinely absent and refuses.
 * On an UNSEALED store absence still allows — the backfill is fire-and-forget
 * and runs after handler registration, so "we do not know yet" is a real
 * state. The four-branch classification itself now lives in
 * `src/services/kg/privacy/consentInterlock.ts` and is covered by
 * `tests/unit/services/kg/privacy/consentInterlock.test.ts`.
 */
import { describe, it, expect, vi } from 'vitest';

// The routing assertion (AC1) needs `classifyConsentAccess` to be
// substitutable. The spy DELEGATES to the real implementation by default, so
// every other case in this file still exercises the genuine policy; the
// routing tests override it with `mockReturnValueOnce`.
vi.mock(
  '../../../../../src/services/kg/privacy/consentInterlock',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../../../src/services/kg/privacy/consentInterlock')
      >();
    return {
      ...actual,
      classifyConsentAccess: vi.fn(actual.classifyConsentAccess),
    };
  }
);

import {
  evaluateMacContactsConsent,
  readConsentSeal,
  ConsentSealUnreadableError,
  PRIVACY_CONSENT_UNAVAILABLE_ERROR,
} from '../../../../../src/plugins/apple-contacts/services/appleConsentGate';
import { getAppleSyncHealth } from '../../../../../src/plugins/apple-contacts/services/appleSyncHealth';
import {
  classifyConsentAccess,
  CONSENT_BACKFILL_SEAL_KEY,
} from '../../../../../src/services/kg/privacy/consentInterlock';

const REVOKED = { granted: false, revoked_at: '2026-08-10T00:00:00Z' };
const GRANTED = { granted: true, revoked_at: null };
/** What `getConsent` SYNTHESISES when no Consent entity exists. */
const ABSENT = {
  integration_type: 'mac_contacts',
  granted: false,
  scopes: [],
  granted_at: null,
  revoked_at: null,
  source: 'user_granted',
};

/** A consent port resolving one fixed `getConsent` result. */
function consentPort(result: unknown) {
  return { getConsent: vi.fn().mockResolvedValue(result) };
}

const sealed = () => Promise.resolve(true);
const unsealed = () => Promise.resolve(false);

describe('evaluateMacContactsConsent — seal-dependent branches', () => {
  it('refuses an ABSENT consent record when the store is SEALED, and allows it when unsealed', async () => {
    // INVERTED (was: "absent record → not revoked", appleConsentGate.test.ts
    // :30-35). The seal is what makes refusing absence safe. Absence arrives
    // as `getConsent`'s synthesised record; a null/undefined payload is
    // malformed, not absent (retro item 23 — see the fail-closed block).
    const port = consentPort({ success: true, data: ABSENT });
    await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
      'CONSENT_REQUIRED'
    );
    await expect(evaluateMacContactsConsent(port, unsealed)).resolves.toBe(
      'allow'
    );
  });

  it('gives granted:false WITHOUT a revoked_at stamp the same seal-dependent treatment', async () => {
    // INVERTED (was: "granted:false, revoked_at:null → not revoked", :37-40).
    // `getConsent` SYNTHESISES exactly this shape when no entity exists, so
    // it is the same "absence" branch of the interlock, not a third state.
    for (const record of [
      { granted: false, revoked_at: null },
      { granted: false },
    ]) {
      const port = consentPort({ success: true, data: record });
      await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
        'CONSENT_REQUIRED'
      );
      await expect(evaluateMacContactsConsent(port, unsealed)).resolves.toBe(
        'allow'
      );
    }
  });

  it('refuses an EXPLICIT revocation on BOTH seal branches (AC5)', async () => {
    // CONVERTED (was `resolves.toBe(true)`, :44-51). This is the one verdict
    // the inversion does not change — asserted explicitly so it cannot be
    // quietly carried off with the rest.
    const port = consentPort({ success: true, data: REVOKED });

    await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
      'CONSENT_REQUIRED'
    );
    await expect(evaluateMacContactsConsent(port, unsealed)).resolves.toBe(
      'CONSENT_REQUIRED'
    );
    expect(port.getConsent).toHaveBeenCalledWith('mac_contacts');
  });

  it('allows a granted record on both seal branches', async () => {
    const port = consentPort({ success: true, data: GRANTED });

    await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
      'allow'
    );
    await expect(evaluateMacContactsConsent(port, unsealed)).resolves.toBe(
      'allow'
    );
  });
});

describe('evaluateMacContactsConsent — unreadable inputs fail CLOSED', () => {
  it('maps an unreadable consent store to CONSENT_UNAVAILABLE, never to allow', async () => {
    // INVERTED (was: "unreadable store → not revoked", :53-58). The old
    // behaviour silently allowed every Apple entrypoint whenever the consent
    // store was down.
    const port = consentPort({ success: false, error: 'db down' });
    await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
      'CONSENT_UNAVAILABLE'
    );
    await expect(evaluateMacContactsConsent(port, unsealed)).resolves.toBe(
      'CONSENT_UNAVAILABLE'
    );
  });

  it('maps a THROWN consent read to CONSENT_UNAVAILABLE', async () => {
    const port = {
      getConsent: vi.fn().mockRejectedValue(new Error('store exploded')),
    };
    await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
      'CONSENT_UNAVAILABLE'
    );
  });

  it.each([
    undefined,
    null,
    'not-a-consent-record',
    {},
    { granted: 'true', revoked_at: null },
    { granted: 1, revoked_at: null },
    { granted: null, revoked_at: null },
  ])(
    'maps a successful malformed consent payload %j to CONSENT_UNAVAILABLE on both seal branches (retro item 23)',
    async (data) => {
      // Classifying it would read as "declined" when sealed and as
      // absence-allows when unsealed — both wrong for an unreadable record.
      vi.mocked(classifyConsentAccess).mockClear();
      const port = consentPort({ success: true, data });
      await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
        'CONSENT_UNAVAILABLE'
      );
      await expect(evaluateMacContactsConsent(port, unsealed)).resolves.toBe(
        'CONSENT_UNAVAILABLE'
      );
      expect(classifyConsentAccess).not.toHaveBeenCalled();
    }
  );

  it.each(['true', 1, undefined, {}])(
    'maps a malformed SEAL payload %j to CONSENT_UNAVAILABLE through readConsentSeal (retro item 23)',
    async (data) => {
      const port = consentPort({ success: true, data: GRANTED });
      const settingsPort = {
        getSetting: vi.fn().mockResolvedValue({ success: true, data }),
      };

      await expect(
        evaluateMacContactsConsent(port, () => readConsentSeal(settingsPort))
      ).resolves.toBe('CONSENT_UNAVAILABLE');
      expect(port.getConsent).not.toHaveBeenCalled();
    }
  );

  it('maps an unreadable SEAL to CONSENT_UNAVAILABLE without consulting consent', async () => {
    const port = consentPort({ success: true, data: GRANTED });
    const isSealed = vi
      .fn()
      .mockRejectedValue(new ConsentSealUnreadableError());

    await expect(evaluateMacContactsConsent(port, isSealed)).resolves.toBe(
      'CONSENT_UNAVAILABLE'
    );
    expect(port.getConsent).not.toHaveBeenCalled();
  });

  it('exports a message distinct from the CONSENT_REQUIRED one', async () => {
    expect(PRIVACY_CONSENT_UNAVAILABLE_ERROR).toBe(
      'Privacy consent for mac_contacts could not be read'
    );
    const { PRIVACY_CONSENT_REQUIRED_ERROR } =
      await import('../../../../../src/plugins/apple-contacts/services/AppleContactsWriteBack');
    expect(PRIVACY_CONSENT_UNAVAILABLE_ERROR).not.toBe(
      PRIVACY_CONSENT_REQUIRED_ERROR
    );
  });
});

describe('readConsentSeal', () => {
  const settings = (result: unknown) => ({
    getSetting: vi.fn().mockResolvedValue(result),
  });

  it('reads the seal under the interlock-owned key', async () => {
    const port = settings({ success: true, data: true });
    await expect(readConsentSeal(port)).resolves.toBe(true);
    expect(port.getSetting).toHaveBeenCalledWith(CONSENT_BACKFILL_SEAL_KEY);
    expect(CONSENT_BACKFILL_SEAL_KEY).toBe('privacy.consentBackfill.v1');
  });

  it('treats only a clean null/false payload as genuinely UNSEALED', async () => {
    for (const data of [null, false]) {
      await expect(
        readConsentSeal(settings({ success: true, data }))
      ).resolves.toBe(false);
    }
  });

  it.each(['true', 1, undefined, {}])(
    'treats a malformed successful payload %j as UNREADABLE, not unsealed (retro item 23)',
    async (data) => {
      // INVERTED (was: "a clean non-true payload is genuinely UNSEALED" for
      // 'true'/1/undefined). Reading malformed as unsealed opened the
      // absence-allows branch for every Apple entrypoint.
      await expect(
        readConsentSeal(settings({ success: true, data }))
      ).rejects.toBeInstanceOf(ConsentSealUnreadableError);
    }
  );

  it('treats a RESOLVED { success: false } as unreadable, not unsealed (AC11)', async () => {
    // The discriminator is the `success` flag, not throw-vs-resolve:
    // `AppSettingsService.getSetting` wraps its body in `safeExecute` and
    // never throws, so a reader that only refuses on a throw has a DEAD
    // failure branch and a broken settings store ungates the whole session.
    await expect(
      readConsentSeal(settings({ success: false, error: 'settings down' }))
    ).rejects.toBeInstanceOf(ConsentSealUnreadableError);
    await expect(readConsentSeal(settings(null))).rejects.toBeInstanceOf(
      ConsentSealUnreadableError
    );
  });
});

describe('evaluateMacContactsConsent — never caches either input (AC8)', () => {
  it('re-reads the CONSENT record on every call', async () => {
    const getConsent = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: GRANTED })
      .mockResolvedValueOnce({ success: true, data: REVOKED });
    const port = { getConsent };

    await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
      'allow'
    );
    await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
      'CONSENT_REQUIRED'
    );
    expect(getConsent).toHaveBeenCalledTimes(2);
  });

  it('re-reads the SEAL on every call — a mid-session seal flips the verdict', async () => {
    // Kills an implementation that reads consent every call but caches the
    // seal at construction: it would pass every other case here while being
    // ungated for an entire session. The unsealed absence reads the seal
    // twice (first read + the re-check before allowing it), so 3 in all.
    const port = consentPort({ success: true, data: ABSENT });
    const isSealed = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await expect(evaluateMacContactsConsent(port, isSealed)).resolves.toBe(
      'allow'
    );
    await expect(evaluateMacContactsConsent(port, isSealed)).resolves.toBe(
      'CONSENT_REQUIRED'
    );
    expect(isSealed).toHaveBeenCalledTimes(3);
  });
});

describe('evaluateMacContactsConsent — re-checks the seal before an unsealed allow (retro item 24)', () => {
  // Mirrors gmailConsentGate: the startup backfill is fire-and-forget, so it
  // can seal the store between the seal read and the consent read. Without
  // the re-check an absent record still gets "allow" from the stale
  // unsealed read.
  it('refuses an unsealed absence when the seal lands between the reads', async () => {
    const port = consentPort({ success: true, data: ABSENT });
    const isSealed = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await expect(evaluateMacContactsConsent(port, isSealed)).resolves.toBe(
      'CONSENT_REQUIRED'
    );
    expect(isSealed).toHaveBeenCalledTimes(2);
    expect(port.getConsent).toHaveBeenCalledTimes(1);
  });

  it('re-checks only AFTER the consent read', async () => {
    // A second seal read placed before `getConsent` would not close the
    // window between the two reads.
    const order: string[] = [];
    const port = {
      getConsent: vi.fn().mockImplementation(async () => {
        order.push('consent');
        return { success: true, data: ABSENT };
      }),
    };
    const isSealed = vi.fn(async () => {
      order.push('seal');
      return false;
    });

    await expect(evaluateMacContactsConsent(port, isSealed)).resolves.toBe(
      'allow'
    );
    expect(order).toEqual(['seal', 'consent', 'seal']);
  });

  it('maps a re-check that throws to CONSENT_UNAVAILABLE', async () => {
    const port = consentPort({ success: true, data: ABSENT });
    const isSealed = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new ConsentSealUnreadableError());

    await expect(evaluateMacContactsConsent(port, isSealed)).resolves.toBe(
      'CONSENT_UNAVAILABLE'
    );
    expect(isSealed).toHaveBeenCalledTimes(2);
  });

  it.each([{ success: true, data: 'true' }, { success: false }])(
    'maps a malformed re-check %j to CONSENT_UNAVAILABLE through readConsentSeal',
    async (recheck) => {
      // The re-check decodes through the same strict reader as the first
      // read: a malformed payload must not read as "still unsealed".
      const port = consentPort({ success: true, data: ABSENT });
      const settingsPort = {
        getSetting: vi
          .fn()
          .mockResolvedValueOnce({ success: true, data: null })
          .mockResolvedValueOnce(recheck),
      };

      await expect(
        evaluateMacContactsConsent(port, () => readConsentSeal(settingsPort))
      ).resolves.toBe('CONSENT_UNAVAILABLE');
      expect(settingsPort.getSetting).toHaveBeenCalledTimes(2);
    }
  );

  it('allows a granted record on an unsealed store with ONE seal read', async () => {
    // A grant allows on both seal branches, so the re-check could not change
    // the verdict and must not cost a second read.
    const port = consentPort({ success: true, data: GRANTED });
    const isSealed = vi.fn().mockResolvedValue(false);

    await expect(evaluateMacContactsConsent(port, isSealed)).resolves.toBe(
      'allow'
    );
    expect(isSealed).toHaveBeenCalledTimes(1);
  });

  it('does not re-check a sealed store or an unsealed refusal', async () => {
    const sealedRead = vi.fn().mockResolvedValue(true);
    await expect(
      evaluateMacContactsConsent(
        consentPort({ success: true, data: GRANTED }),
        sealedRead
      )
    ).resolves.toBe('allow');
    expect(sealedRead).toHaveBeenCalledTimes(1);

    const unsealedRead = vi.fn().mockResolvedValue(false);
    await expect(
      evaluateMacContactsConsent(
        consentPort({ success: true, data: REVOKED }),
        unsealedRead
      )
    ).resolves.toBe('CONSENT_REQUIRED');
    expect(unsealedRead).toHaveBeenCalledTimes(1);
  });
});

describe('evaluateMacContactsConsent — routes through the shared interlock (AC1)', () => {
  // Asserted by SUBSTITUTION, not by re-enumerating the four branches: a test
  // that restates the table passes just as happily against a copy-pasted
  // predicate living under src/plugins/apple-contacts/**.
  it("returns whatever the interlock returns — 'allow'", async () => {
    vi.mocked(classifyConsentAccess).mockReturnValueOnce('allow');
    const port = consentPort({ success: true, data: REVOKED });

    await expect(evaluateMacContactsConsent(port, sealed)).resolves.toBe(
      'allow'
    );
    expect(classifyConsentAccess).toHaveBeenCalledWith(REVOKED, true);
  });

  it("returns whatever the interlock returns — 'CONSENT_REQUIRED'", async () => {
    vi.mocked(classifyConsentAccess).mockReturnValueOnce('CONSENT_REQUIRED');
    const port = consentPort({ success: true, data: GRANTED });

    await expect(evaluateMacContactsConsent(port, unsealed)).resolves.toBe(
      'CONSENT_REQUIRED'
    );
    expect(classifyConsentAccess).toHaveBeenCalledWith(GRANTED, false);
  });
});

describe('getAppleSyncHealth', () => {
  const deps = (over: Partial<Parameters<typeof getAppleSyncHealth>[0]> = {}) =>
    ({
      loadToken: vi.fn().mockResolvedValue('tok'),
      loadLastSyncCompletedAt: vi
        .fn()
        .mockResolvedValue('2026-08-09T12:00:00Z'),
      countOpenConflicts: vi.fn().mockReturnValue(2),
      countQuarantined: vi.fn().mockReturnValue(1),
      ...over,
    }) as Parameters<typeof getAppleSyncHealth>[0];

  it('reports present token state with conflict and quarantine counts', async () => {
    const res = await getAppleSyncHealth(deps());
    expect(res).toEqual({
      success: true,
      data: {
        last_sync: '2026-08-09T12:00:00Z',
        token_state: 'present',
        pending_conflicts: 2,
        quarantined_count: 1,
      },
    });
  });

  it("reports 'resync-pending' when no token is stored", async () => {
    const res = await getAppleSyncHealth(
      deps({ loadToken: vi.fn().mockResolvedValue(null) })
    );
    expect(res.success).toBe(true);
    expect(res.data?.token_state).toBe('resync-pending');
  });

  it('returns a failed ServiceResult (never throws) when a reader blows up', async () => {
    const res = await getAppleSyncHealth(
      deps({
        loadToken: vi.fn().mockRejectedValue(new Error('token store gone')),
      })
    );
    expect(res.success).toBe(false);
    expect(res.error).toBe('token store gone');
  });
});
