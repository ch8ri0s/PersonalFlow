// SPDX-License-Identifier: EUPL-1.2
/**
 * integrationStatusChannels — the stateless IPC helpers extracted from
 * useIntegrationStatus. Each fetcher returns a status or null; the connect
 * and refresh dispatchers route a service id to its channel.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const { mockSettingsGet, mockAppleDisconnect, mockOutlookSyncStatus } =
  vi.hoisted(() => ({
    mockSettingsGet: vi.fn(),
    mockAppleDisconnect: vi.fn(),
    mockOutlookSyncStatus: vi.fn(),
  }));
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  settingsClient: { get: (...args: unknown[]) => mockSettingsGet(...args) },
  appleSyncClient: {
    disconnect: (...args: unknown[]) => mockAppleDisconnect(...args),
  },
  outlookClient: {
    getSyncStatus: (...args: unknown[]) => mockOutlookSyncStatus(...args),
  },
}));

import {
  fetchCalendarStatus,
  fetchLinkedinStatus,
  fetchMacContactsStatus,
  fetchOutlookStatus,
  invokeConnectChannel,
  invokeDisconnectChannel,
  invokeRefreshChannel,
  isAsyncOAuthService,
  isMacContactsDenial,
  loadMacContactsImportStats,
} from '../../../src/renderer/src/hooks/app/integrationStatusChannels';

let mockInvoke: ReturnType<typeof vi.fn>;
const identityT = (key: string) => key;

function installKg(impl: (channel: string) => unknown): void {
  mockInvoke = vi.fn(async (channel: string) => impl(channel));
  Object.defineProperty(globalThis, 'kg', {
    value: { invoke: mockInvoke, on: vi.fn(() => () => {}) },
    writable: true,
    configurable: true,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSettingsGet.mockResolvedValue({ success: true, data: null });
  mockOutlookSyncStatus.mockResolvedValue({
    success: true,
    data: { lastCompletedAt: null, inProgress: false },
  });
});

describe('fetchLinkedinStatus', () => {
  it('maps a successful status and parses lastSync', async () => {
    installKg(() => ({
      success: true,
      data: {
        connected: true,
        authenticated: true,
        email: 'a@b.c',
        lastSync: '2026-05-01T10:00:00Z',
      },
    }));
    const status = await fetchLinkedinStatus();
    expect(status).toEqual({
      connected: true,
      authenticated: true,
      email: 'a@b.c',
      lastSync: new Date('2026-05-01T10:00:00Z'),
    });
    expect(mockInvoke).toHaveBeenCalledWith('linkedin:getStatus', {});
  });

  it('returns null on a failed check and on a thrown invoke', async () => {
    installKg(() => ({ success: false, error: 'nope' }));
    expect(await fetchLinkedinStatus()).toBeNull();
    installKg(() => {
      throw new Error('ipc down');
    });
    expect(await fetchLinkedinStatus()).toBeNull();
  });
});

describe('fetchMacContactsStatus', () => {
  it('merges import stats into the status', async () => {
    installKg(() => ({
      success: true,
      data: {
        connected: true,
        lastSync: '2026-05-02T00:00:00Z',
        contactCount: 7,
      },
    }));
    mockSettingsGet.mockImplementation(async ({ key }: { key: string }) =>
      key === 'macContacts.lastImportAt'
        ? { success: true, data: '2026-05-02T00:00:00Z' }
        : {
            success: true,
            data: JSON.stringify({
              created: 1,
              updated: 2,
              conflicts: 0,
              errors: 0,
            }),
          }
    );
    const status = await fetchMacContactsStatus();
    expect(status).toMatchObject({
      connected: true,
      contactCount: 7,
      lastSync: new Date('2026-05-02T00:00:00Z'),
      lastImportAt: '2026-05-02T00:00:00Z',
      lastImportStats: { created: 1, updated: 2, conflicts: 0, errors: 0 },
    });
  });

  it('returns null when the channel fails or throws', async () => {
    installKg(() => ({ success: false }));
    expect(await fetchMacContactsStatus()).toBeNull();
    installKg(() => {
      throw new Error('boom');
    });
    expect(await fetchMacContactsStatus()).toBeNull();
  });
});

describe('loadMacContactsImportStats', () => {
  it('swallows settings failures and returns an empty object', async () => {
    mockSettingsGet.mockRejectedValue(new Error('settings down'));
    expect(await loadMacContactsImportStats()).toEqual({});
  });

  it('accepts an already-parsed stats object', async () => {
    mockSettingsGet.mockImplementation(async ({ key }: { key: string }) =>
      key === 'macContacts.lastImportStats'
        ? {
            success: true,
            data: { created: 3, updated: 0, conflicts: 0, errors: 1 },
          }
        : { success: true, data: null }
    );
    expect(await loadMacContactsImportStats()).toEqual({
      lastImportAt: undefined,
      lastImportStats: { created: 3, updated: 0, conflicts: 0, errors: 1 },
    });
  });
});

describe('fetchCalendarStatus', () => {
  it('maps lastSyncAt and returns null on failure or throw', async () => {
    installKg(() => ({
      success: true,
      data: { connected: true, lastSyncAt: '2026-05-03T00:00:00Z' },
    }));
    expect(await fetchCalendarStatus()).toEqual({
      connected: true,
      lastSync: new Date('2026-05-03T00:00:00Z'),
    });
    installKg(() => ({ success: false }));
    expect(await fetchCalendarStatus()).toBeNull();
    installKg(() => {
      throw new Error('boom');
    });
    expect(await fetchCalendarStatus()).toBeNull();
  });
});

describe('invokeConnectChannel', () => {
  it.each([
    ['gmail', 'gmail:startOAuth'],
    ['linkedin', 'linkedin:startOAuth'],
    ['macContacts', 'macContacts:requestPermission'],
    ['calendar', 'calendar:connect'],
    ['outlook', 'outlook:startOAuth'],
    ['slack', 'slack:connect'],
  ])('routes %s to %s with an empty payload', async (serviceId, channel) => {
    installKg(() => ({ success: true, data: {} }));
    await invokeConnectChannel(serviceId, identityT);
    expect(mockInvoke).toHaveBeenCalledWith(channel, {});
  });

  it('turns a refused Apple Contacts TCC prompt into a failure', async () => {
    installKg(() => ({ success: true, data: { granted: false } }));
    expect(await invokeConnectChannel('macContacts', identityT)).toEqual({
      success: false,
      error: 'settings.integrations.macContacts.permissionDeniedInstructions',
    });
  });

  it('passes a granted Apple Contacts result through unchanged', async () => {
    const granted = { success: true, data: { granted: true } };
    installKg(() => granted);
    expect(await invokeConnectChannel('macContacts', identityT)).toEqual(
      granted
    );
  });

  it('keeps a channel failure as-is rather than relabelling it a denial', async () => {
    const failed = { success: false, error: 'Helper unavailable' };
    installKg(() => failed);
    expect(await invokeConnectChannel('macContacts', identityT)).toEqual(
      failed
    );
  });
});

describe('invokeRefreshChannel', () => {
  it.each([
    ['gmail', 'gmail:forceReloadCredentials'],
    ['macContacts', 'macContacts:getStatus'],
    ['calendar', 'calendar:refresh'],
    // Story 54.1 — there is no outlook:refresh; Refresh re-reads the status.
    ['outlook', 'outlook:getStatus'],
    // There is no linkedin:refresh (the templated channel was unregistered,
    // so Refresh always errored); the plugin's channel is refreshConnection.
    ['linkedin', 'linkedin:refreshConnection'],
  ])('routes %s to %s with an empty payload', async (serviceId, channel) => {
    installKg(() => ({ success: true }));
    await invokeRefreshChannel(serviceId);
    expect(mockInvoke).toHaveBeenCalledWith(channel, {});
  });
});

describe('fetchOutlookStatus', () => {
  it('maps configured/connected/authenticated/email from outlook:getStatus', async () => {
    installKg(() => ({
      success: true,
      data: {
        configured: true,
        connected: true,
        authenticated: true,
        email: 'ada@contoso.com',
        integration_id: 'int-1',
      },
    }));
    expect(await fetchOutlookStatus()).toEqual({
      configured: true,
      connected: true,
      authenticated: true,
      email: 'ada@contoso.com',
    });
    expect(mockInvoke).toHaveBeenCalledWith('outlook:getStatus', {});
  });

  // Story 54.2 — the card's last-sync time comes from outlook:getSyncStatus.
  it('maps the last completed Outlook sync to lastSync when connected', async () => {
    installKg(() => ({
      success: true,
      data: { configured: true, connected: true, authenticated: true },
    }));
    mockOutlookSyncStatus.mockResolvedValue({
      success: true,
      data: {
        lastCompletedAt: '2026-10-09T08:00:00.000Z',
        inProgress: false,
      },
    });

    expect((await fetchOutlookStatus())?.lastSync).toEqual(
      new Date('2026-10-09T08:00:00.000Z')
    );
  });

  it('leaves lastSync unset when never synced, unreadable, or not connected', async () => {
    installKg(() => ({
      success: true,
      data: { configured: true, connected: true, authenticated: true },
    }));
    expect((await fetchOutlookStatus())?.lastSync).toBeUndefined();

    mockOutlookSyncStatus.mockResolvedValue({ success: false, error: 'x' });
    expect((await fetchOutlookStatus())?.lastSync).toBeUndefined();

    mockOutlookSyncStatus.mockClear();
    installKg(() => ({
      success: true,
      data: { configured: true, connected: false, authenticated: false },
    }));
    expect((await fetchOutlookStatus())?.lastSync).toBeUndefined();
    expect(mockOutlookSyncStatus).not.toHaveBeenCalled();
  });

  it.each([false, undefined, 'yes'])(
    'treats configured=%p as not configured',
    async (configured) => {
      installKg(() => ({
        success: true,
        data: { configured, connected: false, authenticated: false },
      }));
      expect((await fetchOutlookStatus())?.configured).toBe(false);
    }
  );

  it('returns null on failure, missing data, or a thrown invoke', async () => {
    installKg(() => ({ success: false, error: 'nope' }));
    expect(await fetchOutlookStatus()).toBeNull();
    installKg(() => ({ success: true }));
    expect(await fetchOutlookStatus()).toBeNull();
    installKg(() => {
      throw new Error('ipc down');
    });
    expect(await fetchOutlookStatus()).toBeNull();
  });
});

describe('isAsyncOAuthService', () => {
  it.each([
    ['gmail', true],
    ['outlook', true],
    ['linkedin', false],
    ['macContacts', false],
    ['calendar', false],
  ])('%s → %s', (serviceId, expected) => {
    expect(isAsyncOAuthService(serviceId)).toBe(expected);
  });
});

describe('isMacContactsDenial', () => {
  it.each([
    ['macContacts', { granted: false }, true],
    ['macContacts', { granted: true }, false],
    // An absent flag is not a denial: older payloads omit it.
    ['macContacts', {}, false],
    ['macContacts', null, false],
    ['macContacts', undefined, false],
    // Only Apple Contacts carries a TCC grant.
    ['calendar', { granted: false }, false],
  ])('%s %j → %s', (serviceId, data, expected) => {
    expect(isMacContactsDenial(serviceId, data)).toBe(expected);
  });
});

describe('invokeDisconnectChannel', () => {
  it.each([
    ['gmail', 'gmail:disconnect'],
    ['outlook', 'outlook:disconnect'],
    ['calendar', 'calendar:disconnect'],
  ])('routes %s to %s with an empty payload', async (serviceId, channel) => {
    installKg(() => ({ success: true }));
    await invokeDisconnectChannel(serviceId);
    expect(mockInvoke).toHaveBeenCalledWith(channel, {});
  });

  it('disconnects Mac Contacts through the apple sync client', async () => {
    installKg(() => ({ success: true }));
    mockAppleDisconnect.mockResolvedValueOnce({ success: true });
    expect(await invokeDisconnectChannel('macContacts')).toEqual({
      success: true,
    });
    mockAppleDisconnect.mockResolvedValueOnce({
      success: false,
      error: 'tx failed',
    });
    expect(await invokeDisconnectChannel('macContacts')).toEqual({
      success: false,
      error: 'tx failed',
    });
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});
