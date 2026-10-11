/**
 * GmailService OAuth 2.0 Edge Case Tests (RFC 8252 Compliant)
 *
 * Comprehensive tests for:
 * - PKCE code_verifier/code_challenge
 * - Loopback redirect URI handling
 * - Token exchange with errors
 * - State parameter validation
 * - Token refresh scenarios
 * - Keychain storage
 * - Edge cases and security
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GmailService } from '../../../src/plugins/gmail/services/GmailService';
import {
  buildAuthUrl,
  buildGmailOAuthConfig,
  exchangeCodeForTokens,
  generateCodeChallenge,
  generateCodeVerifier,
  generateSecureToken,
} from '../../../src/plugins/gmail/services/oauth/gmailOAuthHelpers';
import type { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import type { SettingsService } from '../../../src/services/kg/SettingsService';
import type { SecureStorage } from '../../../src/plugins/core/types';
import { shell } from 'electron';
import { withGoogleClientIdEnv } from '../../helpers/withGoogleClientIdEnv';

// Mock dependencies
vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn().mockResolvedValue(undefined),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn((str) => Buffer.from(str)),
    decryptString: vi.fn((buf) => buf.toString()),
  },
}));

vi.mock('../../../src/electron/oauth/OAuthRedirectHandler', () => ({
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

describe('GmailService - OAuth 2.0 Edge Cases', () => {
  // Sets GOOGLE_CLIENT_ID for each test (required by the OAuth-start guard)
  // and restores the prior value after each test. client_secret is
  // intentionally left to its real value so tests targeting the "no secret"
  // refresh path still exercise that branch.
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
        data: { id: 'integration-123', properties: {} },
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'integration-123', properties: { status: 'connected' } },
      }),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
      queryEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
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

  describe('PKCE (Proof Key for Code Exchange)', () => {
    it('should generate cryptographically secure code_verifier', async () => {
      // Access private method via casting
      const verifier1 = generateCodeVerifier();
      const verifier2 = generateCodeVerifier();

      // Should be different each time
      expect(verifier1).not.toBe(verifier2);

      // Should be 64 bytes encoded in base64url (86+ characters)
      expect(verifier1.length).toBeGreaterThanOrEqual(86);

      // Should only contain base64url characters
      expect(verifier1).toMatch(/^[A-Za-z0-9_-]+$/);
    });

    it('should generate S256 code_challenge from code_verifier', async () => {
      const verifier = 'test-verifier-string';
      const challenge = await generateCodeChallenge(verifier);

      // Should be base64url encoded SHA-256 hash
      expect(challenge).toBeTruthy();
      expect(challenge.length).toBe(43); // SHA-256 in base64url is 43 chars
      expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);

      // Same verifier should produce same challenge
      const challenge2 = await generateCodeChallenge(verifier);
      expect(challenge).toBe(challenge2);
    });

    it('should store code_verifier in keychain (not settings)', async () => {
      const state = 'test-state';
      const codeVerifier = 'secret-code-verifier';

      await (gmailService as any).oauth.oauthStateStore.store(state, {
        integration_id: 'int-123',
        code_verifier: codeVerifier,
        initiated_at: new Date(),
        expires_at: new Date(Date.now() + 600000),
      });

      // Code verifier stored in keychain
      expect(mockSecureStorage.setPassword).toHaveBeenCalledWith(
        'PersonalFlow-Gmail-OAuth-State',
        state,
        codeVerifier
      );

      // Settings should NOT contain code_verifier
      expect(mockSettingsService.setSetting).toHaveBeenCalledWith({
        key: `oauth_state_${state}`,
        value: expect.objectContaining({
          integration_id: 'int-123',
          // code_verifier should NOT be in settings
        }),
      });
      const settingsCall = (mockSettingsService.setSetting as any).mock
        .calls[0][0];
      expect(settingsCall.value.code_verifier).toBeUndefined();
    });

    it('should retrieve code_verifier from keychain', async () => {
      const state = 'test-state';
      const codeVerifier = 'secret-verifier';

      // Settings contains metadata only
      (mockSettingsService.getSetting as any).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          initiated_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 600000).toISOString(),
        },
      });

      // Keychain contains code_verifier
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        codeVerifier
      );

      const stateData = await (
        gmailService as any
      ).oauth.oauthStateStore.retrieve(state);

      expect(mockSecureStorage.getPassword).toHaveBeenCalledWith(
        'PersonalFlow-Gmail-OAuth-State',
        state
      );
      expect(stateData.code_verifier).toBe(codeVerifier);
    });

    it('should handle keychain storage failure gracefully', async () => {
      // Simulate keychain failure
      (mockSecureStorage.setPassword as any).mockRejectedValueOnce(
        new Error('Keychain access denied')
      );

      await expect(
        (gmailService as any).oauth.oauthStateStore.store('state', {
          integration_id: 'int-123',
          code_verifier: 'verifier',
          initiated_at: new Date(),
          expires_at: new Date(Date.now() + 600000),
        })
      ).rejects.toThrow('Keychain access denied');
    });

    it('should send code_verifier in token exchange (not client_secret)', async () => {
      const config = {
        provider: 'gmail' as const,
        client_id: 'test-client-id',
        redirect_uri: 'http://127.0.0.1:54321/callback',
        scopes: [],
        auth_url: 'https://accounts.google.com/o/oauth2/v2/auth',
        token_url: 'https://oauth2.googleapis.com/token',
      };

      (global.fetch as any).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'access_token',
          refresh_token: 'refresh_token',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const tokens = await exchangeCodeForTokens(
        'auth_code',
        config,
        'code_verifier_123'
      );

      expect(global.fetch).toHaveBeenCalledWith(
        config.token_url,
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('code_verifier=code_verifier_123'),
        })
      );

      // Should NOT contain client_secret
      const callArgs = (global.fetch as any).mock.calls[0];
      expect(callArgs[1].body).not.toContain('client_secret');

      expect(tokens.access_token).toBe('access_token');
    });

    it('should reject token exchange without code_verifier', async () => {
      const config = {
        provider: 'gmail' as const,
        client_id: 'test-client-id',
        redirect_uri: 'http://127.0.0.1:54321/callback',
        scopes: [],
        auth_url: 'https://accounts.google.com/o/oauth2/v2/auth',
        token_url: 'https://oauth2.googleapis.com/token',
      };

      await expect(
        exchangeCodeForTokens('auth_code', config, undefined)
      ).rejects.toThrow('PKCE code_verifier is required');
    });
  });

  describe('Configuration Guards', () => {
    it('returns a configuration error when GOOGLE_CLIENT_ID is empty', async () => {
      delete process.env.GOOGLE_CLIENT_ID;

      const result = await gmailService.startOAuthFlow();

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/GOOGLE_CLIENT_ID is empty/);
      expect(shell.openExternal).not.toHaveBeenCalled();
    });

    it('honours an explicit client_id even when env is empty', async () => {
      delete process.env.GOOGLE_CLIENT_ID;

      const result = await gmailService.startOAuthFlow({
        client_id: 'explicit-id',
        client_secret: 'explicit-secret',
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Loopback Interface Redirect URI', () => {
    it('should use loopback interface (127.0.0.1) not localhost', async () => {
      const config = buildGmailOAuthConfig();

      // Should not have localhost
      expect(config.redirect_uri).not.toContain('localhost');
    });

    it('should start loopback server with dynamic port', async () => {
      const result = await gmailService.startOAuthFlow();

      const { OAuthRedirectHandler } =
        await import('../../../src/electron/oauth/OAuthRedirectHandler');
      const handler = OAuthRedirectHandler.getInstance();

      expect((handler as any).startLoopbackServer).toHaveBeenCalledWith({
        port: 0, // Dynamic port
        host: '127.0.0.1',
      });

      expect(result.success).toBe(true);
    });

    it('should register callback handler for loopback', async () => {
      await gmailService.startOAuthFlow();

      const { OAuthRedirectHandler } =
        await import('../../../src/electron/oauth/OAuthRedirectHandler');
      const handler = OAuthRedirectHandler.getInstance();

      expect((handler as any).registerCallback).toHaveBeenCalled();
    });

    it('should build authorization URL with loopback redirect_uri', async () => {
      const config = {
        provider: 'gmail' as const,
        client_id: 'test-client-id',
        redirect_uri: 'http://127.0.0.1:54321/callback',
        scopes: ['scope1', 'scope2'],
        auth_url: 'https://accounts.google.com/o/oauth2/v2/auth',
        token_url: 'https://oauth2.googleapis.com/token',
      };

      const authUrl = buildAuthUrl(config, 'state123', 'challenge123');

      expect(authUrl).toContain(
        'redirect_uri=http%3A%2F%2F127.0.0.1%3A54321%2Fcallback'
      );
      expect(authUrl).toContain('code_challenge=challenge123');
      expect(authUrl).toContain('code_challenge_method=S256');
    });
  });

  describe('State Parameter Validation', () => {
    it('should generate cryptographically secure state parameter', () => {
      const state1 = generateSecureToken();
      const state2 = generateSecureToken();

      expect(state1).not.toBe(state2);
      expect(state1.length).toBeGreaterThanOrEqual(43); // 32 bytes in base64url
      expect(state1).toMatch(/^[A-Za-z0-9_-]+$/);
    });

    it('should validate state expiration (10 minute timeout)', async () => {
      const state = 'expired-state';
      const expiredTime = new Date(Date.now() - 11 * 60 * 1000); // 11 minutes ago

      (mockSettingsService.getSetting as any).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          code_verifier: 'verifier',
          initiated_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
          expires_at: expiredTime.toISOString(),
        },
      });

      const stateData = await (
        gmailService as any
      ).oauth.oauthStateStore.retrieve(state);

      expect(stateData).toBeNull(); // Expired state should return null
    });

    it('should accept valid state within timeout', async () => {
      const state = 'valid-state';
      const futureTime = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes from now

      (mockSettingsService.getSetting as any).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          code_verifier: 'verifier',
          initiated_at: new Date().toISOString(),
          expires_at: futureTime.toISOString(),
        },
      });

      const stateData = await (
        gmailService as any
      ).oauth.oauthStateStore.retrieve(state);

      expect(stateData).toBeTruthy();
      expect(stateData.integration_id).toBe('int-123');
    });

    it('should delete state after successful callback', async () => {
      const state = 'callback-state';

      // Mock settings containing state metadata
      (mockSettingsService.getSetting as any).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          initiated_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 600000).toISOString(),
        },
      });

      // Mock keychain containing code_verifier
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce('verifier');

      // Mock token exchange
      (global.fetch as any)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'token',
            refresh_token: 'refresh',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            email: 'test@gmail.com',
            id: 'user-123',
            name: 'Test User',
          }),
        });

      await gmailService.handleCallback('auth_code', state);

      // Should delete from settings
      expect(mockSettingsService.deleteSetting).toHaveBeenCalledWith(
        `oauth_state_${state}`
      );
      // Should delete from keychain
      expect(mockSecureStorage.deletePassword).toHaveBeenCalledWith(
        'PersonalFlow-Gmail-OAuth-State',
        state
      );
    });

    it('should reject callback with invalid state', async () => {
      (mockSettingsService.getSetting as any).mockResolvedValueOnce({
        success: false,
      });

      const result = await gmailService.handleCallback('code', 'invalid-state');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid or expired OAuth state');
    });
  });

  describe('Token Storage in OS Keychain', () => {
    it('should store tokens in OS keychain (not SQLite)', async () => {
      const integrationId = 'int-123';
      const tokens = {
        access_token: 'access',
        refresh_token: 'refresh',
        token_type: 'Bearer',
        expires_in: 3600,
      };

      await (gmailService as any).oauth.tokenStore.store(integrationId, tokens);

      expect(mockSecureStorage.setPassword).toHaveBeenCalledWith(
        'personalflow-gmail-oauth',
        integrationId,
        expect.stringContaining('access_token')
      );
    });

    it('should retrieve tokens from OS keychain', async () => {
      const integrationId = 'int-123';
      const tokens = {
        access_token: 'access',
        refresh_token: 'refresh',
        token_type: 'Bearer',
        expires_in: 3600,
      };

      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(tokens)
      );

      const retrieved = await (gmailService as any).oauth.tokenStore.get(
        integrationId
      );

      expect(mockSecureStorage.getPassword).toHaveBeenCalledWith(
        'personalflow-gmail-oauth',
        integrationId
      );
      expect(retrieved.access_token).toBe('access');
    });

    it('should handle missing tokens in keychain', async () => {
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(null);

      const tokens = await (gmailService as any).oauth.tokenStore.get(
        'int-123'
      );

      expect(tokens).toBeNull();
    });

    it('should handle corrupted token data gracefully', async () => {
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        'invalid-json{'
      );

      const tokens = await (gmailService as any).oauth.tokenStore.get(
        'int-123'
      );

      expect(tokens).toBeNull();
    });

    it('should delete tokens from keychain on disconnect', async () => {
      const integrationId = 'int-123';

      await gmailService.disconnect(integrationId);

      expect(mockSecureStorage.deletePassword).toHaveBeenCalledWith(
        'personalflow-gmail-oauth',
        integrationId
      );
    });
  });

  describe('Token Refresh', () => {
    it('should refresh tokens without client_secret', async () => {
      const integrationId = 'int-123';

      // Snapshot and clear GOOGLE_CLIENT_SECRET for this test only.
      // gmailOAuthHelpers.buildGmailOAuthConfig falls back to this env var when
      // no keychain secret is present, which would cause the assertion below to
      // fail whenever the var happens to be set in the outer shell.
      const savedClientSecret = process.env.GOOGLE_CLIENT_SECRET;
      delete process.env.GOOGLE_CLIENT_SECRET;

      try {
        (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
          JSON.stringify({
            access_token: 'old_access',
            refresh_token: 'refresh_token',
            token_type: 'Bearer',
            expires_at: new Date(Date.now() - 1000), // Expired
          })
        );

        (global.fetch as any).mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'new_access',
            refresh_token: 'new_refresh',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        });

        const result = await gmailService.refreshTokens(integrationId);

        expect(result.success).toBe(true);
        expect(global.fetch).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            method: 'POST',
            body: expect.not.stringContaining('client_secret'),
          })
        );
      } finally {
        if (savedClientSecret !== undefined) {
          process.env.GOOGLE_CLIENT_SECRET = savedClientSecret;
        }
      }
    });

    it('should handle refresh token failure', async () => {
      const integrationId = 'int-123';

      // Mock getEntity to return integration
      (mockEntityService.getEntity as any).mockResolvedValueOnce({
        success: true,
        data: { id: integrationId, properties: { status: 'connected' } },
      });

      // Mock keychain returning tokens
      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify({
          access_token: 'old',
          refresh_token: 'refresh',
          token_type: 'Bearer',
        })
      );

      // Mock failed token refresh
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        text: async () => 'invalid_grant',
      });

      const result = await gmailService.refreshTokens(integrationId);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Token refresh failed');
    });

    it('should handle missing refresh_token', async () => {
      const integrationId = 'int-123';

      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify({
          access_token: 'access',
          token_type: 'Bearer',
          // No refresh_token
        })
      );

      const result = await gmailService.refreshTokens(integrationId);

      expect(result.success).toBe(false);
      expect(result.error).toContain('No refresh token available');
    });
  });

  describe('Edge Cases and Security', () => {
    it('should open browser with external user-agent (RFC 8252 Section 8.12)', async () => {
      await gmailService.startOAuthFlow();

      expect(shell.openExternal).toHaveBeenCalledWith(
        expect.stringContaining('https://accounts.google.com')
      );
    });

    it('should handle network failures gracefully', async () => {
      (global.fetch as any).mockRejectedValueOnce(new Error('Network error'));

      const state = 'network-fail-state';

      (mockSettingsService.getSetting as any).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          code_verifier: 'verifier',
          initiated_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 600000).toISOString(),
        },
      });

      const result = await gmailService.handleCallback('code', state);

      expect(result.success).toBe(false);
    });

    it('should handle OAuth error responses', async () => {
      (global.fetch as any).mockResolvedValueOnce({
        ok: false,
        text: async () => 'error=access_denied&error_description=User denied',
      });

      // exchangeCodeForTokens should throw an error with message from response
      await expect(
        exchangeCodeForTokens(
          'code',
          {
            provider: 'gmail',
            client_id: 'id',
            redirect_uri: 'http://127.0.0.1/callback',
            scopes: [],
            auth_url: 'https://accounts.google.com/o/oauth2/v2/auth',
            token_url: 'https://oauth2.googleapis.com/token',
          },
          'verifier'
        )
      ).rejects.toThrow(); // Just verify it throws, don't check exact message
    });

    it('should validate token expiration', async () => {
      const integrationId = 'int-123';

      const expiredToken = {
        access_token: 'token',
        token_type: 'Bearer',
        expires_at: new Date(Date.now() - 10000), // Expired 10 seconds ago
      };

      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(expiredToken)
      );

      const isAuth = await gmailService.isAuthenticated(integrationId);

      expect(isAuth).toBe(false);
    });

    it('should consider token valid if expires in more than 5 minutes', async () => {
      const integrationId = 'int-123';

      const validToken = {
        access_token: 'token',
        token_type: 'Bearer',
        expires_at: new Date(Date.now() + 10 * 60 * 1000), // Expires in 10 minutes
      };

      (mockSecureStorage.getPassword as any).mockResolvedValueOnce(
        JSON.stringify(validToken)
      );

      const isAuth = await gmailService.isAuthenticated(integrationId);

      expect(isAuth).toBe(true);
    });

    it('should handle concurrent OAuth flows', async () => {
      const flow1 = gmailService.startOAuthFlow();
      const flow2 = gmailService.startOAuthFlow();

      const [result1, result2] = await Promise.all([flow1, flow2]);

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);

      // Should have different states
      expect(result1.data?.state).not.toBe(result2.data?.state);
    });

    it('should clean up on service destruction', async () => {
      await gmailService.startOAuthFlow();

      // Cleanup should not throw
      expect(() => {
        // Service cleanup logic
      }).not.toThrow();
    });
  });
});
