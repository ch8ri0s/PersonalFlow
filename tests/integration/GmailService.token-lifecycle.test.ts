/**
 * GmailService Token Lifecycle Integration Tests
 *
 * Tests the full token lifecycle:
 * - Store tokens in keychain
 * - Retrieve tokens from keychain
 * - Check authentication status (valid / expired / missing)
 * - Refresh expired tokens via Google token endpoint
 * - Auto-refresh via getValidAccessToken
 * - Reuse existing Integration entity on re-auth
 * - Disconnect cleans up tokens
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GmailService } from '../../src/plugins/gmail/services/GmailService';
import type { OAuthTokens } from '../../src/plugins/gmail/services/GmailService';
import type { EntityService } from '../../src/services/kg/EntityServiceFacade';
import type { SettingsService } from '../../src/services/kg/SettingsService';
import type { SecureStorage } from '../../src/plugins/core/types';
import { withGoogleClientIdEnv } from '../helpers/withGoogleClientIdEnv';

// Mock dependencies
vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn().mockResolvedValue(undefined),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn((str: string) => Buffer.from(str)),
    decryptString: vi.fn((buf: Buffer) => buf.toString()),
  },
  // Complete-enough app export: under isolate:false this per-file mock is
  // shared registry-wide, and electronLogger.ts calls app.isReady() at
  // import (see PreloadAPI.test.ts for the full story).
  app: {
    isPackaged: false,
    isReady: vi.fn(() => false),
    getPath: vi.fn(() => '/mock-path'),
  },
}));

vi.mock('../../src/electron/oauth/OAuthRedirectHandler', () => ({
  OAuthRedirectHandler: {
    getInstance: vi.fn().mockReturnValue({
      startLoopbackServer: vi
        .fn()
        .mockResolvedValue('http://127.0.0.1:54321/callback'),
      registerCallback: vi.fn(),
      unregisterCallback: vi.fn(),
      stopLoopbackServer: vi.fn(),
    }),
  },
}));

// Mock fetch globally
global.fetch = vi.fn();

const INTEGRATION_ID = 'integration-abc-123';
const KEYCHAIN_SERVICE = 'personalflow-gmail-oauth';

function makeTokens(overrides: Partial<OAuthTokens> = {}): OAuthTokens {
  return {
    access_token: 'ya29.test-access-token',
    refresh_token: '1//test-refresh-token',
    token_type: 'Bearer',
    expires_in: 3600,
    expires_at: new Date(Date.now() + 3600 * 1000),
    scope: 'https://www.googleapis.com/auth/gmail.readonly',
    ...overrides,
  };
}

function makeExpiredTokens(overrides: Partial<OAuthTokens> = {}): OAuthTokens {
  return makeTokens({
    access_token: 'ya29.expired-access-token',
    expires_at: new Date(Date.now() - 60 * 1000), // Expired 1 minute ago
    ...overrides,
  });
}

function makeSoonExpiringTokens(): OAuthTokens {
  return makeTokens({
    access_token: 'ya29.soon-expiring',
    expires_at: new Date(Date.now() + 2 * 60 * 1000), // Expires in 2 minutes (within 5-min buffer)
  });
}

describe('GmailService - Token Lifecycle Integration', () => {
  // Sets GOOGLE_CLIENT_ID for each test (required by the OAuth-start guard)
  // and restores the prior value afterwards.
  withGoogleClientIdEnv();

  let gmailService: GmailService;
  let mockEntityService: EntityService;
  let mockSettingsService: SettingsService;
  let mockSecureStorage: SecureStorage;

  beforeEach(() => {
    vi.clearAllMocks();

    mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: INTEGRATION_ID,
          type: 'Integration',
          properties: { provider: 'gmail', status: 'connected' },
        },
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: INTEGRATION_ID,
          type: 'Integration',
          properties: {
            provider: 'gmail',
            status: 'connected',
            client_id: 'test-client-id',
            client_secret: 'test-client-secret',
            redirect_uri: 'http://127.0.0.1:54321/callback',
          },
        },
      }),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [] },
      }),
      deleteEntity: vi.fn().mockResolvedValue({ success: true }),
    } as unknown as EntityService;

    mockSettingsService = {
      getSetting: vi.fn().mockResolvedValue({ success: false }),
      setSetting: vi.fn().mockResolvedValue({ success: true }),
      deleteSetting: vi.fn().mockResolvedValue({ success: true }),
    } as unknown as SettingsService;

    mockSecureStorage = {
      setPassword: vi.fn().mockResolvedValue(undefined),
      getPassword: vi.fn().mockResolvedValue(null),
      deletePassword: vi.fn().mockResolvedValue(true),
    };

    gmailService = new GmailService(
      mockEntityService,
      mockSettingsService,
      mockSecureStorage,
      async () => null
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ──────────────────────────────────────────────────────────────────
  // 1. Store Tokens
  // ──────────────────────────────────────────────────────────────────
  describe('Store tokens', () => {
    it('should store tokens as JSON in the OS keychain', async () => {
      const tokens = makeTokens();

      await (gmailService as any).oauth.tokenStore.store(
        INTEGRATION_ID,
        tokens
      );

      expect(mockSecureStorage.setPassword).toHaveBeenCalledTimes(1);
      expect(mockSecureStorage.setPassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        INTEGRATION_ID,
        expect.any(String)
      );

      // Verify stored JSON is parseable and contains expected fields
      const storedJson = (mockSecureStorage.setPassword as any).mock
        .calls[0][2];
      const parsed = JSON.parse(storedJson);
      expect(parsed.access_token).toBe(tokens.access_token);
      expect(parsed.refresh_token).toBe(tokens.refresh_token);
      expect(parsed.token_type).toBe('Bearer');
      expect(parsed.expires_at).toBeDefined();
    });

    it('should store tokens even without refresh_token', async () => {
      const tokens = makeTokens({ refresh_token: undefined });

      await (gmailService as any).oauth.tokenStore.store(
        INTEGRATION_ID,
        tokens
      );

      const storedJson = (mockSecureStorage.setPassword as any).mock
        .calls[0][2];
      const parsed = JSON.parse(storedJson);
      expect(parsed.access_token).toBe(tokens.access_token);
      expect(parsed.refresh_token).toBeUndefined();
    });

    it('should overwrite previous tokens for the same integration', async () => {
      const tokens1 = makeTokens({ access_token: 'first-token' });
      const tokens2 = makeTokens({ access_token: 'second-token' });

      await (gmailService as any).oauth.tokenStore.store(
        INTEGRATION_ID,
        tokens1
      );
      await (gmailService as any).oauth.tokenStore.store(
        INTEGRATION_ID,
        tokens2
      );

      expect(mockSecureStorage.setPassword).toHaveBeenCalledTimes(2);

      const lastStored = (mockSecureStorage.setPassword as any).mock
        .calls[1][2];
      const parsed = JSON.parse(lastStored);
      expect(parsed.access_token).toBe('second-token');
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // 2. Retrieve Tokens
  // ──────────────────────────────────────────────────────────────────
  describe('Retrieve tokens', () => {
    it('should retrieve and parse tokens from keychain', async () => {
      const tokens = makeTokens();
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokens)
      );

      const retrieved = await (gmailService as any).oauth.tokenStore.get(
        INTEGRATION_ID
      );

      expect(mockSecureStorage.getPassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        INTEGRATION_ID
      );
      expect(retrieved).not.toBeNull();
      expect(retrieved.access_token).toBe(tokens.access_token);
      expect(retrieved.refresh_token).toBe(tokens.refresh_token);
    });

    it('should return null when no tokens exist in keychain', async () => {
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(null);

      const retrieved = await (gmailService as any).oauth.tokenStore.get(
        INTEGRATION_ID
      );

      expect(retrieved).toBeNull();
    });

    it('should return null for corrupted JSON in keychain', async () => {
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        '{bad json{{{not valid'
      );

      const retrieved = await (gmailService as any).oauth.tokenStore.get(
        INTEGRATION_ID
      );

      expect(retrieved).toBeNull();
    });

    it('should return null for empty string in keychain', async () => {
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce('');

      const retrieved = await (gmailService as any).oauth.tokenStore.get(
        INTEGRATION_ID
      );

      // Empty string is falsy, should be treated as no tokens
      expect(retrieved).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // 3. isAuthenticated — Token Validity Checks
  // ──────────────────────────────────────────────────────────────────
  describe('isAuthenticated', () => {
    it('should return true for valid non-expired token', async () => {
      const tokens = makeTokens({
        expires_at: new Date(Date.now() + 30 * 60 * 1000), // 30 minutes
      });
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokens)
      );

      const result = await gmailService.isAuthenticated(INTEGRATION_ID);

      expect(result).toBe(true);
    });

    it('should return false for expired token', async () => {
      const tokens = makeExpiredTokens();
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokens)
      );

      const result = await gmailService.isAuthenticated(INTEGRATION_ID);

      expect(result).toBe(false);
    });

    it('should return false for token expiring within 5-minute buffer', async () => {
      const tokens = makeSoonExpiringTokens();
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokens)
      );

      const result = await gmailService.isAuthenticated(INTEGRATION_ID);

      // Token expires in 2 minutes, but 5-minute buffer means it's considered expired
      expect(result).toBe(false);
    });

    it('should return true for token without expires_at (assumes valid)', async () => {
      const tokens = makeTokens({
        expires_at: undefined,
        expires_in: undefined,
      });
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokens)
      );

      const result = await gmailService.isAuthenticated(INTEGRATION_ID);

      expect(result).toBe(true);
    });

    it('should return false when no tokens in keychain', async () => {
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(null);

      const result = await gmailService.isAuthenticated(INTEGRATION_ID);

      expect(result).toBe(false);
    });

    it('should return false when access_token is empty', async () => {
      const tokens = makeTokens({ access_token: '' });
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokens)
      );

      const result = await gmailService.isAuthenticated(INTEGRATION_ID);

      expect(result).toBe(false);
    });

    it('should handle keychain errors gracefully', async () => {
      (mockSecureStorage.getPassword as any).mockRejectedValueOnce(
        new Error('Keychain locked')
      );

      const result = await gmailService.isAuthenticated(INTEGRATION_ID);

      expect(result).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // 4. Refresh Tokens
  // ──────────────────────────────────────────────────────────────────
  describe('refreshTokens', () => {
    it('should refresh expired tokens and update keychain', async () => {
      const expiredTokens = makeExpiredTokens();

      // Keychain returns expired tokens
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      // Google token endpoint returns new tokens
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'ya29.new-access-token',
          refresh_token: '1//new-refresh-token',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(result.data?.access_token).toBe('ya29.new-access-token');
      expect(result.data?.refresh_token).toBe('1//new-refresh-token');
      expect(result.data?.expires_at).toBeDefined();

      // Verify keychain was updated with new tokens
      expect(mockSecureStorage.setPassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        INTEGRATION_ID,
        expect.any(String)
      );

      const updatedJson = (mockSecureStorage.setPassword as any).mock
        .calls[0][2];
      const parsed = JSON.parse(updatedJson);
      expect(parsed.access_token).toBe('ya29.new-access-token');
    });

    it('should preserve old refresh_token when Google omits it from response', async () => {
      const existingTokens = makeExpiredTokens({
        refresh_token: '1//original-refresh-token',
      });

      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(existingTokens)
      );

      // Google sometimes does not return a new refresh_token on refresh
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'ya29.new-access',
          token_type: 'Bearer',
          expires_in: 3600,
          // No refresh_token in response
        }),
      });

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      expect(result.success).toBe(true);
      // Should fall back to the original refresh_token
      expect(result.data?.refresh_token).toBe('1//original-refresh-token');
    });

    it('should fail when no tokens exist in keychain', async () => {
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(null);

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toContain('No tokens found in keychain');
      // Stale 'connected' entity is reconciled to 'disconnected' so the UI
      // stops offering a Refresh that can never succeed.
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        INTEGRATION_ID,
        expect.objectContaining({ status: 'disconnected' })
      );
    });

    it('should fail when no refresh_token is available', async () => {
      const tokensNoRefresh = makeExpiredTokens({ refresh_token: undefined });
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokensNoRefresh)
      );

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toContain('No refresh token available');
    });

    it('should return OAUTH_REAUTH_REQUIRED when Google returns invalid_grant', async () => {
      const expiredTokens = makeExpiredTokens();
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        text: async () =>
          '{"error":"invalid_grant","error_description":"Token has been revoked"}',
      });

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toBe('OAUTH_REAUTH_REQUIRED');
    });

    it('should fail with generic error when Google returns non-invalid_grant error', async () => {
      const expiredTokens = makeExpiredTokens();
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        text: async () =>
          '{"error":"server_error","error_description":"Internal error"}',
      });

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Token refresh failed');
    });

    it('should fail when integration entity not found', async () => {
      (mockEntityService.getEntity as any).mockResolvedValueOnce({
        success: false,
        error: 'Not found',
      });

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Integration not found');
    });

    it('should send correct parameters to Google token endpoint', async () => {
      const tokens = makeExpiredTokens();
      (mockSecureStorage.getPassword as any)
        .mockResolvedValueOnce(JSON.stringify(tokens)) // OAuth tokens
        .mockResolvedValueOnce('test-client-secret'); // client_secret

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'ya29.new',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      await gmailService.refreshTokens(INTEGRATION_ID);

      expect(global.fetch).toHaveBeenCalledWith(
        'https://oauth2.googleapis.com/token',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        })
      );

      const body = (global.fetch as any).mock.calls[0][1].body;
      expect(body).toContain(
        `refresh_token=${encodeURIComponent(tokens.refresh_token!)}`
      );
      expect(body).toContain('grant_type=refresh_token');
      expect(body).toContain('client_id=test-client-id');
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // 5. getValidAccessToken — Auto-refresh
  // ──────────────────────────────────────────────────────────────────
  describe('getValidAccessToken', () => {
    it('should return access_token directly when not expired', async () => {
      const tokens = makeTokens();
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokens)
      );

      const result = await gmailService.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(result.data).toBe(tokens.access_token);
      // No refresh call should have been made
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('should auto-refresh and return new token when expired', async () => {
      const expiredTokens = makeExpiredTokens();

      // First call: getTokensFromKeychain for getValidAccessToken
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      // Second call: getTokensFromKeychain for refreshTokens
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      // Google returns new tokens
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'ya29.auto-refreshed-token',
          refresh_token: expiredTokens.refresh_token,
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const result = await gmailService.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(result.data).toBe('ya29.auto-refreshed-token');
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('should fail when auto-refresh fails', async () => {
      const expiredTokens = makeExpiredTokens();

      // getTokensFromKeychain for getValidAccessToken
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      // getTokensFromKeychain for refreshTokens
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      // Google returns error
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        text: async () => 'invalid_grant',
      });

      const result = await gmailService.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to refresh tokens');
    });

    it('should fail when no tokens in keychain', async () => {
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(null);

      const result = await gmailService.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toContain('No tokens found in keychain');
      // A vanished token reconciles the stale 'connected' entity flag.
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        INTEGRATION_ID,
        expect.objectContaining({ status: 'disconnected' })
      );
    });

    it('should fail when integration entity not found', async () => {
      (mockEntityService.getEntity as any).mockResolvedValueOnce({
        success: false,
        error: 'Not found',
      });

      const result = await gmailService.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Integration not found');
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // 6. Full Token Lifecycle (end-to-end with mocks)
  // ──────────────────────────────────────────────────────────────────
  describe('Full token lifecycle', () => {
    it('should store → retrieve → validate → refresh → retrieve new tokens', async () => {
      // Step 1: Store tokens in keychain
      const originalTokens = makeTokens({
        access_token: 'ya29.original',
        refresh_token: '1//original-refresh',
        expires_at: new Date(Date.now() + 60 * 60 * 1000),
      });

      await (gmailService as any).oauth.tokenStore.store(
        INTEGRATION_ID,
        originalTokens
      );
      expect(mockSecureStorage.setPassword).toHaveBeenCalledTimes(1);

      // Step 2: Retrieve tokens from keychain
      const storedJson = (mockSecureStorage.setPassword as any).mock
        .calls[0][2];
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(storedJson);

      const retrieved = await (gmailService as any).oauth.tokenStore.get(
        INTEGRATION_ID
      );
      expect(retrieved.access_token).toBe('ya29.original');
      expect(retrieved.refresh_token).toBe('1//original-refresh');

      // Step 3: Validate — token is still valid
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(storedJson);
      const isAuth = await gmailService.isAuthenticated(INTEGRATION_ID);
      expect(isAuth).toBe(true);

      // Step 4: Simulate token expiration by storing expired tokens
      const expiredTokens = makeExpiredTokens({
        refresh_token: '1//original-refresh',
      });
      const expiredJson = JSON.stringify(expiredTokens);

      // Validate again — now expired
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(expiredJson);
      const isAuthExpired = await gmailService.isAuthenticated(INTEGRATION_ID);
      expect(isAuthExpired).toBe(false);

      // Step 5: Refresh tokens
      // refreshTokens calls getTokensFromKeychain
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(expiredJson);

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'ya29.refreshed',
          refresh_token: '1//new-refresh',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const refreshResult = await gmailService.refreshTokens(INTEGRATION_ID);
      expect(refreshResult.success).toBe(true);
      expect(refreshResult.data?.access_token).toBe('ya29.refreshed');

      // Step 6: Verify new tokens were stored in keychain
      expect(mockSecureStorage.setPassword).toHaveBeenCalledTimes(2); // original + refresh
      const refreshedJson = (mockSecureStorage.setPassword as any).mock
        .calls[1][2];
      const refreshedParsed = JSON.parse(refreshedJson);
      expect(refreshedParsed.access_token).toBe('ya29.refreshed');
      expect(refreshedParsed.refresh_token).toBe('1//new-refresh');
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // 7. Reuse Existing Integration Entity
  // ──────────────────────────────────────────────────────────────────
  describe('Integration entity reuse on re-auth', () => {
    it('should reuse existing Integration entity instead of creating a new one', async () => {
      // NOTE: GmailService no longer exposes initialize() — lazy init happens inside methods

      // Simulate existing integration in KG
      (mockEntityService.queryEntities as any).mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: INTEGRATION_ID,
              type: 'Integration',
              properties: { provider: 'gmail', status: 'connected' },
            },
          ],
        },
      });

      await gmailService.startOAuthFlow();

      // Should NOT create a new entity
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();

      // Should update the existing entity
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        INTEGRATION_ID,
        expect.objectContaining({
          status: 'pending',
        })
      );
    });

    it('should create new Integration entity when none exists', async () => {
      // NOTE: GmailService no longer exposes initialize() — lazy init happens inside methods

      // No existing integration
      (mockEntityService.queryEntities as any).mockResolvedValueOnce({
        success: true,
        data: { entities: [] },
      });

      await gmailService.startOAuthFlow();

      // Should create a new entity
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Integration',
        expect.objectContaining({
          provider: 'gmail',
          status: 'pending',
        })
      );
    });

    it('should store tokens under the reused integration ID', async () => {
      // NOTE: GmailService no longer exposes initialize() — lazy init happens inside methods

      // Existing integration
      (mockEntityService.queryEntities as any).mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: INTEGRATION_ID,
              type: 'Integration',
              properties: { provider: 'gmail', status: 'connected' },
            },
          ],
        },
      });

      const result = await gmailService.startOAuthFlow();

      expect(result.success).toBe(true);
      // The returned integration_id should be the existing one
      expect(result.data?.integration_id).toBe(INTEGRATION_ID);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // 8. Disconnect — Cleanup
  // ──────────────────────────────────────────────────────────────────
  describe('Disconnect cleans up tokens', () => {
    it('should delete tokens from keychain on disconnect', async () => {
      const result = await gmailService.disconnect(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(mockSecureStorage.deletePassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        INTEGRATION_ID
      );
    });

    it('should update integration status to disconnected', async () => {
      await gmailService.disconnect(INTEGRATION_ID);

      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        INTEGRATION_ID,
        expect.objectContaining({
          status: 'disconnected',
        })
      );
    });

    it('should revoke consent entities', async () => {
      // Mock consent entities exist
      (mockEntityService.queryEntities as any).mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'consent-1',
              properties: { consent_type: 'gmail_integration', granted: true },
            },
          ],
        },
      });

      await gmailService.disconnect(INTEGRATION_ID);

      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'consent-1',
        expect.objectContaining({
          granted: false,
          revoked_at: expect.any(Date),
        })
      );
    });

    it('should return false for isAuthenticated after disconnect', async () => {
      // After disconnect, keychain returns null
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(null);

      const isAuth = await gmailService.isAuthenticated(INTEGRATION_ID);

      expect(isAuth).toBe(false);
    });
  });

  // ──────────────────────────────────────────────────────────────────
  // 9. Edge Cases
  // ──────────────────────────────────────────────────────────────────
  describe('Edge cases', () => {
    it('should let only one of two concurrent refreshes persist', async () => {
      const expiredTokens = makeExpiredTokens();

      // Both calls get the same expired tokens
      (mockSecureStorage.getPassword as any)
        .mockResolvedValueOnce(JSON.stringify(expiredTokens))
        .mockResolvedValueOnce(JSON.stringify(expiredTokens));

      // Both refreshes succeed
      (global.fetch as any)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'ya29.refresh-1',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'ya29.refresh-2',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        });

      const [result1, result2] = await Promise.all([
        gmailService.refreshTokens(INTEGRATION_ID),
        gmailService.refreshTokens(INTEGRATION_ID),
      ]);

      // The generation guard lets exactly one refresh persist; the loser must
      // report the changed credentials instead of overwriting the winner.
      const results = [result1, result2];
      expect(results.filter((r) => r.success)).toHaveLength(1);
      const loser = results.find((r) => !r.success);
      expect(loser?.error).toContain('OAuth credentials changed');
    });

    it('should handle keychain service failure during refresh', async () => {
      const expiredTokens = makeExpiredTokens();

      // getTokensFromKeychain succeeds
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      // Google returns new tokens
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'ya29.new',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      // But keychain write fails
      (mockSecureStorage.setPassword as any).mockRejectedValueOnce(
        new Error('Failed to save password to keychain')
      );

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      // Should fail because we couldn't persist the new tokens
      expect(result.success).toBe(false);
    });

    it('should handle network timeout during token refresh', async () => {
      const expiredTokens = makeExpiredTokens();

      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredTokens)
      );

      (global.fetch as any).mockRejectedValueOnce(new Error('Network timeout'));

      const result = await gmailService.refreshTokens(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Network timeout');
    });

    it('should handle tokens with string expires_at from keychain', async () => {
      // Keychain stores dates as strings when JSON.stringified
      const futureDate = new Date(Date.now() + 30 * 60 * 1000);
      const tokensWithStringDate = {
        access_token: 'ya29.string-date',
        refresh_token: '1//refresh',
        token_type: 'Bearer',
        expires_at: futureDate.toISOString(), // String, not Date object
      };

      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokensWithStringDate)
      );

      const isAuth = await gmailService.isAuthenticated(INTEGRATION_ID);

      // Should handle string dates properly via new Date() conversion
      expect(isAuth).toBe(true);
    });

    it('should handle getValidAccessToken for token without expires_at', async () => {
      const tokensNoExpiry = makeTokens({
        expires_at: undefined,
        expires_in: undefined,
      });

      // First call: getTokensFromKeychain
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokensNoExpiry)
      );
      // Second call: refreshTokens also reads from keychain
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokensNoExpiry)
      );

      // Mock the token refresh endpoint
      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'ya29.refreshed-token',
          refresh_token: tokensNoExpiry.refresh_token,
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      // Mock mockSecureStorage.setPassword for storing refreshed tokens
      (mockSecureStorage.setPassword as any).mockResolvedValueOnce(undefined);

      const result = await gmailService.getValidAccessToken(INTEGRATION_ID);

      // No expires_at with refresh_token triggers proactive refresh
      expect(result.success).toBe(true);
      expect(result.data).toBe('ya29.refreshed-token');
    });
  });

  describe('isConnected (keychain-aware)', () => {
    const connectedEntity = {
      success: true,
      data: { entities: [{ id: INTEGRATION_ID }] },
    };

    it('returns false when the entity is connected but the keychain has no token', async () => {
      (mockEntityService.queryEntities as any).mockResolvedValueOnce(
        connectedEntity
      );
      // tokenStore.get -> getPassword resolves null (default) => no credential
      const connected = await gmailService.isConnected();

      expect(connected).toBe(false);
    });

    it('returns true when a usable token exists in the keychain', async () => {
      (mockEntityService.queryEntities as any).mockResolvedValueOnce(
        connectedEntity
      );
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify({
          access_token: 'ya29.live-token',
          refresh_token: '1//live-refresh',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
        })
      );

      const connected = await gmailService.isConnected();

      expect(connected).toBe(true);
    });

    it('returns true on a refreshable credential even if the access token is near expiry', async () => {
      (mockEntityService.queryEntities as any).mockResolvedValueOnce(
        connectedEntity
      );
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify({
          access_token: 'ya29.stale',
          refresh_token: '1//live-refresh',
          expires_at: new Date(Date.now() - 1000).toISOString(),
        })
      );

      const connected = await gmailService.isConnected();

      expect(connected).toBe(true);
    });
  });
});
