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

function makeService(options: { granted: boolean; connected?: boolean }) {
  const consentRow = options.granted
    ? {
        granted: true,
        granted_at: '2026-08-01T00:00:00.000Z',
        revoked_at: null,
      }
    : {
        granted: false,
        granted_at: '2026-08-01T00:00:00.000Z',
        revoked_at: '2026-08-02T00:00:00.000Z',
      };

  const queryEntities = vi.fn().mockResolvedValue({
    success: true,
    data: {
      entities: [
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
      ],
    },
  });

  const entityService = { queryEntities, getEntity: vi.fn() } as any;
  const db = {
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

  return service;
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
    const service = makeService({ granted: false, connected: true });

    const status = await service.getStatus();

    expect(status.success).toBe(true);
    expect(status.data?.connected).toBe(true);
    expect(status.data?.contactCount).toBeUndefined();
    expect(status.data?.sampleNames).toBeUndefined();
    expect(mockBridge.list).not.toHaveBeenCalled();
  });

  it('dumps sample names when consent is granted and the integration is connected', async () => {
    const service = makeService({ granted: true, connected: true });

    const status = await service.getStatus();

    expect(status.success).toBe(true);
    expect(status.data?.connected).toBe(true);
    expect(status.data?.contactCount).toBe(2);
    expect(status.data?.sampleNames).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(mockBridge.list).toHaveBeenCalled();
  });
});
