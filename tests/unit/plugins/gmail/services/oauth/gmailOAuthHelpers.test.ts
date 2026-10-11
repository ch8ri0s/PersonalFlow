// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Unit tests for the pure-function OAuth helpers extracted from
 * GmailService.ts in Phase A of the GmailService split.
 *
 * The helpers have NO `this` deps and are tested as plain functions.
 * Network-touching helpers stub `global.fetch`. The
 * `GmailService.oauth.test.ts` file continues to cover the same logic
 * via the GmailService orchestration paths; these tests are the
 * direct-unit complement.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildAuthUrl,
  buildGmailOAuthConfig,
  exchangeCodeForTokens,
  generateCodeChallenge,
  generateCodeVerifier,
  generateSecureToken,
  getGmailUserInfo,
  performGmailTokenRefresh,
} from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthHelpers';
import type { OAuthConfig } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthTypes';

const baseConfig: OAuthConfig = {
  provider: 'gmail',
  client_id: 'test-client-id-1234567890.apps.googleusercontent.com',
  client_secret: 'test-secret',
  redirect_uri: 'http://127.0.0.1:54321/callback',
  scopes: ['https://www.googleapis.com/auth/gmail.metadata', 'profile'],
  auth_url: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_url: 'https://oauth2.googleapis.com/token',
};

describe('generateSecureToken', () => {
  it('returns a base64url-encoded 32-byte token (43+ chars)', () => {
    const token = generateSecureToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token.length).toBeGreaterThanOrEqual(43);
  });

  it('returns different values on each call', () => {
    const a = generateSecureToken();
    const b = generateSecureToken();
    expect(a).not.toBe(b);
  });
});

describe('generateCodeVerifier', () => {
  it('returns a base64url-encoded 64-byte verifier (86+ chars per RFC 7636)', () => {
    const verifier = generateCodeVerifier();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(verifier.length).toBeGreaterThanOrEqual(86);
  });

  it('returns different values on each call', () => {
    expect(generateCodeVerifier()).not.toBe(generateCodeVerifier());
  });
});

describe('generateCodeChallenge', () => {
  it('returns a 43-char base64url-encoded SHA-256 hash', async () => {
    const challenge = await generateCodeChallenge('test-verifier-string');
    expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(challenge.length).toBe(43);
  });

  it('is deterministic for the same verifier', async () => {
    const a = await generateCodeChallenge('same-verifier');
    const b = await generateCodeChallenge('same-verifier');
    expect(a).toBe(b);
  });

  it('produces different challenges for different verifiers', async () => {
    const a = await generateCodeChallenge('verifier-one');
    const b = await generateCodeChallenge('verifier-two');
    expect(a).not.toBe(b);
  });
});

describe('buildAuthUrl', () => {
  it('builds a URL with all required PKCE + offline-access params', () => {
    const url = buildAuthUrl(baseConfig, 'test-state', 'test-challenge');
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(baseConfig.auth_url);
    const params = parsed.searchParams;
    expect(params.get('client_id')).toBe(baseConfig.client_id);
    expect(params.get('redirect_uri')).toBe(baseConfig.redirect_uri);
    expect(params.get('response_type')).toBe('code');
    expect(params.get('scope')).toBe(baseConfig.scopes.join(' '));
    expect(params.get('state')).toBe('test-state');
    expect(params.get('code_challenge')).toBe('test-challenge');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('access_type')).toBe('offline');
    expect(params.get('prompt')).toBe('consent');
  });
});

describe('exchangeCodeForTokens', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws when codeVerifier is missing (RFC 8252 PKCE required)', async () => {
    await expect(
      exchangeCodeForTokens('auth-code', baseConfig)
    ).rejects.toThrow(/PKCE code_verifier is required/);
  });

  it('sends code_verifier and client_secret in form-encoded body', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        token_type: 'Bearer',
        expires_in: 3600,
        scope: 'gmail.metadata',
      }),
    });

    const tokens = await exchangeCodeForTokens(
      'auth-code',
      baseConfig,
      'verifier-1'
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(baseConfig.token_url);
    expect(init.method).toBe('POST');
    const body = init.body as string;
    expect(body).toContain('code=auth-code');
    expect(body).toContain('grant_type=authorization_code');
    expect(body).toContain('code_verifier=verifier-1');
    expect(body).toContain('client_secret=test-secret');

    expect(tokens.access_token).toBe('access-1');
    expect(tokens.refresh_token).toBe('refresh-1');
    expect(tokens.expires_at).toBeInstanceOf(Date);
  });

  it('throws "Token exchange failed" on non-OK response', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      text: async () => '{"error":"invalid_grant"}',
    });

    await expect(
      exchangeCodeForTokens('bad-code', baseConfig, 'verifier-1')
    ).rejects.toThrow(/Token exchange failed/);
  });

  it('omits client_secret from body when absent on config', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ access_token: 'a', token_type: 'Bearer' }),
    });
    const config: OAuthConfig = { ...baseConfig, client_secret: undefined };
    await exchangeCodeForTokens('c', config, 'v');
    const body = fetchMock.mock.calls[0][1].body as string;
    expect(body).not.toContain('client_secret=');
  });

  it('defaults expires_in to 3600s and sets expires_at when Google omits expires_in', async () => {
    const before = Date.now();
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ access_token: 'a', token_type: 'Bearer' }),
    });
    const tokens = await exchangeCodeForTokens('c', baseConfig, 'v');
    expect(tokens.expires_in).toBe(3600);
    expect(tokens.expires_at).toBeInstanceOf(Date);
    const expiresAtMs = (tokens.expires_at as Date).getTime();
    expect(expiresAtMs).toBeGreaterThanOrEqual(before + 3600 * 1000);
    expect(expiresAtMs).toBeLessThanOrEqual(Date.now() + 3600 * 1000 + 100);
  });
});

describe('getGmailUserInfo', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hits the Google userinfo endpoint with the bearer token and returns email/id/name', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        email: 'user@example.com',
        id: '12345',
        name: 'Test User',
      }),
    });

    const info = await getGmailUserInfo('test-access-token');

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://www.googleapis.com/oauth2/v2/userinfo');
    expect(init.headers.Authorization).toBe('Bearer test-access-token');

    expect(info).toEqual({
      email: 'user@example.com',
      id: '12345',
      name: 'Test User',
    });
  });

  it('throws "Failed to get user info" on non-OK response', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401 });
    await expect(getGmailUserInfo('bad-token')).rejects.toThrow(
      /Failed to get user info/
    );
  });

  it('returns name as undefined when the userinfo response omits it', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ email: 'minimal@example.com', id: '999' }),
    });
    const info = await getGmailUserInfo('access');
    expect(info.name).toBeUndefined();
    expect(info.email).toBe('minimal@example.com');
  });
});

describe('performGmailTokenRefresh', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('POSTs refresh_token, client_id, grant_type, and client_secret to token_url', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'rotated',
        token_type: 'Bearer',
        expires_in: 3600,
      }),
    });

    await performGmailTokenRefresh('rt-old', baseConfig);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(baseConfig.token_url);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe(
      'application/x-www-form-urlencoded'
    );
    const body = init.body as string;
    expect(body).toContain('refresh_token=rt-old');
    expect(body).toContain(
      `client_id=${encodeURIComponent(baseConfig.client_id)}`
    );
    expect(body).toContain('grant_type=refresh_token');
    expect(body).toContain('client_secret=test-secret');
  });

  it('omits client_secret from body when absent on config', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'rotated',
        token_type: 'Bearer',
        expires_in: 3600,
      }),
    });
    const config: OAuthConfig = { ...baseConfig, client_secret: undefined };
    await performGmailTokenRefresh('rt', config);
    const body = fetchMock.mock.calls[0][1].body as string;
    expect(body).not.toContain('client_secret=');
  });

  it('computes expires_at from expires_in (Date math)', async () => {
    const before = Date.now();
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'a',
        token_type: 'Bearer',
        expires_in: 1234, // seconds
      }),
    });

    const result = await performGmailTokenRefresh('rt', baseConfig);

    expect(result.expires_at).toBeInstanceOf(Date);
    const expiresAtMs = (result.expires_at as Date).getTime();
    expect(expiresAtMs).toBeGreaterThanOrEqual(before + 1234 * 1000);
    expect(expiresAtMs).toBeLessThanOrEqual(Date.now() + 1234 * 1000 + 100);
  });

  it('defaults expires_in to 3600s and computes expires_at when Google omits expires_in', async () => {
    // A missing expires_in used to leave expires_at undefined, which made the
    // token look like it "needs refresh" on every call (refresh storm). We now
    // synthesize Google's standard 1h TTL so a single refresh is trusted.
    const before = Date.now();
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'a', token_type: 'Bearer' }),
    });
    const result = await performGmailTokenRefresh('rt', baseConfig);
    expect(result.expires_in).toBe(3600);
    expect(result.expires_at).toBeInstanceOf(Date);
    const expiresAtMs = (result.expires_at as Date).getTime();
    expect(expiresAtMs).toBeGreaterThanOrEqual(before + 3600 * 1000);
    expect(expiresAtMs).toBeLessThanOrEqual(Date.now() + 3600 * 1000 + 100);
  });

  it("falls back token_type to 'Bearer' when Google omits it", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'a', expires_in: 60 }),
    });
    const result = await performGmailTokenRefresh('rt', baseConfig);
    expect(result.token_type).toBe('Bearer');
  });

  it('falls back to the original refresh_token when Google omits it', async () => {
    // Google may return only access_token + expires_in on subsequent
    // refreshes, expecting clients to keep using the original refresh_token.
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'a',
        token_type: 'Bearer',
        expires_in: 60,
      }),
    });
    const result = await performGmailTokenRefresh('original-rt', baseConfig);
    expect(result.refresh_token).toBe('original-rt');
  });

  it('uses the new refresh_token when Google rotates it', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'a',
        refresh_token: 'rotated-rt',
        token_type: 'Bearer',
        expires_in: 60,
      }),
    });
    const result = await performGmailTokenRefresh('original-rt', baseConfig);
    expect(result.refresh_token).toBe('rotated-rt');
  });

  it('throws OAUTH_REAUTH_REQUIRED on invalid_grant JSON error', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      text: async () =>
        JSON.stringify({
          error: 'invalid_grant',
          error_description: 'Token has been expired or revoked.',
        }),
    });
    await expect(
      performGmailTokenRefresh('revoked-rt', baseConfig)
    ).rejects.toThrow('OAUTH_REAUTH_REQUIRED');
  });

  it('throws generic "Token refresh failed" with the body on non-JSON error', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      text: async () => 'Internal Server Error',
    });
    await expect(performGmailTokenRefresh('rt', baseConfig)).rejects.toThrow(
      /Token refresh failed: Internal Server Error/
    );
  });

  it('throws generic on a JSON error that is not invalid_grant', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      text: async () =>
        JSON.stringify({ error: 'invalid_request', error_description: 'bad' }),
    });
    await expect(performGmailTokenRefresh('rt', baseConfig)).rejects.toThrow(
      /Token refresh failed/
    );
  });

  it('preserves the scope field from the response when present', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'a',
        token_type: 'Bearer',
        expires_in: 60,
        scope: 'gmail.metadata contacts.readonly',
      }),
    });
    const result = await performGmailTokenRefresh('rt', baseConfig);
    expect(result.scope).toBe('gmail.metadata contacts.readonly');
  });
});

describe('buildGmailOAuthConfig', () => {
  // Save/restore the env vars the helper reads. Tests below mutate them
  // freely; afterEach restores so cross-test pollution is impossible.
  let originalClientId: string | undefined;
  let originalClientSecret: string | undefined;

  beforeEach(() => {
    originalClientId = process.env.GOOGLE_CLIENT_ID;
    originalClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  });

  afterEach(() => {
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
    if (originalClientSecret === undefined)
      delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = originalClientSecret;
  });

  it('returns the canonical Google Desktop-app OAuth defaults', () => {
    process.env.GOOGLE_CLIENT_ID = 'env-id';
    const config = buildGmailOAuthConfig();
    expect(config.provider).toBe('gmail');
    expect(config.auth_url).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth'
    );
    expect(config.token_url).toBe('https://oauth2.googleapis.com/token');
    expect(config.scopes).toEqual([
      'https://www.googleapis.com/auth/gmail.metadata',
      'https://www.googleapis.com/auth/contacts.readonly',
      'https://www.googleapis.com/auth/calendar.events.readonly',
      'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
      'https://www.googleapis.com/auth/userinfo.email',
    ]);
  });

  it('returns a fresh scopes array each call (callers can mutate without leaking)', () => {
    const a = buildGmailOAuthConfig();
    const b = buildGmailOAuthConfig();
    expect(a.scopes).not.toBe(b.scopes);
    a.scopes.push('extra');
    expect(b.scopes).not.toContain('extra');
  });

  it('defaults redirect_uri to empty string (caller sets the loopback URI dynamically)', () => {
    process.env.GOOGLE_CLIENT_ID = 'env-id';
    const config = buildGmailOAuthConfig();
    expect(config.redirect_uri).toBe('');
  });

  it('uses credentials.client_id over GOOGLE_CLIENT_ID', () => {
    process.env.GOOGLE_CLIENT_ID = 'env-id';
    const config = buildGmailOAuthConfig({ client_id: 'override-id' });
    expect(config.client_id).toBe('override-id');
  });

  it('uses credentials.client_secret over GOOGLE_CLIENT_SECRET', () => {
    process.env.GOOGLE_CLIENT_SECRET = 'env-secret';
    const config = buildGmailOAuthConfig({ client_secret: 'override-secret' });
    expect(config.client_secret).toBe('override-secret');
  });

  it('uses credentials.redirect_uri when provided', () => {
    const config = buildGmailOAuthConfig({
      redirect_uri: 'http://127.0.0.1:54321/callback',
    });
    expect(config.redirect_uri).toBe('http://127.0.0.1:54321/callback');
  });

  it('falls back to GOOGLE_CLIENT_ID when credentials.client_id is missing', () => {
    process.env.GOOGLE_CLIENT_ID = 'env-id';
    const config = buildGmailOAuthConfig({ client_secret: 'override-secret' });
    expect(config.client_id).toBe('env-id');
  });

  it('falls back to GOOGLE_CLIENT_SECRET when credentials.client_secret is missing', () => {
    process.env.GOOGLE_CLIENT_SECRET = 'env-secret';
    const config = buildGmailOAuthConfig({ client_id: 'override-id' });
    expect(config.client_secret).toBe('env-secret');
  });

  it('returns empty client_id when both credentials and env are missing (Vite-define guard)', () => {
    // The startOAuthFlow guard relies on `config.client_id === ''` to surface
    // the "GOOGLE_CLIENT_ID is empty" error message. This test pins that
    // contract so a future refactor cannot accidentally substitute undefined.
    delete process.env.GOOGLE_CLIENT_ID;
    const config = buildGmailOAuthConfig();
    expect(config.client_id).toBe('');
  });

  it('returns empty client_secret when both credentials and env are missing', () => {
    delete process.env.GOOGLE_CLIENT_SECRET;
    const config = buildGmailOAuthConfig();
    expect(config.client_secret).toBe('');
  });

  it("treats credentials.client_id === '' as missing and falls back to env (Vite-empty-define behavior)", () => {
    // The vite-define-empty-env memory: Vite's define replaces unset env
    // with ''. The `||` fallback chain in buildGmailOAuthConfig must promote
    // env over an empty-string credentials field, otherwise a build with
    // missing GOOGLE_CLIENT_ID at the renderer-side would lock '' even when
    // Node had it. This test pins that semantics.
    process.env.GOOGLE_CLIENT_ID = 'env-id';
    const config = buildGmailOAuthConfig({ client_id: '' });
    expect(config.client_id).toBe('env-id');
  });
});
