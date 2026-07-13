/**
 * Story 53.5 Task 3.1 -- AppleSyncTokenStore unit tests.
 */
import { describe, it, expect } from 'vitest';
import {
  AppleSyncTokenStore,
  APPLE_SYNC_ENGINE_TOKEN_KEY,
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
  it('load() returns undefined when nothing has been persisted yet', async () => {
    const settings = makeFakeSettings();
    const store = new AppleSyncTokenStore(settings);
    expect(await store.load()).toBeUndefined();
  });

  it('save() then load() round-trips the token under its own settings key', async () => {
    const settings = makeFakeSettings();
    const store = new AppleSyncTokenStore(settings);

    await store.save('token-abc');

    expect(settings.setCalls).toEqual([
      {
        key: APPLE_SYNC_ENGINE_TOKEN_KEY,
        value: 'token-abc',
        category: 'apple_sync_engine',
      },
    ]);
    expect(await store.load()).toBe('token-abc');
  });

  it('clear() removes the stored token so the next load() is undefined (drives resync-first)', async () => {
    const settings = makeFakeSettings();
    const store = new AppleSyncTokenStore(settings);
    await store.save('token-abc');

    await store.clear();

    expect(await store.load()).toBeUndefined();
  });

  it('load() ignores a non-string stored value defensively', async () => {
    const settings = makeFakeSettings();
    settings.values.set(APPLE_SYNC_ENGINE_TOKEN_KEY, 12345);
    const store = new AppleSyncTokenStore(settings);

    expect(await store.load()).toBeUndefined();
  });

  it('load() treats a failed getSetting() result as absent', async () => {
    const store = new AppleSyncTokenStore({
      getSetting: async () => ({ success: false }),
      setSetting: async () => ({ success: true }),
    });
    expect(await store.load()).toBeUndefined();
  });

  it('uses a settings key distinct from the legacy macContacts.changeHistoryToken', () => {
    expect(APPLE_SYNC_ENGINE_TOKEN_KEY).not.toBe(
      'macContacts.changeHistoryToken'
    );
  });
});
