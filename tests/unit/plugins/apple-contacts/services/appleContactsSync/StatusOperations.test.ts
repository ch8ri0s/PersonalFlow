// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.7 Task 7.1 — `getStatus().lastSync` truthful readout.
 *
 * Pre-Task-7.1, `lastSync` was derived from `apple_sync_state` rows (via
 * `getSyncStates()`), a table the Story 53.6 engine never writes again. It
 * must instead reuse the same "last fully successful run" marker
 * `getSyncHealth()`'s `last_sync` already uses.
 */
import { describe, it, expect, vi } from 'vitest';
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
