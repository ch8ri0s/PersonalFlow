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

const { mockSettingsGet } = vi.hoisted(() => ({ mockSettingsGet: vi.fn() }));
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  settingsClient: { get: (...args: unknown[]) => mockSettingsGet(...args) },
}));

import {
  fetchCalendarStatus,
  fetchLinkedinStatus,
  fetchMacContactsStatus,
  invokeConnectChannel,
  invokeRefreshChannel,
  loadMacContactsImportStats,
} from '../../../src/renderer/src/hooks/app/integrationStatusChannels';

let mockInvoke: ReturnType<typeof vi.fn>;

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
    ['slack', 'slack:connect'],
  ])('routes %s to %s with an empty payload', async (serviceId, channel) => {
    installKg(() => ({ success: true, data: {} }));
    await invokeConnectChannel(serviceId);
    expect(mockInvoke).toHaveBeenCalledWith(channel, {});
  });
});

describe('invokeRefreshChannel', () => {
  it.each([
    ['gmail', 'gmail:forceReloadCredentials'],
    ['macContacts', 'macContacts:getStatus'],
    ['calendar', 'calendar:refresh'],
  ])('routes %s to %s with an empty payload', async (serviceId, channel) => {
    installKg(() => ({ success: true }));
    await invokeRefreshChannel(serviceId);
    expect(mockInvoke).toHaveBeenCalledWith(channel, {});
  });
});
