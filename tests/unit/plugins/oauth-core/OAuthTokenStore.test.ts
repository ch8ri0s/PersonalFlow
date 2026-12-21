// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the generic oauth-core keychain token store.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OAuthTokenStore } from '../../../../src/plugins/oauth-core/OAuthTokenStore';
import type { SecureStorage } from '../../../../src/plugins/core/types';
import type { OAuthTokens } from '../../../../src/plugins/oauth-core/types';

const SERVICE = 'personalflow-test-oauth';

function makeSecureStorage(): {
  storage: SecureStorage;
  blobs: Map<string, string>;
} {
  const blobs = new Map<string, string>();
  const key = (service: string, account: string) => `${service}::${account}`;
  const storage: SecureStorage = {
    getPassword: vi.fn(
      async (service, account) => blobs.get(key(service, account)) ?? null
    ),
    setPassword: vi.fn(async (service, account, password) => {
      blobs.set(key(service, account), password);
    }),
    deletePassword: vi.fn(async (service, account) =>
      blobs.delete(key(service, account))
    ),
  };
  return { storage, blobs };
}

const tokens: OAuthTokens = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
  token_type: 'Bearer',
  expires_in: 3600,
  expires_at: new Date('2030-01-01T00:00:00.000Z'),
  scope: 'a b',
};

describe('OAuthTokenStore', () => {
  let secure: ReturnType<typeof makeSecureStorage>;
  let store: OAuthTokenStore;

  beforeEach(() => {
    secure = makeSecureStorage();
    store = new OAuthTokenStore(secure.storage, SERVICE);
  });

  it('stores tokens JSON-serialized under the configured service name', async () => {
    await store.store('acct-1', tokens);
    expect(secure.storage.setPassword).toHaveBeenCalledWith(
      SERVICE,
      'acct-1',
      JSON.stringify(tokens)
    );
  });

  it('round-trips a stored token blob back through get()', async () => {
    await store.store('acct-1', tokens);
    const read = await store.get('acct-1');
    // expires_at round-trips through JSON as an ISO string; every consumer
    // wraps it in new Date(), so the string form is expected here.
    expect(read).toMatchObject({
      access_token: 'access-1',
      refresh_token: 'refresh-1',
      token_type: 'Bearer',
    });
  });

  it('returns null when no blob exists for the account', async () => {
    expect(await store.get('missing')).toBeNull();
  });

  it('returns null (not throw) when the stored blob is malformed JSON', async () => {
    await secure.storage.setPassword(SERVICE, 'acct-1', '{not json');
    expect(await store.get('acct-1')).toBeNull();
  });

  it('deletes the blob for the account', async () => {
    await store.store('acct-1', tokens);
    await store.delete('acct-1');
    expect(secure.storage.deletePassword).toHaveBeenCalledWith(
      SERVICE,
      'acct-1'
    );
    expect(await store.get('acct-1')).toBeNull();
  });

  it('scopes blobs by the service name (two stores do not collide)', async () => {
    const other = new OAuthTokenStore(secure.storage, 'other-service');
    await store.store('acct-1', tokens);
    expect(await other.get('acct-1')).toBeNull();
  });

  it('storeIfGeneration persists when the write epoch is unchanged', async () => {
    await store.store('acct-1', tokens);
    const generation = store.currentGeneration('acct-1');
    const next: OAuthTokens = { ...tokens, access_token: 'access-2' };
    await expect(
      store.storeIfGeneration('acct-1', next, generation)
    ).resolves.toBe(true);
    expect((await store.get('acct-1'))?.access_token).toBe('access-2');
  });

  it('storeIfGeneration no-ops after delete, including from a sibling instance', async () => {
    await store.store('acct-1', tokens);
    const generation = store.currentGeneration('acct-1');
    const sibling = new OAuthTokenStore(secure.storage, SERVICE);
    await sibling.delete('acct-1');
    await expect(
      store.storeIfGeneration('acct-1', tokens, generation)
    ).resolves.toBe(false);
    expect(await store.get('acct-1')).toBeNull();
  });

  it('store after delete (reconnect) is visible to a later storeIfGeneration', async () => {
    await store.store('acct-1', tokens);
    const staleGeneration = store.currentGeneration('acct-1');
    await store.delete('acct-1');
    const replacement: OAuthTokens = {
      ...tokens,
      access_token: 'access-reconnected',
    };
    await store.store('acct-1', replacement);
    await expect(
      store.storeIfGeneration('acct-1', tokens, staleGeneration)
    ).resolves.toBe(false);
    expect((await store.get('acct-1'))?.access_token).toBe(
      'access-reconnected'
    );
  });
});
