// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the oauth-core single-flight access-token provider.
 *
 * The behaviour that matters here — and that the calendar plugin's old
 * hand-rolled adapter lacked — is single-flight refresh: two concurrent
 * getValidAccessToken calls for the same account must trigger exactly ONE
 * token-endpoint round-trip.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OAuthTokenProvider } from '../../../../src/plugins/oauth-core/OAuthTokenProvider';
import { OAuthTokenStore } from '../../../../src/plugins/oauth-core/OAuthTokenStore';
import type { SecureStorage } from '../../../../src/plugins/core/types';
import type {
  OAuthProviderProfile,
  OAuthTokens,
} from '../../../../src/plugins/oauth-core/types';

const SERVICE = 'personalflow-test-oauth';

const PROFILE: OAuthProviderProfile = {
  id: 'testprovider',
  authUrl: 'https://auth.example/authorize',
  tokenUrl: 'https://auth.example/token',
  scopes: ['scope.a'],
  usesClientSecret: true,
};

function makeSecureStorage(): SecureStorage {
  const blobs = new Map<string, string>();
  const key = (s: string, a: string) => `${s}::${a}`;
  return {
    getPassword: vi.fn(async (s, a) => blobs.get(key(s, a)) ?? null),
    setPassword: vi.fn(async (s, a, p) => {
      blobs.set(key(s, a), p);
    }),
    deletePassword: vi.fn(async (s, a) => blobs.delete(key(s, a))),
  };
}

function tokens(overrides: Partial<OAuthTokens> = {}): OAuthTokens {
  return {
    access_token: 'access-old',
    refresh_token: 'refresh-1',
    token_type: 'Bearer',
    expires_at: new Date(Date.now() + 60 * 60 * 1000), // 1h out
    ...overrides,
  };
}

describe('OAuthTokenProvider', () => {
  let secure: SecureStorage;
  let store: OAuthTokenStore;

  beforeEach(() => {
    secure = makeSecureStorage();
    store = new OAuthTokenStore(secure, SERVICE);
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function build(
    getCreds: () => Promise<{
      client_id?: string;
      client_secret?: string;
    } | null> = async () => ({ client_id: 'cid', client_secret: 'sec' })
  ) {
    return new OAuthTokenProvider({
      tokenStore: store,
      profile: PROFILE,
      getClientCredentials: getCreds,
    });
  }

  it('returns the stored token unchanged when it is not near expiry', async () => {
    await store.store('acct', tokens());
    const provider = build();
    const result = await provider.getValidAccessToken('acct');
    expect(result).toEqual({ success: true, data: 'access-old' });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('refreshes when the token is inside the expiry buffer and persists the new token', async () => {
    await store.store(
      'acct',
      tokens({ expires_at: new Date(Date.now() + 1000) })
    );
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'access-new', expires_in: 3600 }),
    });
    const provider = build();

    const result = await provider.getValidAccessToken('acct');
    expect(result).toEqual({ success: true, data: 'access-new' });
    // Persisted back to the same keychain blob.
    const stored = await store.get('acct');
    expect(stored?.access_token).toBe('access-new');
    // Refresh grant reused the existing refresh_token.
    expect(stored?.refresh_token).toBe('refresh-1');
  });

  it('deduplicates concurrent refreshes into a single token-endpoint call', async () => {
    await store.store(
      'acct',
      tokens({ expires_at: new Date(Date.now() + 1000) })
    );
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'access-new', expires_in: 3600 }),
    });
    const provider = build();

    const [a, b] = await Promise.all([
      provider.getValidAccessToken('acct'),
      provider.getValidAccessToken('acct'),
    ]);

    expect(a).toEqual({ success: true, data: 'access-new' });
    expect(b).toEqual({ success: true, data: 'access-new' });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('sends client_secret only when the profile requires it', async () => {
    await store.store(
      'acct',
      tokens({ expires_at: new Date(Date.now() + 1000) })
    );
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'x', expires_in: 3600 }),
    });
    const publicProvider = new OAuthTokenProvider({
      tokenStore: store,
      profile: { ...PROFILE, usesClientSecret: false },
      getClientCredentials: async () => ({
        client_id: 'cid',
        client_secret: 'sec',
      }),
    });
    await publicProvider.getValidAccessToken('acct');
    const body = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1]
      .body as string;
    expect(body).not.toContain('client_secret');
  });

  it('fails cleanly and invokes onCredentialsMissing when no blob exists', async () => {
    const onMissing = vi.fn(async () => {});
    const provider = new OAuthTokenProvider({
      tokenStore: store,
      profile: PROFILE,
      getClientCredentials: async () => ({ client_id: 'cid' }),
      onCredentialsMissing: onMissing,
    });
    const result = await provider.getValidAccessToken('acct');
    expect(result.success).toBe(false);
    expect(onMissing).toHaveBeenCalledWith('acct');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fails when the client is not configured (no client_id)', async () => {
    await store.store(
      'acct',
      tokens({ expires_at: new Date(Date.now() + 1000) })
    );
    const provider = build(vi.fn(async () => null));
    const result = await provider.getValidAccessToken('acct');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not configured/i);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fails when the token is expired and there is no refresh token', async () => {
    await store.store(
      'acct',
      tokens({
        refresh_token: undefined,
        expires_at: new Date(Date.now() - 1000),
      })
    );
    const provider = build();
    const result = await provider.getValidAccessToken('acct');
    expect(result.success).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('does not write a refreshed blob after the grant is deleted mid-refresh', async () => {
    await store.store(
      'acct',
      tokens({ expires_at: new Date(Date.now() + 1000) })
    );
    let finishRefresh!: (value: {
      ok: boolean;
      json: () => Promise<{ access_token: string; expires_in: number }>;
    }) => void;
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRefresh = resolve;
        })
    );
    const provider = build();

    const pending = provider.getValidAccessToken('acct');
    await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    await store.delete('acct');
    finishRefresh({
      ok: true,
      json: async () => ({ access_token: 'access-new', expires_in: 3600 }),
    });

    const result = await pending;
    expect(result.success).toBe(false);
    expect(await store.get('acct')).toBeNull();
  });

  it('does not overwrite a newer grant stored while refresh is in flight', async () => {
    await store.store(
      'acct',
      tokens({ expires_at: new Date(Date.now() + 1000) })
    );
    let finishRefresh!: (value: {
      ok: boolean;
      json: () => Promise<{ access_token: string; expires_in: number }>;
    }) => void;
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRefresh = resolve;
        })
    );
    const provider = build();

    const pending = provider.getValidAccessToken('acct');
    await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    const replacement = tokens({
      access_token: 'access-reconnected',
      refresh_token: 'refresh-2',
    });
    await store.delete('acct');
    await store.store('acct', replacement);

    finishRefresh({
      ok: true,
      json: async () => ({ access_token: 'access-stale', expires_in: 3600 }),
    });

    const result = await pending;
    expect(result.success).toBe(false);
    const stored = await store.get('acct');
    expect(stored?.access_token).toBe('access-reconnected');
    expect(stored?.refresh_token).toBe('refresh-2');
  });

  it('sees a delete from a sibling store instance on the same keychain service', async () => {
    await store.store(
      'acct',
      tokens({ expires_at: new Date(Date.now() + 1000) })
    );
    let finishRefresh!: (value: {
      ok: boolean;
      json: () => Promise<{ access_token: string; expires_in: number }>;
    }) => void;
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRefresh = resolve;
        })
    );
    const provider = build();
    const gmailOwnedStore = new OAuthTokenStore(secure, SERVICE);

    const pending = provider.getValidAccessToken('acct');
    await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    // Calendar's provider and Gmail's disconnect each construct their own
    // OAuthTokenStore over personalflow-gmail-oauth.
    await gmailOwnedStore.delete('acct');
    finishRefresh({
      ok: true,
      json: async () => ({ access_token: 'access-new', expires_in: 3600 }),
    });

    const result = await pending;
    expect(result.success).toBe(false);
    expect(await store.get('acct')).toBeNull();
    expect(await gmailOwnedStore.get('acct')).toBeNull();
  });
});
