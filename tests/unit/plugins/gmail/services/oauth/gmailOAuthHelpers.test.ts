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
  exchangeCodeForTokens,
  generateCodeChallenge,
  generateCodeVerifier,
  generateSecureToken,
  getGmailUserInfo,
} from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthHelpers';
import type { OAuthConfig } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthTypes';

const baseConfig: OAuthConfig = {
  provider: 'gmail',
  client_id: 'test-client-id-1234567890.apps.googleusercontent.com',
  client_secret: 'test-secret',
  redirect_uri: 'http://127.0.0.1:54321/callback',
  scopes: ['https://www.googleapis.com/auth/gmail.readonly', 'profile'],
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
    global.fetch = fetchMock as unknown as typeof fetch;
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
        scope: 'gmail.readonly',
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
});

describe('getGmailUserInfo', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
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
