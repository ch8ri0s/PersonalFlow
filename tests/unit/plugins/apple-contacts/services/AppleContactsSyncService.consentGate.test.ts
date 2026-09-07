// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Unit tests — GAP #11 Story 6-4 privacy-consent gate on
 * `AppleContactsSyncService` (main-process enforcement).
 *
 * The test composition root builds `ConsentService` over a fake entity
 * service whose `queryEntities` returns controllable Consent entities — the
 * real `ConsentService.getConsent` read path runs, only the storage seam is
 * faked.
 *
 * Pinned semantics:
 * - an explicitly revoked consent (granted=false + revoked_at) rejects every
 *   Apple-touching entrypoint with a clean ServiceResult (never a throw);
 * - the gate is consulted at CALL time (a re-grant unblocks the next call);
 * - a NEVER-granted consent (no Consent entity — legacy installs driven by
 *   `macContacts.writeBackEnabled` alone) is NOT a revocation;
 * - an unreadable consent store is NOT a revocation (sync scheduling must not
 *   brick on a failed read).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { AppleContactsSyncService } from '../../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import { ConsentService } from '../../../../../src/services/kg/privacy/ConsentService';
import { PRIVACY_CONSENT_REVOKED_ERROR } from '../../../../../src/plugins/apple-contacts/services/AppleContactsWriteBack';
import { MockPlatformChecker } from '../../../../../src/utils/PlatformChecker';

const PRIVACY_ERROR = 'Privacy consent for mac_contacts has been revoked';

/** Persisted Consent entity rows the fake entity service serves. */
type ConsentRow = {
  granted: boolean;
  granted_at: string | null;
  revoked_at: string | null;
};

function makeService(): {
  service: AppleContactsSyncService;
  setConsent: (row: ConsentRow | null) => void;
  failConsentReads: () => void;
  queryEntities: ReturnType<typeof vi.fn>;
  getEntity: ReturnType<typeof vi.fn>;
  dequeue: ReturnType<typeof vi.fn>;
} {
  let consentRow: ConsentRow | null = null;
  let failReads = false;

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
    new ConsentService(db, entityService)
  );

  // Write-back eligibility toggle ON — proves the privacy gate rejects even
  // with a stale `macContacts.writeBackEnabled = true`.
  service.setSettingsService({
    getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
  } as any);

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

describe('AppleContactsSyncService — Story 6-4 privacy-consent gate (GAP #11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exports the rejection message the integration pin asserts on', () => {
    expect(PRIVACY_CONSENT_REVOKED_ERROR).toBe(PRIVACY_ERROR);
  });

  it('isPrivacyConsentRevoked(): true only for an explicit persisted revocation', async () => {
    const { service, setConsent } = makeService();

    setConsent(REVOKED);
    expect(await service.isPrivacyConsentRevoked()).toBe(true);

    setConsent(GRANTED);
    expect(await service.isPrivacyConsentRevoked()).toBe(false);

    setConsent(null); // never granted — legacy install
    expect(await service.isPrivacyConsentRevoked()).toBe(false);
  });

  it('isPrivacyConsentRevoked(): an unreadable consent store is NOT a revocation (no throw, no brick)', async () => {
    const { service, failConsentReads } = makeService();
    failConsentReads();
    await expect(service.isPrivacyConsentRevoked()).resolves.toBe(false);
  });

  it('processWriteBackQueue: rejected with a clean ServiceResult before any dequeue when revoked', async () => {
    const { service, setConsent, dequeue } = makeService();
    setConsent(REVOKED);

    const result = await service.processWriteBackQueue();

    expect(result).toEqual({ success: false, error: PRIVACY_ERROR });
    expect(dequeue).not.toHaveBeenCalled();
  });

  it('syncContactToApple: rejected before any entity access when revoked', async () => {
    const { service, setConsent, getEntity } = makeService();
    setConsent(REVOKED);

    const result = await service.syncContactToApple('contact-1');

    expect(result).toEqual({ success: false, error: PRIVACY_ERROR });
    expect(getEntity).not.toHaveBeenCalled();
  });

  it('syncFromApple and syncToApple: same gate on the import/sync entrypoints', async () => {
    const { service, setConsent, getEntity } = makeService();
    setConsent(REVOKED);

    expect(await service.syncFromApple({})).toEqual({
      success: false,
      error: PRIVACY_ERROR,
    });
    expect(await service.syncToApple('contact-1')).toEqual({
      success: false,
      error: PRIVACY_ERROR,
    });
    expect(getEntity).not.toHaveBeenCalled();
  });

  it('consults consent at CALL time: a re-grant lets the very next drain proceed on the intact queue', async () => {
    const { service, setConsent, dequeue } = makeService();

    setConsent(REVOKED);
    const rejected = await service.processWriteBackQueue();
    expect(rejected).toEqual({ success: false, error: PRIVACY_ERROR });
    expect(dequeue).not.toHaveBeenCalled();

    setConsent(GRANTED);
    const allowed = await service.processWriteBackQueue();
    expect(allowed).toEqual({
      success: true,
      data: { processed: 0, succeeded: 0, failed: 0 },
    });
    expect(dequeue).toHaveBeenCalledTimes(1);
  });

  it('a NEVER-granted consent does not block the drain (legacy writeBackEnabled-only installs)', async () => {
    const { service, setConsent, dequeue } = makeService();
    setConsent(null);

    const result = await service.processWriteBackQueue();

    expect(result).toEqual({
      success: true,
      data: { processed: 0, succeeded: 0, failed: 0 },
    });
    expect(dequeue).toHaveBeenCalledTimes(1);
  });

  it('a failed consent read does not block the drain (revocation gate, not availability gate)', async () => {
    const { service, failConsentReads, dequeue } = makeService();
    failConsentReads();

    const result = await service.processWriteBackQueue();

    expect(result).toEqual({
      success: true,
      data: { processed: 0, succeeded: 0, failed: 0 },
    });
    expect(dequeue).toHaveBeenCalledTimes(1);
  });
});
