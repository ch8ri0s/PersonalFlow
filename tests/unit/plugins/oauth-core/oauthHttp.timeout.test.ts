// SPDX-License-Identifier: EUPL-1.2
/**
 * Token-endpoint calls carry a timeout. A hung `/token` request used to
 * never settle, so the single-flight refresh in OAuthTokenProvider stayed
 * in flight forever and every later token request (e.g. each Outlook
 * "Sync now") joined it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  TOKEN_REQUEST_TIMEOUT_MS,
  exchangeCodeForTokens,
  performTokenRefresh,
} from '../../../../src/plugins/oauth-core/oauthHttp';
import { OAuthTokenProvider } from '../../../../src/plugins/oauth-core/OAuthTokenProvider';
import { OAuthTokenStore } from '../../../../src/plugins/oauth-core/OAuthTokenStore';
import type { SecureStorage } from '../../../../src/plugins/core/types';
import type { OAuthEndpointConfig } from '../../../../src/plugins/oauth-core/types';

const CONFIG: OAuthEndpointConfig = {
  client_id: 'cid',
  client_secret: 'sec',
  redirect_uri: 'http://127.0.0.1:1/callback',
  scopes: ['scope.a'],
  auth_url: 'https://auth.example/authorize',
  token_url: 'https://auth.example/token',
};

const TOKEN_BODY = {
  access_token: 'access-new',
  refresh_token: 'refresh-2',
  token_type: 'Bearer',
  expires_in: 3600,
};

function okResponse(): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => TOKEN_BODY,
    text: async () => JSON.stringify(TOKEN_BODY),
  } as unknown as Response;
}

/** A fetch that never answers, and rejects only when its signal aborts. */
function hangingFetch() {
  return vi.fn(
    (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(
            init.signal?.reason ??
              new DOMException('The operation timed out.', 'TimeoutError')
          )
        );
      })
  );
}

describe('oauthHttp token request timeout', () => {
  let timeoutController: AbortController;

  beforeEach(() => {
    timeoutController = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(
      () => timeoutController.signal
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exchangeCodeForTokens passes a timeout signal to fetch', async () => {
    global.fetch = vi.fn(async () => okResponse());

    await exchangeCodeForTokens('code', CONFIG, 'verifier');

    expect(AbortSignal.timeout).toHaveBeenCalledWith(TOKEN_REQUEST_TIMEOUT_MS);
    const init = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
    expect(init.signal).toBe(timeoutController.signal);
  });

  it('performTokenRefresh passes a timeout signal to fetch', async () => {
    global.fetch = vi.fn(async () => okResponse());

    await performTokenRefresh('refresh-1', CONFIG);

    expect(AbortSignal.timeout).toHaveBeenCalledWith(TOKEN_REQUEST_TIMEOUT_MS);
    const init = vi.mocked(global.fetch).mock.calls[0][1] as RequestInit;
    expect(init.signal).toBe(timeoutController.signal);
  });

  it('a hung refresh fails at the timeout and frees the single-flight slot', async () => {
    const blobs = new Map<string, string>();
    const secure: SecureStorage = {
      getPassword: vi.fn(async (_s, a) => blobs.get(a) ?? null),
      setPassword: vi.fn(async (_s, a, p) => {
        blobs.set(a, p);
      }),
      deletePassword: vi.fn(async (_s, a) => blobs.delete(a)),
    };
    const store = new OAuthTokenStore(secure, 'personalflow-test-oauth');
    await store.store('acct', {
      access_token: 'access-old',
      refresh_token: 'refresh-1',
      token_type: 'Bearer',
      expires_at: new Date(Date.now() + 1000), // inside the refresh buffer
    });
    const provider = new OAuthTokenProvider({
      tokenStore: store,
      profile: {
        id: 'testprovider',
        authUrl: CONFIG.auth_url,
        tokenUrl: CONFIG.token_url,
        scopes: ['scope.a'],
        usesClientSecret: true,
      },
      getClientCredentials: async () => ({
        client_id: 'cid',
        client_secret: 'sec',
      }),
    });

    global.fetch = hangingFetch();
    const first = provider.getValidAccessToken('acct');
    await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    timeoutController.abort(
      new DOMException('The operation timed out.', 'TimeoutError')
    );
    const result = await first;
    expect(result.success).toBe(false);

    // The slot is free: the next call starts a fresh refresh.
    timeoutController = new AbortController();
    global.fetch = vi.fn(async () => okResponse());
    const second = await provider.getValidAccessToken('acct');
    expect(second).toEqual({ success: true, data: 'access-new' });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
