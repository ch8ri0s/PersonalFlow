/**
 * Story 53.5 Task 3.1 -- AppleSyncTokenStore unit tests.
 *
 * Story 54.0 AC8 shrink: cursor persistence (load/save/clear/
 * loadLastSyncCompletedAt) moved to `SyncCursorStore` over `sync_cursors`
 * (see `tests/unit/repositories/SyncCursorStore.test.ts`). This store now
 * holds ONLY the one-time cutover-resync flag.
 */
import { describe, it, expect } from 'vitest';
import {
  AppleSyncTokenStore,
  APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY,
  type AppleSyncTokenSettingsPort,
} from '../../../../../src/plugins/apple-contacts/sync/AppleSyncTokenStore';

function makeFakeSettings(): AppleSyncTokenSettingsPort & {
  values: Map<string, unknown>;
  setCalls: Array<{ key: string; value: unknown; category: string }>;
} {
  const values = new Map<string, unknown>();
  const setCalls: Array<{ key: string; value: unknown; category: string }> = [];
  return {
    values,
    setCalls,
    async getSetting(key) {
      if (!values.has(key)) return { success: true, data: undefined };
      return { success: true, data: values.get(key) };
    },
    async setSetting(options) {
      setCalls.push(options);
      values.set(options.key, options.value);
      return { success: true };
    },
  };
}

describe('AppleSyncTokenStore', () => {
  it('loadCutoverResyncDone() returns false when the flag has never been set', async () => {
    const settings = makeFakeSettings();
    const store = new AppleSyncTokenStore(settings);
    expect(await store.loadCutoverResyncDone()).toBe(false);
  });

  it('saveCutoverResyncDone() then loadCutoverResyncDone() round-trips true', async () => {
    const settings = makeFakeSettings();
    const store = new AppleSyncTokenStore(settings);

    await store.saveCutoverResyncDone();

    expect(settings.setCalls).toEqual([
      {
        key: APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY,
        value: true,
        category: 'apple_sync_engine',
      },
    ]);
    expect(await store.loadCutoverResyncDone()).toBe(true);
  });

  it('loadCutoverResyncDone() treats a failed getSetting() result as not-yet-done', async () => {
    const store = new AppleSyncTokenStore({
      getSetting: async () => ({ success: false }),
      setSetting: async () => ({ success: true }),
    });
    expect(await store.loadCutoverResyncDone()).toBe(false);
  });

  it('loadCutoverResyncDone() treats a non-true stored value as not-yet-done', async () => {
    const settings = makeFakeSettings();
    settings.values.set(APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY, 'yes');
    const store = new AppleSyncTokenStore(settings);

    expect(await store.loadCutoverResyncDone()).toBe(false);
  });
});
