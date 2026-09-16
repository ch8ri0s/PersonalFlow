// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.7 Task 7.1 — `getStatus().lastSync` truthful readout.
 *
 * Pre-Task-7.1, `lastSync` was derived from `apple_sync_state` rows (via
 * `getSyncStates()`), a table the Story 53.6 engine never writes again. It
 * must instead reuse the same "last fully successful run" marker
 * `getSyncHealth()`'s `last_sync` already uses.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fc from 'fast-check';
import {
  buildStatus,
  type StatusOperationsDeps,
} from '../../../../../../src/plugins/apple-contacts/services/appleContactsSync/StatusOperations';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const mockBridge = {
  getStatus: vi.fn(),
  list: vi.fn().mockResolvedValue([]),
};

vi.mock(
  '../../../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: { getInstance: () => mockBridge },
  })
);

function baseDeps(
  overrides: Partial<StatusOperationsDeps> = {}
): StatusOperationsDeps {
  return {
    isMacOS: () => true,
    settingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: true }), // connected flag
    } as any,
    getLastSyncCompletedAt: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

describe('StatusOperations.buildStatus lastSync (Story 53.7 Task 7.1)', () => {
  beforeEach(() => {
    mockBridge.list.mockClear();
    mockBridge.list.mockResolvedValue([]);
    mockBridge.getStatus.mockReset();
  });

  it('reports lastSync from getLastSyncCompletedAt(), not a sync-state derived value', async () => {
    mockBridge.getStatus.mockResolvedValue({
      authorized: true,
      supported: true,
      permission: 'authorized',
    });
    const getLastSyncCompletedAt = vi
      .fn()
      .mockResolvedValue('2026-07-18T10:00:00.000Z');

    const result = await buildStatus(baseDeps({ getLastSyncCompletedAt }));

    expect(result.success).toBe(true);
    expect(result.data?.lastSync).toBe('2026-07-18T10:00:00.000Z');
    expect(getLastSyncCompletedAt).toHaveBeenCalledTimes(1);
  });

  it('reports lastSync undefined (never synced) when the token store has no marker', async () => {
    mockBridge.getStatus.mockResolvedValue({
      authorized: true,
      supported: true,
      permission: 'authorized',
    });

    const result = await buildStatus(
      baseDeps({ getLastSyncCompletedAt: vi.fn().mockResolvedValue(null) })
    );

    expect(result.success).toBe(true);
    expect(result.data?.lastSync).toBeUndefined();
  });

  it('does not consult lastSync at all when not connected', async () => {
    mockBridge.getStatus.mockResolvedValue({
      authorized: false,
      supported: true,
      permission: 'notDetermined',
    });
    const getLastSyncCompletedAt = vi.fn().mockResolvedValue('irrelevant');

    const result = await buildStatus(
      baseDeps({
        getLastSyncCompletedAt,
        settingsService: {
          getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
        } as any,
      })
    );

    expect(result.success).toBe(true);
    expect(result.data?.connected).toBe(false);
    expect(result.data?.lastSync).toBeUndefined();
    expect(getLastSyncCompletedAt).not.toHaveBeenCalled();
  });
});

describe('StatusOperations.buildStatus address-book preview (Story 62.4 FR7)', () => {
  beforeEach(() => {
    mockBridge.list.mockClear();
    mockBridge.list.mockResolvedValue([
      { first_name: 'Ada', last_name: 'Lovelace' },
      { first_name: 'Alan', last_name: 'Turing' },
    ]);
    mockBridge.getStatus.mockResolvedValue({
      authorized: true,
      supported: true,
      permission: 'authorized',
    });
  });

  it('dumps sample names when connected and consent allows the read', async () => {
    const result = await buildStatus(
      baseDeps({ mayReadAddressBook: async () => true })
    );

    expect(result.success).toBe(true);
    expect(result.data?.connected).toBe(true);
    expect(result.data?.contactCount).toBe(2);
    expect(result.data?.sampleNames).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(mockBridge.list).toHaveBeenCalledTimes(1);
  });

  it('keeps connected=true after withdrawal but never calls bridge.list()', async () => {
    const result = await buildStatus(
      baseDeps({ mayReadAddressBook: async () => false })
    );

    expect(result.success).toBe(true);
    expect(result.data?.connected).toBe(true);
    expect(result.data?.contactCount).toBeUndefined();
    expect(result.data?.sampleNames).toBeUndefined();
    expect(mockBridge.list).not.toHaveBeenCalled();
  });

  it('fails closed when the consent check throws — still no address-book dump', async () => {
    const result = await buildStatus(
      baseDeps({
        mayReadAddressBook: async () => {
          throw new Error('consent store unavailable');
        },
      })
    );

    expect(result.success).toBe(true);
    expect(result.data?.connected).toBe(true);
    expect(mockBridge.list).not.toHaveBeenCalled();
  });

  it('property: any non-true mayRead verdict skips bridge.list(); true dumps the preview', async () => {
    await fc.assert(
      fc.asyncProperty(fc.boolean(), async (allowed) => {
        mockBridge.list.mockClear();
        const result = await buildStatus(
          baseDeps({ mayReadAddressBook: async () => allowed })
        );
        expect(result.success).toBe(true);
        expect(result.data?.connected).toBe(true);
        if (allowed) {
          expect(mockBridge.list).toHaveBeenCalledTimes(1);
          expect(result.data?.contactCount).toBe(2);
        } else {
          expect(mockBridge.list).not.toHaveBeenCalled();
          expect(result.data?.contactCount).toBeUndefined();
        }
      }),
      { numRuns: 20 }
    );
  });
});
