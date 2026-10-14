// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Unit tests — Story 62.4's `mac_contacts` consent gate on
 * `AppleContactsSyncService` (main-process enforcement).
 *
 * The test composition root injects a `ConsentService` built over a fake
 * entity service whose `queryEntities` returns controllable Consent entities —
 * the real `ConsentService.getConsent` read path runs, only the storage seam
 * is faked. The service itself constructs nothing (ADR-011): it receives the
 * consent port as its 7th constructor argument, exactly as
 * `AppleContactsPlugin.onLoad` passes `ctx.consentService`.
 *
 * The settings fake SWITCHES ON THE KEY. It must: the Story 62.1 backfill
 * seal (`privacy.consentBackfill.v1`) and `macContacts.writeBackEnabled` are
 * two independent axes of the AC6 table, and a fixture that returns one value
 * for every key collapses them into a single boolean — which would pass
 * against an implementation that never reads the seal at all.
 *
 * Pinned semantics:
 * - an explicitly revoked consent refuses on BOTH seal branches, with
 *   `code: 'CONSENT_REQUIRED'` and a clean ServiceResult (never a throw);
 * - an ABSENT record refuses on a SEALED store and allows on an unsealed one;
 * - an unreadable consent store or seal refuses with `CONSENT_UNAVAILABLE` —
 *   a distinct code and a distinct message, because an unread store must
 *   never be reported as a decision the user made;
 * - an unwired consent/settings port refuses with `CONSENT_UNAVAILABLE`;
 * - both inputs are read at CALL time (a re-grant, or a mid-session seal
 *   flip, binds on the very next call).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { AppleContactsSyncService } from '../../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import { AppleContactsConnector } from '../../../../../src/plugins/apple-contacts/connector/AppleContactsConnector';
import { ConsentService } from '../../../../../src/services/kg/privacy/ConsentService';
import { PRIVACY_CONSENT_REVOKED_ERROR } from '../../../../../src/plugins/apple-contacts/services/AppleContactsWriteBack';
import { PRIVACY_CONSENT_UNAVAILABLE_ERROR } from '../../../../../src/plugins/apple-contacts/services/appleConsentGate';
import { CONSENT_BACKFILL_SEAL_KEY } from '../../../../../src/services/kg/privacy/consentInterlock';
import { MockPlatformChecker } from '../../../../../src/utils/PlatformChecker';

const PRIVACY_ERROR = 'Privacy consent for mac_contacts has been revoked';
const UNAVAILABLE_ERROR = 'Privacy consent for mac_contacts could not be read';
const WRITE_BACK_KEY = 'macContacts.writeBackEnabled';

/** Persisted Consent entity rows the fake entity service serves. */
type ConsentRow = {
  granted: boolean;
  granted_at: string | null;
  revoked_at: string | null;
};

interface Harness {
  service: AppleContactsSyncService;
  setConsent: (row: ConsentRow | null) => void;
  failConsentReads: () => void;
  setSealed: (sealed: boolean) => void;
  setWriteBackEnabled: (enabled: boolean) => void;
  failSettingsReads: () => void;
  getSetting: ReturnType<typeof vi.fn>;
  queryEntities: ReturnType<typeof vi.fn>;
  getEntity: ReturnType<typeof vi.fn>;
  dequeue: ReturnType<typeof vi.fn>;
}

function makeService(
  options: {
    sealed?: boolean;
    writeBackEnabled?: boolean;
    /** AC14: omit the port entirely to prove an unwired dependency refuses. */
    withConsentService?: boolean;
    withSettingsService?: boolean;
  } = {}
): Harness {
  const {
    sealed: initialSealed = true,
    writeBackEnabled: initialWriteBack = true,
    withConsentService = true,
    withSettingsService = true,
  } = options;

  let consentRow: ConsentRow | null = null;
  let failReads = false;
  let sealed = initialSealed;
  let writeBackEnabled = initialWriteBack;
  let failSettings = false;

  const queryEntities = vi.fn().mockImplementation(async (query: any) => {
    if (failReads) {
      throw new Error('consent store unavailable');
    }
    if (query?.type !== 'Consent') {
      return { success: true, data: { entities: [] } };
    }
    const entities = consentRow
      ? [
          {
            id: 'consent-mac-contacts',
            type: 'Consent',
            name: 'mac_contacts consent',
            properties: {
              integration_type: 'mac_contacts',
              granted: consentRow.granted,
              scopes: consentRow.granted
                ? ['read_contacts', 'write_contacts']
                : [],
              granted_at: consentRow.granted_at,
              revoked_at: consentRow.revoked_at,
            },
          },
        ]
      : [];
    return { success: true, data: { entities } };
  });
  const getEntity = vi.fn();

  const entityService = { queryEntities, getEntity } as any;
  const db = {} as any;

  const service = new AppleContactsSyncService(
    db,
    entityService,
    {} as any, // relationshipService — not reached behind the gate
    {} as any, // searchService — not reached behind the gate
    {} as any, // transactionManager — not reached behind the gate
    new MockPlatformChecker('darwin'),
    withConsentService
      ? new ConsentService(db, entityService)
      : (undefined as any)
  );

  // AC11: switches on the KEY. The seal and the write-back toggle are
  // independently settable, so AC6's rows 2, 3 and 4 are distinguishable.
  const getSetting = vi.fn().mockImplementation(async (key: string) => {
    if (failSettings) {
      return { success: false, error: 'settings store unavailable' };
    }
    if (key === CONSENT_BACKFILL_SEAL_KEY) {
      return { success: true, data: sealed ? true : null };
    }
    if (key === WRITE_BACK_KEY) {
      return { success: true, data: writeBackEnabled };
    }
    return { success: true, data: null };
  });
  if (withSettingsService) {
    service.setSettingsService({
      getSetting,
      setSetting: vi.fn().mockResolvedValue({ success: true }),
    } as any);
  }

  const dequeue = vi.fn().mockResolvedValue([]);
  service.setWriteBackRepo({
    dequeue,
    markCompleted: vi.fn(),
    markFailed: vi.fn(),
    getQueueStats: vi.fn(),
  } as any);

  return {
    service,
    setConsent: (row) => {
      consentRow = row;
    },
    failConsentReads: () => {
      failReads = true;
    },
    setSealed: (value) => {
      sealed = value;
    },
    setWriteBackEnabled: (value) => {
      writeBackEnabled = value;
    },
    failSettingsReads: () => {
      failSettings = true;
    },
    getSetting,
    queryEntities,
    getEntity,
    dequeue,
  };
}

const REVOKED: ConsentRow = {
  granted: false,
  granted_at: '2026-08-01T00:00:00.000Z',
  revoked_at: '2026-08-02T00:00:00.000Z',
};
const GRANTED: ConsentRow = {
  granted: true,
  granted_at: '2026-08-01T00:00:00.000Z',
  revoked_at: null,
};

const DRAINED_EMPTY = {
  success: true,
  data: { processed: 0, succeeded: 0, failed: 0 },
};

describe('AppleContactsSyncService — Story 62.4 mac_contacts consent gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exports the two distinct rejection messages the integration pins assert on', () => {
    expect(PRIVACY_CONSENT_REVOKED_ERROR).toBe(PRIVACY_ERROR);
    expect(PRIVACY_CONSENT_UNAVAILABLE_ERROR).toBe(UNAVAILABLE_ERROR);
    expect(PRIVACY_CONSENT_REVOKED_ERROR).not.toBe(
      PRIVACY_CONSENT_UNAVAILABLE_ERROR
    );
  });

  describe('checkMacContactsConsent()', () => {
    it('refuses an explicit revocation on BOTH seal branches (AC5)', async () => {
      const { service, setConsent, setSealed } = makeService();
      setConsent(REVOKED);

      expect(await service.checkMacContactsConsent()).toBe('CONSENT_REQUIRED');
      setSealed(false);
      expect(await service.checkMacContactsConsent()).toBe('CONSENT_REQUIRED');
    });

    it('allows a granted record on both seal branches', async () => {
      const { service, setConsent, setSealed } = makeService();
      setConsent(GRANTED);

      expect(await service.checkMacContactsConsent()).toBe('allow');
      setSealed(false);
      expect(await service.checkMacContactsConsent()).toBe('allow');
    });

    it('refuses a NEVER-granted consent on a SEALED store, and allows it unsealed (AC4)', async () => {
      // INVERTED (`AppleContactsSyncService.consentGate.test.ts:147-148`,
      // which asserted `setConsent(null)` → not revoked). Once the backfill
      // has sealed, every legacy install has been grandfathered, so an absent
      // record is genuinely absent.
      const { service, setConsent, setSealed } = makeService();
      setConsent(null);

      expect(await service.checkMacContactsConsent()).toBe('CONSENT_REQUIRED');

      setSealed(false);
      expect(await service.checkMacContactsConsent()).toBe('allow');
    });

    it('maps an unreadable consent store to CONSENT_UNAVAILABLE, not to allow', async () => {
      // INVERTED (`…:151-155`, which asserted an unreadable store is NOT a
      // revocation — i.e. it silently allowed).
      const { service, failConsentReads } = makeService();
      failConsentReads();
      await expect(service.checkMacContactsConsent()).resolves.toBe(
        'CONSENT_UNAVAILABLE'
      );
    });

    it('maps an unreadable SEAL (a resolved success:false) to CONSENT_UNAVAILABLE (AC11)', async () => {
      const { service, setConsent, failSettingsReads } = makeService();
      setConsent(GRANTED);
      failSettingsReads();
      await expect(service.checkMacContactsConsent()).resolves.toBe(
        'CONSENT_UNAVAILABLE'
      );
    });

    it('refuses with CONSENT_UNAVAILABLE when the consent port is not wired (AC14)', async () => {
      const { service } = makeService({ withConsentService: false });
      await expect(service.checkMacContactsConsent()).resolves.toBe(
        'CONSENT_UNAVAILABLE'
      );
    });

    it('refuses with CONSENT_UNAVAILABLE when the settings port is not wired (AC14)', async () => {
      // An unwired settings service is a WIRING bug, not "the store is
      // unsealed" — mapping it to allow would be the fail-open this closes.
      const { service, setConsent } = makeService({
        withSettingsService: false,
      });
      setConsent(GRANTED);
      await expect(service.checkMacContactsConsent()).resolves.toBe(
        'CONSENT_UNAVAILABLE'
      );
    });

    it('reads the seal under the interlock-owned key, never a local literal', async () => {
      const { service, setConsent, getSetting } = makeService();
      setConsent(GRANTED);

      await service.checkMacContactsConsent();

      expect(getSetting).toHaveBeenCalledWith(CONSENT_BACKFILL_SEAL_KEY);
    });
  });

  describe('gated entrypoints carry the code (AC3, AC9)', () => {
    it('processWriteBackQueue: rejected before any dequeue when revoked', async () => {
      const { service, setConsent, dequeue } = makeService();
      setConsent(REVOKED);

      const result = await service.processWriteBackQueue();

      expect(result).toEqual({
        success: false,
        error: PRIVACY_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(dequeue).not.toHaveBeenCalled();
    });

    it('syncContactToApple: rejected before any entity access when revoked', async () => {
      const { service, setConsent, getEntity } = makeService();
      setConsent(REVOKED);

      const result = await service.syncContactToApple('contact-1');

      expect(result).toEqual({
        success: false,
        error: PRIVACY_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(getEntity).not.toHaveBeenCalled();
    });

    it('syncFromApple and syncToApple: same gate on the import/sync entrypoints', async () => {
      const { service, setConsent, getEntity } = makeService();
      setConsent(REVOKED);

      expect(await service.syncFromApple({})).toEqual({
        success: false,
        error: PRIVACY_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(await service.syncToApple('contact-1')).toEqual({
        success: false,
        error: PRIVACY_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(getEntity).not.toHaveBeenCalled();
    });

    it('an unreadable store refuses with the OTHER code and the OTHER message', async () => {
      const { service, failConsentReads, dequeue, getEntity } = makeService();
      failConsentReads();

      const expected = {
        success: false,
        error: UNAVAILABLE_ERROR,
        code: 'CONSENT_UNAVAILABLE',
      };
      expect(await service.syncFromApple({})).toEqual(expected);
      expect(await service.syncToApple('contact-1')).toEqual(expected);
      expect(await service.syncContactToApple('contact-1')).toEqual(expected);
      expect(await service.processWriteBackQueue()).toEqual(expected);
      expect(dequeue).not.toHaveBeenCalled();
      expect(getEntity).not.toHaveBeenCalled();
    });

    it('a SEALED store with no record blocks the drain (AC4)', async () => {
      // INVERTED (`…:209-220`: "a NEVER-granted consent does not block the
      // drain"). It blocks now — that is the whole point of the story.
      const { service, setConsent, dequeue } = makeService({ sealed: true });
      setConsent(null);

      const result = await service.processWriteBackQueue();

      expect(result).toEqual({
        success: false,
        error: PRIVACY_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(dequeue).not.toHaveBeenCalled();
    });

    it('an UNSEALED store with no record still drains (the backfill has not run yet)', async () => {
      const { service, setConsent, dequeue } = makeService({ sealed: false });
      setConsent(null);

      expect(await service.processWriteBackQueue()).toEqual(DRAINED_EMPTY);
      expect(dequeue).toHaveBeenCalledTimes(1);
    });

    it('a failed consent read blocks the drain with CONSENT_UNAVAILABLE', async () => {
      // INVERTED (`…:222-233`: "a failed consent read does not block the
      // drain"). It blocks, and with a code that is NOT 'CONSENT_REQUIRED'.
      const { service, failConsentReads, dequeue } = makeService();
      failConsentReads();

      const result = await service.processWriteBackQueue();

      expect(result).toEqual({
        success: false,
        error: UNAVAILABLE_ERROR,
        code: 'CONSENT_UNAVAILABLE',
      });
      expect(dequeue).not.toHaveBeenCalled();
    });
  });

  // Epic 62 retro item 25 — the connector:sync path. The REAL service refuses
  // and the REAL connector wraps it, so this pins the production chain the
  // retro found broken: fetchData used to rebuild the failure from `error`
  // alone and drop the code (Gmail's matching pin:
  // GmailService.consentGate.test.ts, "GmailConnector.fetchData").
  describe('AppleContactsConnector.fetchData — the refusal code survives', () => {
    it('carries CONSENT_REQUIRED and its message for an explicit revocation', async () => {
      const { service, setConsent } = makeService();
      setConsent(REVOKED);

      const result = await new AppleContactsConnector(service).fetchData({
        integrationId: 'apple-integration',
      });

      expect(result).toEqual({
        success: false,
        error: PRIVACY_ERROR,
        code: 'CONSENT_REQUIRED',
      });
    });

    it('carries CONSENT_UNAVAILABLE and the OTHER message for an unreadable store', async () => {
      const { service, failConsentReads } = makeService();
      failConsentReads();

      const result = await new AppleContactsConnector(service).fetchData({
        integrationId: 'apple-integration',
      });

      expect(result).toEqual({
        success: false,
        error: UNAVAILABLE_ERROR,
        code: 'CONSENT_UNAVAILABLE',
      });
    });
  });

  describe('AC6 — the four-combination write-back table', () => {
    it('row 1: granted + writeBackEnabled true → the drain proceeds to dequeue', async () => {
      const { service, setConsent, dequeue } = makeService({
        writeBackEnabled: true,
      });
      setConsent(GRANTED);

      expect(await service.processWriteBackQueue()).toEqual(DRAINED_EMPTY);
      expect(dequeue).toHaveBeenCalledTimes(1);
    });

    it('row 2: granted + writeBackEnabled false → write-back error, NO consent code', async () => {
      const { service, setConsent, dequeue } = makeService({
        writeBackEnabled: false,
      });
      setConsent(GRANTED);

      const drain = await service.processWriteBackQueue();
      expect(drain).toEqual({
        success: false,
        error: 'Write-back is not enabled',
      });
      expect(drain).not.toHaveProperty('code');
      expect(await service.syncContactToApple('contact-1')).toEqual({
        success: false,
        error: 'Write-back is not enabled',
      });
      expect(dequeue).not.toHaveBeenCalled();
    });

    it('row 2 (FR33): disabling write-back does NOT disable the read direction', async () => {
      const { service, setConsent } = makeService({ writeBackEnabled: false });
      setConsent(GRANTED);

      // syncFromApple gets past the gate — it fails later, on the macOS
      // bridge, which is a different refusal entirely.
      const read = await service.syncFromApple({});
      expect(read.error).not.toBe('Write-back is not enabled');
      expect(read.error).not.toBe(PRIVACY_ERROR);
      expect(read.code).toBeUndefined();
    });

    it('row 3: consent refuses + writeBackEnabled true → CONSENT_REQUIRED', async () => {
      for (const row of [null, REVOKED]) {
        const { service, setConsent, dequeue } = makeService({
          sealed: true,
          writeBackEnabled: true,
        });
        setConsent(row);

        expect(await service.processWriteBackQueue()).toEqual({
          success: false,
          error: PRIVACY_ERROR,
          code: 'CONSENT_REQUIRED',
        });
        expect(await service.syncContactToApple('contact-1')).toEqual({
          success: false,
          error: PRIVACY_ERROR,
          code: 'CONSENT_REQUIRED',
        });
        expect(dequeue).not.toHaveBeenCalled();
      }
    });

    it('row 4: consent refuses + writeBackEnabled false → the write-back error wins (checked first)', async () => {
      // The trap row. Asserting only `success === false` here proves nothing:
      // the write-back flag alone already produces that. The refusal IDENTITY
      // is what pins the ordering.
      for (const row of [null, REVOKED]) {
        const { service, setConsent, dequeue } = makeService({
          sealed: true,
          writeBackEnabled: false,
        });
        setConsent(row);

        const drain = await service.processWriteBackQueue();
        expect(drain).toEqual({
          success: false,
          error: 'Write-back is not enabled',
        });
        expect(drain).not.toHaveProperty('code');
        expect(await service.syncContactToApple('contact-1')).toEqual({
          success: false,
          error: 'Write-back is not enabled',
        });
        expect(dequeue).not.toHaveBeenCalled();
      }
    });
  });

  describe('AC8 — uncached on BOTH inputs, on one instance', () => {
    it('consults consent at CALL time: a re-grant lets the very next drain proceed on the intact queue', async () => {
      const { service, setConsent, dequeue } = makeService();

      setConsent(REVOKED);
      const rejected = await service.processWriteBackQueue();
      expect(rejected).toEqual({
        success: false,
        error: PRIVACY_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(dequeue).not.toHaveBeenCalled();

      setConsent(GRANTED);
      expect(await service.processWriteBackQueue()).toEqual(DRAINED_EMPTY);
      expect(dequeue).toHaveBeenCalledTimes(1);
    });

    it('consults the SEAL at call time: flipping it absent → present refuses the second call', async () => {
      // The case that kills a seal cached at construction: consent is absent
      // throughout and the SAME instance answers differently.
      const { service, setConsent, setSealed } = makeService({ sealed: false });
      setConsent(null);

      expect(await service.syncFromApple({})).not.toMatchObject({
        code: 'CONSENT_REQUIRED',
      });

      setSealed(true);
      expect(await service.syncFromApple({})).toEqual({
        success: false,
        error: PRIVACY_ERROR,
        code: 'CONSENT_REQUIRED',
      });
    });
  });
});
