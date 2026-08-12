// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedInApiHelpers Unit Tests
 *
 * Tests for all exported helpers:
 *   - buildLinkedInAuthHeaders
 *   - fetchLinkedInUserInfo      (OIDC; replaced /v2/me + /v2/emailAddress)
 *   - validateLinkedInIdToken    (OIDC id_token claim checks)
 *   - storeTokensInKeychain
 *   - getTokensFromKeychain
 *   - getValidAccessToken
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---------------------------------------------------------------------------
// Hoist mock handles so they can be referenced inside vi.mock factories
// ---------------------------------------------------------------------------
const { mockSetPassword, mockGetPassword, mockLoggerInfo, mockLoggerError } =
  vi.hoisted(() => ({
    mockSetPassword: vi.fn(),
    mockGetPassword: vi.fn(),
    mockLoggerInfo: vi.fn(),
    mockLoggerError: vi.fn(),
  }));

vi.mock('../../../../../src/utils/keychain', () => ({
  default: {
    setPassword: mockSetPassword,
    getPassword: mockGetPassword,
  },
}));

vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: mockLoggerInfo,
    error: mockLoggerError,
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  buildLinkedInAuthHeaders,
  fetchLinkedInUserInfo,
  validateLinkedInIdToken,
  storeTokensInKeychain,
  getTokensFromKeychain,
  getValidAccessToken,
  LINKEDIN_USERINFO_URL,
  LINKEDIN_OIDC_ISSUER,
} from '../../../../../src/plugins/linkedin/services/LinkedInApiHelpers';
import type { OAuthTokens } from '../../../../../src/plugins/linkedin/services/LinkedInService';

// ---------------------------------------------------------------------------
// Mock SecureStorage (replaces direct keychain usage after plugin extraction)
// ---------------------------------------------------------------------------
const mockSecureStorage = {
  getPassword: mockGetPassword,
  setPassword: mockSetPassword,
  deletePassword: vi.fn(),
};

// ---------------------------------------------------------------------------
// Test data helpers
// ---------------------------------------------------------------------------

function makeTokens(overrides: Partial<OAuthTokens> = {}): OAuthTokens {
  return {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    expires_at: new Date(Date.now() + 3600_000).toISOString(), // 1 hour from now
    token_type: 'Bearer',
    scope: 'openid profile email',
    ...overrides,
  };
}

/** Build an unsigned JWT with the given payload (signature is never checked). */
function makeIdToken(payload: Record<string, unknown>): string {
  const b64 = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'RS256', kid: 'k1' })}.${b64(payload)}.c2lnbmF0dXJl`;
}

const NOW = new Date('2026-01-01T00:00:00Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);

function makeClaims(overrides: Record<string, unknown> = {}) {
  return {
    iss: LINKEDIN_OIDC_ISSUER,
    aud: 'client-abc',
    sub: 'subject-123',
    exp: NOW_SECONDS + 3600,
    iat: NOW_SECONDS - 10,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// buildLinkedInAuthHeaders
// ---------------------------------------------------------------------------

describe('buildLinkedInAuthHeaders', () => {
  it('returns an Authorization header with Bearer prefix', () => {
    const headers = buildLinkedInAuthHeaders('my-token');
    expect(headers.Authorization).toBe('Bearer my-token');
  });

  it('includes the required X-Restli-Protocol-Version header', () => {
    const headers = buildLinkedInAuthHeaders('my-token');
    expect(headers['X-Restli-Protocol-Version']).toBe('2.0.0');
  });

  it('returns exactly two header keys', () => {
    const headers = buildLinkedInAuthHeaders('abc');
    expect(Object.keys(headers)).toHaveLength(2);
  });

  it('embeds the provided access token verbatim', () => {
    const token = 'AQV-abc-123_xyz';
    const headers = buildLinkedInAuthHeaders(token);
    expect(headers.Authorization).toBe(`Bearer ${token}`);
  });
});

// ---------------------------------------------------------------------------
// fetchLinkedInUserInfo (OIDC)
// ---------------------------------------------------------------------------

describe('fetchLinkedInUserInfo', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.clearAllMocks();
  });

  it('returns the full OIDC claim set on a successful 200 response', async () => {
    const payload = {
      sub: 'oidc-sub-123',
      name: 'Alice Smith',
      given_name: 'Alice',
      family_name: 'Smith',
      email: 'alice@example.com',
      email_verified: true,
      picture: 'https://media.licdn.com/dms/image/alice.jpg',
    };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(payload),
    });

    const result = await fetchLinkedInUserInfo('my-token');

    expect(result.sub).toBe('oidc-sub-123');
    expect(result.name).toBe('Alice Smith');
    expect(result.given_name).toBe('Alice');
    expect(result.family_name).toBe('Smith');
    expect(result.email).toBe('alice@example.com');
    expect(result.picture).toBe('https://media.licdn.com/dms/image/alice.jpg');
  });

  it('calls /v2/userinfo — not the retired /v2/me or /v2/emailAddress', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ sub: 'x' }),
    });

    await fetchLinkedInUserInfo('my-token');

    expect(LINKEDIN_USERINFO_URL).toBe('https://api.linkedin.com/v2/userinfo');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.linkedin.com/v2/userinfo',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer my-token' }),
      })
    );
  });

  it('throws with the HTTP status when the response is not ok', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
    });

    await expect(fetchLinkedInUserInfo('bad-token')).rejects.toThrow(
      'Failed to get LinkedIn userinfo: 403 Forbidden'
    );
  });

  it('throws when the payload has no sub claim', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ name: 'Alice' }),
    });

    await expect(fetchLinkedInUserInfo('my-token')).rejects.toThrow(
      'Unexpected LinkedIn userinfo payload: missing "sub"'
    );
  });

  it('throws when sub is not a string', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ sub: 42 }),
    });

    await expect(fetchLinkedInUserInfo('my-token')).rejects.toThrow(
      'missing "sub"'
    );
  });

  it('throws when sub is an empty string', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ sub: '' }),
    });

    await expect(fetchLinkedInUserInfo('my-token')).rejects.toThrow(
      'missing "sub"'
    );
  });

  it('throws when the payload is null', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(null),
    });

    await expect(fetchLinkedInUserInfo('my-token')).rejects.toThrow(
      'Unexpected LinkedIn userinfo payload'
    );
  });
});

// ---------------------------------------------------------------------------
// validateLinkedInIdToken (OIDC)
// ---------------------------------------------------------------------------

describe('validateLinkedInIdToken', () => {
  it('accepts a well-formed token and returns the decoded claims', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(makeClaims()),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(true);
    expect(result.valid && result.claims.sub).toBe('subject-123');
    expect(result.valid && result.claims.iss).toBe(LINKEDIN_OIDC_ISSUER);
    expect(result.valid && result.claims.aud).toBe('client-abc');
  });

  it('accepts an aud array that contains the client_id', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(makeClaims({ aud: ['other-app', 'client-abc'] })),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(true);
  });

  it('rejects a token minted for a different aud', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(makeClaims({ aud: 'someone-elses-app' })),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'id_token aud does not match the configured client_id'
    );
  });

  it('rejects an aud array that does not contain the client_id', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(makeClaims({ aud: ['a', 'b'] })),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toContain('aud');
  });

  it('rejects an expired token (exp beyond the clock-skew allowance)', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(makeClaims({ exp: NOW_SECONDS - 600 })),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'id_token has expired'
    );
  });

  it('tolerates an exp that just passed, within the 300s clock skew', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(makeClaims({ exp: NOW_SECONDS - 60 })),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(true);
  });

  it('rejects a token from an unexpected issuer', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(
        makeClaims({ iss: 'https://evil.example.com/oauth' })
      ),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'Unexpected id_token issuer: https://evil.example.com/oauth'
    );
  });

  it('rejects a token with no exp claim', () => {
    const { exp: _exp, ...noExp } = makeClaims();
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(noExp),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'id_token is missing an expiry (exp)'
    );
  });

  it('rejects a token with no sub claim', () => {
    const { sub: _sub, ...noSub } = makeClaims();
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(noSub),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'id_token is missing a subject (sub)'
    );
  });

  it('rejects a token that is not yet valid (nbf in the future)', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(makeClaims({ nbf: NOW_SECONDS + 3600 })),
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'id_token is not yet valid (nbf)'
    );
  });

  it('rejects a JWT that does not have three segments', () => {
    const result = validateLinkedInIdToken({
      id_token: 'header.payload',
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'Malformed id_token: expected 3 segments'
    );
  });

  it('rejects a JWT whose payload segment is not decodable JSON', () => {
    const result = validateLinkedInIdToken({
      id_token: 'aGVhZGVy.$$$not-base64$$$.c2ln',
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'Malformed id_token: undecodable payload'
    );
  });

  it('rejects a JWT whose payload decodes to a JSON array, not an object', () => {
    const payload = Buffer.from(JSON.stringify([1, 2, 3])).toString(
      'base64url'
    );
    const result = validateLinkedInIdToken({
      id_token: `aGVhZGVy.${payload}.c2ln`,
      client_id: 'client-abc',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'Malformed id_token: undecodable payload'
    );
  });

  it('refuses to validate when no client_id is configured', () => {
    const result = validateLinkedInIdToken({
      id_token: makeIdToken(makeClaims()),
      client_id: '',
      now: NOW,
    });

    expect(result.valid).toBe(false);
    expect(result.valid === false && result.reason).toBe(
      'No client_id configured to validate aud'
    );
  });
});

// ---------------------------------------------------------------------------
// storeTokensInKeychain
// ---------------------------------------------------------------------------

describe('storeTokensInKeychain', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSetPassword.mockResolvedValue(undefined);
  });

  it('calls keychain.setPassword with the correct service name', async () => {
    const tokens = makeTokens();
    await storeTokensInKeychain('integration-abc', tokens, mockSecureStorage);

    expect(mockSetPassword).toHaveBeenCalledWith(
      'personalflow-linkedin-oauth',
      'integration-abc',
      expect.any(String)
    );
  });

  it('serialises the tokens object to JSON', async () => {
    const tokens = makeTokens({ access_token: 'special-token' });
    await storeTokensInKeychain('integration-abc', tokens, mockSecureStorage);

    const storedJson = mockSetPassword.mock.calls[0][2] as string;
    const parsed = JSON.parse(storedJson);
    expect(parsed.access_token).toBe('special-token');
  });

  it('logs an info message after successful storage', async () => {
    const tokens = makeTokens();
    await storeTokensInKeychain('integration-abc', tokens, mockSecureStorage);

    expect(mockLoggerInfo).toHaveBeenCalledWith(
      expect.stringContaining('stored'),
      expect.objectContaining({ integration_id: expect.any(String) })
    );
  });

  it('truncates the integration_id in the log to avoid leaking it fully', async () => {
    const tokens = makeTokens();
    await storeTokensInKeychain(
      'integration-longid-xyz',
      tokens,
      mockSecureStorage
    );

    const logArgs = mockLoggerInfo.mock.calls[0][1] as {
      integration_id: string;
    };
    // Only the first 8 chars + '...' should appear
    expect(logArgs.integration_id).toMatch(/^.{8}\.\.\./);
  });
});

// ---------------------------------------------------------------------------
// getTokensFromKeychain
// ---------------------------------------------------------------------------

describe('getTokensFromKeychain', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns parsed tokens when keychain has valid JSON', async () => {
    const tokens = makeTokens();
    mockGetPassword.mockResolvedValue(JSON.stringify(tokens));

    const result = await getTokensFromKeychain(
      'integration-abc',
      mockSecureStorage
    );

    expect(result).toEqual(tokens);
  });

  it('returns null when no token data exists in keychain', async () => {
    mockGetPassword.mockResolvedValue(null);

    const result = await getTokensFromKeychain(
      'integration-abc',
      mockSecureStorage
    );

    expect(result).toBeNull();
  });

  it('returns null and logs error when stored data is invalid JSON', async () => {
    mockGetPassword.mockResolvedValue('not-valid-json{{{');

    const result = await getTokensFromKeychain(
      'integration-abc',
      mockSecureStorage
    );

    expect(result).toBeNull();
    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.stringContaining('parse'),
      expect.any(Error)
    );
  });

  it('calls keychain.getPassword with the correct service and account', async () => {
    mockGetPassword.mockResolvedValue(null);

    await getTokensFromKeychain('my-integration', mockSecureStorage);

    expect(mockGetPassword).toHaveBeenCalledWith(
      'personalflow-linkedin-oauth',
      'my-integration'
    );
  });
});

// ---------------------------------------------------------------------------
// getValidAccessToken
// ---------------------------------------------------------------------------

describe('getValidAccessToken', () => {
  const integrationId = 'int-001';
  let mockGetEntity: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetEntity = vi.fn().mockResolvedValue({
      success: true,
      data: { id: integrationId },
    });
  });

  it('returns the access token when integration exists and token is valid', async () => {
    const tokens = makeTokens({ access_token: 'valid-access-token' });
    mockGetPassword.mockResolvedValue(JSON.stringify(tokens));

    const result = await getValidAccessToken(
      integrationId,
      mockGetEntity,
      mockSecureStorage
    );

    expect(result.success).toBe(true);
    expect(result.data).toBe('valid-access-token');
  });

  it('returns an error when the integration entity is not found', async () => {
    mockGetEntity.mockResolvedValue({ success: false, data: null });

    const result = await getValidAccessToken(
      integrationId,
      mockGetEntity,
      mockSecureStorage
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('Integration not found');
  });

  it('returns an error when no tokens are stored in keychain', async () => {
    mockGetPassword.mockResolvedValue(null);

    const result = await getValidAccessToken(
      integrationId,
      mockGetEntity,
      mockSecureStorage
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('No tokens found');
  });

  it('returns an error when the access token has expired', async () => {
    const expiredTokens = makeTokens({
      expires_at: new Date(Date.now() - 1000).toISOString(), // 1 second ago
    });
    mockGetPassword.mockResolvedValue(JSON.stringify(expiredTokens));

    const result = await getValidAccessToken(
      integrationId,
      mockGetEntity,
      mockSecureStorage
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('expired');
  });

  it('returns success when expires_at is in the future', async () => {
    const freshTokens = makeTokens({
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    mockGetPassword.mockResolvedValue(JSON.stringify(freshTokens));

    const result = await getValidAccessToken(
      integrationId,
      mockGetEntity,
      mockSecureStorage
    );

    expect(result.success).toBe(true);
  });

  it('returns success when expires_at is absent (no expiry enforced)', async () => {
    const tokensWithoutExpiry = makeTokens({ expires_at: undefined });
    mockGetPassword.mockResolvedValue(JSON.stringify(tokensWithoutExpiry));

    const result = await getValidAccessToken(
      integrationId,
      mockGetEntity,
      mockSecureStorage
    );

    expect(result.success).toBe(true);
  });

  it('returns an error result (not a throw) when getEntity throws', async () => {
    mockGetEntity.mockRejectedValue(new Error('DB connection failed'));

    const result = await getValidAccessToken(
      integrationId,
      mockGetEntity,
      mockSecureStorage
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('DB connection failed');
  });

  it('logs the error before returning the failure result', async () => {
    mockGetPassword.mockResolvedValue(null);

    await getValidAccessToken(integrationId, mockGetEntity, mockSecureStorage);

    expect(mockLoggerError).toHaveBeenCalled();
  });
});
