// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedInApiHelpers Unit Tests
 *
 * Tests for all exported helpers:
 *   - buildLinkedInAuthHeaders
 *   - fetchLinkedInProfile
 *   - fetchLinkedInEmail
 *   - extractNameFromProfile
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
  fetchLinkedInProfile,
  fetchLinkedInEmail,
  extractNameFromProfile,
  storeTokensInKeychain,
  getTokensFromKeychain,
  getValidAccessToken,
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
    scope: 'r_liteprofile',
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
// fetchLinkedInProfile
// ---------------------------------------------------------------------------

describe('fetchLinkedInProfile', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.clearAllMocks();
  });

  it('returns the profile payload on a successful 200 response', async () => {
    const payload = {
      id: 'profile-123',
      firstName: { localized: { en_US: 'Alice' } },
      lastName: { localized: { en_US: 'Smith' } },
    };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(payload),
    });

    const result = await fetchLinkedInProfile('my-token');

    expect(result.id).toBe('profile-123');
    expect(result.firstName?.localized?.en_US).toBe('Alice');
  });

  it('calls the correct LinkedIn API endpoint', async () => {
    const payload = { id: 'x' };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(payload),
    });

    await fetchLinkedInProfile('my-token');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.linkedin.com/v2/me',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer my-token' }),
      })
    );
  });

  it('throws when the response is not ok', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
    });

    await expect(fetchLinkedInProfile('bad-token')).rejects.toThrow(
      'Failed to get LinkedIn profile'
    );
  });

  it('throws when the payload has no id field', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ notId: 'something' }),
    });

    await expect(fetchLinkedInProfile('my-token')).rejects.toThrow(
      'Unexpected LinkedIn profile payload'
    );
  });

  it('throws when the payload id is not a string', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ id: 42 }),
    });

    await expect(fetchLinkedInProfile('my-token')).rejects.toThrow(
      'Unexpected LinkedIn profile payload'
    );
  });

  it('throws when the payload is null', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(null),
    });

    await expect(fetchLinkedInProfile('my-token')).rejects.toThrow(
      'Unexpected LinkedIn profile payload'
    );
  });
});

// ---------------------------------------------------------------------------
// fetchLinkedInEmail
// ---------------------------------------------------------------------------

describe('fetchLinkedInEmail', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.clearAllMocks();
  });

  it('returns the primary email address on success', async () => {
    const payload = {
      elements: [{ 'handle~': { emailAddress: 'alice@example.com' } }],
    };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(payload),
    });

    const email = await fetchLinkedInEmail('my-token');

    expect(email).toBe('alice@example.com');
  });

  it('calls the email endpoint with proper auth headers', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ elements: [] }),
    });

    await fetchLinkedInEmail('my-token');

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('emailAddress'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer my-token' }),
      })
    );
  });

  it('throws when the response is not ok', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
    });

    await expect(fetchLinkedInEmail('my-token')).rejects.toThrow(
      'Failed to get LinkedIn email'
    );
  });

  it('returns an empty string when elements array is empty', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ elements: [] }),
    });

    const email = await fetchLinkedInEmail('my-token');
    expect(email).toBe('');
  });

  it('returns an empty string when elements is missing', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({}),
    });

    const email = await fetchLinkedInEmail('my-token');
    expect(email).toBe('');
  });
});

// ---------------------------------------------------------------------------
// extractNameFromProfile
// ---------------------------------------------------------------------------

describe('extractNameFromProfile', () => {
  it('returns the full name when both first and last name are present', () => {
    const profile = {
      id: 'x',
      firstName: { localized: { en_US: 'Alice' } },
      lastName: { localized: { en_US: 'Smith' } },
    };
    expect(extractNameFromProfile(profile)).toBe('Alice Smith');
  });

  it('returns just the first name when last name is absent', () => {
    const profile = {
      id: 'x',
      firstName: { localized: { en_US: 'Alice' } },
    };
    expect(extractNameFromProfile(profile)).toBe('Alice');
  });

  it('returns just the last name when first name is absent', () => {
    const profile = {
      id: 'x',
      lastName: { localized: { en_US: 'Smith' } },
    };
    expect(extractNameFromProfile(profile)).toBe('Smith');
  });

  it('returns undefined when both names are absent', () => {
    const profile = { id: 'x' };
    expect(extractNameFromProfile(profile)).toBeUndefined();
  });

  it('returns undefined when both localised fields are empty strings', () => {
    const profile = {
      id: 'x',
      firstName: { localized: { en_US: '' } },
      lastName: { localized: { en_US: '' } },
    };
    expect(extractNameFromProfile(profile)).toBeUndefined();
  });

  it('trims the concatenated name correctly (no leading/trailing spaces)', () => {
    const profile = {
      id: 'x',
      firstName: { localized: { en_US: 'Alice' } },
      lastName: { localized: {} }, // en_US missing
    };
    const name = extractNameFromProfile(profile);
    expect(name).toBe('Alice');
    expect(name?.startsWith(' ')).toBe(false);
    expect(name?.endsWith(' ')).toBe(false);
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
