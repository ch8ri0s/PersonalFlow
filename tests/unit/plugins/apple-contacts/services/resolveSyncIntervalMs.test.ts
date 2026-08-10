// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi } from 'vitest';
import {
  resolveSyncIntervalMs,
  DEFAULT_SYNC_INTERVAL_MS,
} from '../../../../../src/plugins/apple-contacts/services/resolveSyncIntervalMs';

function makeDeps(getSetting: ReturnType<typeof vi.fn>) {
  return { settingsService: { getSetting } };
}

describe('resolveSyncIntervalMs', () => {
  it('converts a valid positive minutes value to milliseconds', async () => {
    const deps = makeDeps(
      vi.fn().mockResolvedValue({ success: true, data: 15 })
    );

    await expect(resolveSyncIntervalMs(deps)).resolves.toBe(15 * 60_000);
  });

  it('falls back to the default when the setting was never set (null)', async () => {
    const deps = makeDeps(
      vi.fn().mockResolvedValue({ success: true, data: null })
    );

    await expect(resolveSyncIntervalMs(deps)).resolves.toBe(
      DEFAULT_SYNC_INTERVAL_MS
    );
  });

  it('falls back to the default when getSetting reports failure', async () => {
    const deps = makeDeps(vi.fn().mockResolvedValue({ success: false }));

    await expect(resolveSyncIntervalMs(deps)).resolves.toBe(
      DEFAULT_SYNC_INTERVAL_MS
    );
  });

  it('falls back to the default for a non-numeric value', async () => {
    const deps = makeDeps(
      vi.fn().mockResolvedValue({ success: true, data: '30' })
    );

    await expect(resolveSyncIntervalMs(deps)).resolves.toBe(
      DEFAULT_SYNC_INTERVAL_MS
    );
  });

  it('falls back to the default for a zero or negative value', async () => {
    const deps = makeDeps(
      vi.fn().mockResolvedValue({ success: true, data: 0 })
    );
    await expect(resolveSyncIntervalMs(deps)).resolves.toBe(
      DEFAULT_SYNC_INTERVAL_MS
    );

    const negativeDeps = makeDeps(
      vi.fn().mockResolvedValue({ success: true, data: -5 })
    );
    await expect(resolveSyncIntervalMs(negativeDeps)).resolves.toBe(
      DEFAULT_SYNC_INTERVAL_MS
    );
  });

  it('falls back to the default when getSetting throws', async () => {
    const deps = makeDeps(vi.fn().mockRejectedValue(new Error('db down')));

    await expect(resolveSyncIntervalMs(deps)).resolves.toBe(
      DEFAULT_SYNC_INTERVAL_MS
    );
  });
});
