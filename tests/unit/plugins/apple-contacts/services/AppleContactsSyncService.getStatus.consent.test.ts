// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.4 FR7 — `getStatus()` must not dump the live macOS address book
 * after `mac_contacts` consent is withdrawn. 62.5 leaves TCC + the
 * connection flag in place, and 62.6 polls this channel to paint the
 * "connected + blocked" card, so the snapshot itself stays reachable.
 * The Apple *read* is `bridge.list()`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockBridge = {
  getStatus: vi.fn(),
  list: vi.fn(),
  enable: vi.fn(),
};

vi.mock(
  '../../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: { getInstance: () => mockBridge },
  })
);

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { AppleContactsSyncService } from '../../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import { ConsentService } from '../../../../../src/services/kg/privacy/ConsentService';
import { CONSENT_BACKFILL_SEAL_KEY } from '../../../../../src/services/kg/privacy/consentInterlock';
import { MockPlatformChecker } from '../../../../../src/utils/PlatformChecker';

const CONNECTION_FLAG_KEY = 'macContacts.connected';

type ConsentState = 'granted' | 'revoked' | 'unreadable';

function consentEntity(granted: boolean) {
  return {
    id: 'consent-mac-contacts',
    type: 'Consent',
    name: 'mac_contacts consent',
    properties: {
      integration_type: 'mac_contacts',
      granted,
      scopes: granted ? ['read_contacts', 'write_contacts'] : [],
      granted_at: '2026-08-01T00:00:00.000Z',
      revoked_at: granted ? null : '2026-08-02T00:00:00.000Z',
    },
  };
}

function makeService(options: {
  granted?: boolean;
  consent?: ConsentState;
  connected?: boolean;
}) {
  // Mutable so a test can withdraw consent mid-session (cache-revoke rows).
  let consent: ConsentState =
    options.consent ?? (options.granted ? 'granted' : 'revoked');
  const setConsent = (next: ConsentState) => {
    consent = next;
  };

  const queryEntities = vi.fn().mockImplementation(async () => {
    if (consent === 'unreadable') {
      throw new Error('consent store unavailable');
    }
    return {
      success: true,
      data: { entities: [consentEntity(consent === 'granted')] },
    };
  });

  const entityService = { queryEntities, getEntity: vi.fn() } as any;
  const db = {
    // Connected so initialize() reaches initializeService (startup reconnect).
    isConnected: () => true,
    prepare: vi.fn().mockReturnValue({
      all: vi.fn().mockReturnValue([]),
      get: vi.fn(),
      run: vi.fn(),
    }),
  } as any;

  const service = new AppleContactsSyncService(
    db,
    entityService,
    {} as any,
    {} as any,
    {} as any,
    new MockPlatformChecker('darwin'),
    new ConsentService(db, entityService)
  );

  const connected = options.connected !== false;
  service.setSettingsService({
    getSetting: vi.fn().mockImplementation(async (key: string) => {
      if (key === CONSENT_BACKFILL_SEAL_KEY) {
        return { success: true, data: true };
      }
      if (key === CONNECTION_FLAG_KEY) {
        return { success: true, data: connected };
      }
      return { success: true, data: null };
    }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
  } as any);

  return { service, setConsent, queryEntities };
}

describe('AppleContactsSyncService.getStatus — consent-gated address-book preview', () => {
  beforeEach(() => {
    mockBridge.list.mockReset();
    mockBridge.getStatus.mockReset();
    mockBridge.enable.mockReset();
    mockBridge.list.mockResolvedValue([
      { first_name: 'Ada', last_name: 'Lovelace' },
      { first_name: 'Alan', last_name: 'Turing' },
    ]);
    mockBridge.getStatus.mockResolvedValue({
      authorized: true,
      supported: true,
      permission: 'authorized',
    });
    mockBridge.enable.mockResolvedValue({
      authorized: true,
      connected: true,
      supported: true,
    });
  });

  it('reports connected after withdrawal but never calls bridge.list()', async () => {
    const { service } = makeService({ granted: false, connected: true });

    const status = await service.getStatus();

    expect(status.success).toBe(true);
    expect(status.data?.connected).toBe(true);
    expect(status.data?.contactCount).toBeUndefined();
    expect(status.data?.sampleNames).toBeUndefined();
    expect(mockBridge.list).not.toHaveBeenCalled();
    // Startup reconnect is gated too: the stored flag no longer reaches
    // bridge.enable() once consent is withdrawn.
    expect(mockBridge.enable).not.toHaveBeenCalled();
  });

  it('dumps sample names when consent is granted and the integration is connected', async () => {
    const { service } = makeService({ granted: true, connected: true });

    const status = await service.getStatus();

    expect(status.success).toBe(true);
    expect(status.data?.connected).toBe(true);
    expect(status.data?.contactCount).toBe(2);
    expect(status.data?.sampleNames).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(mockBridge.list).toHaveBeenCalled();
  });

  describe('startup auto-reconnect gate', () => {
    it('calls bridge.enable() when the flag is set and consent is granted', async () => {
      const { service } = makeService({ consent: 'granted', connected: true });

      await service.initialize();
      await service.getStatus();

      expect(mockBridge.enable).toHaveBeenCalledTimes(1);
    });

    it('skips bridge.enable() when consent is revoked; init still completes and status paints connected', async () => {
      const { service } = makeService({ consent: 'revoked', connected: true });

      await expect(service.initialize()).resolves.toBeUndefined();
      const status = await service.getStatus();

      expect(mockBridge.enable).not.toHaveBeenCalled();
      expect(status.success).toBe(true);
      expect(status.data?.connected).toBe(true);
    });

    it('skips bridge.enable() when the consent store is unreadable', async () => {
      const { service } = makeService({
        consent: 'unreadable',
        connected: true,
      });

      await expect(service.initialize()).resolves.toBeUndefined();
      const status = await service.getStatus();

      expect(mockBridge.enable).not.toHaveBeenCalled();
      expect(status.data?.connected).toBe(true);
    });
  });

  describe('cached status snapshot', () => {
    it('drops a cached preview once consent is withdrawn, without another bridge.list()', async () => {
      const { service, setConsent } = makeService({
        consent: 'granted',
        connected: true,
      });

      const first = await service.getStatus();
      expect(first.data?.sampleNames).toEqual(['Ada Lovelace', 'Alan Turing']);
      const listCalls = mockBridge.list.mock.calls.length;

      setConsent('revoked');
      const second = await service.getStatus();

      expect(second.success).toBe(true);
      expect(second.data?.connected).toBe(true);
      expect(second.data?.contactCount).toBeUndefined();
      expect(second.data?.sampleNames).toBeUndefined();
      expect(mockBridge.list).toHaveBeenCalledTimes(listCalls);
    });

    it('drops a cached preview when the consent store becomes unreadable', async () => {
      const { service, setConsent } = makeService({
        consent: 'granted',
        connected: true,
      });
      await service.getStatus();
      const listCalls = mockBridge.list.mock.calls.length;

      setConsent('unreadable');
      const second = await service.getStatus();

      expect(second.data?.contactCount).toBeUndefined();
      expect(second.data?.sampleNames).toBeUndefined();
      expect(mockBridge.list).toHaveBeenCalledTimes(listCalls);
    });

    it('replays a preview-less snapshot from cache without re-reading consent', async () => {
      const { service, queryEntities } = makeService({
        consent: 'revoked',
        connected: true,
      });

      const first = await service.getStatus();
      expect(first.data?.contactCount).toBeUndefined();
      expect(first.data?.sampleNames).toBeUndefined();
      const consentReads = queryEntities.mock.calls.length;

      const second = await service.getStatus();

      expect(second.data).toBe(first.data);
      expect(queryEntities).toHaveBeenCalledTimes(consentReads);
    });

    it('replays the cached preview while consent stays granted', async () => {
      const { service } = makeService({ consent: 'granted', connected: true });

      const first = await service.getStatus();
      const listCalls = mockBridge.list.mock.calls.length;
      const second = await service.getStatus();

      expect(second.data).toBe(first.data);
      expect(second.data?.contactCount).toBe(2);
      expect(mockBridge.list).toHaveBeenCalledTimes(listCalls);
    });
  });
});
