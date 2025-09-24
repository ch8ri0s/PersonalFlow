import { describe, it, expect, beforeEach, vi, beforeAll, afterEach } from 'vitest';
import { LinkedInAuthenticationService } from '../../../../src/services/linkedin/LinkedInAuthenticationService';
import { LinkedInCredentialManager } from '../../../../src/services/linkedin/credentials/LinkedInCredentialManager';
import { OAuthCallbackServer } from '../../../../src/services/oauth/shared/OAuthCallbackServer';
import { OAuthSecurityValidator } from '../../../../src/services/oauth/shared/OAuthSecurityValidator';
import { pkceManager } from '../../../../src/services/oauth/shared/OAuthPKCEManager';
import { IOAuthProvider, OAuthTokens, OAuthConnectionStatus } from '../../../../src/services/oauth/interfaces/IOAuthProvider';
import { ServiceResult } from '../../../../src/types/services';
import { logger } from '../../../../src/utils/logger';

vi.mock('../../../../src/services/linkedin/credentials/LinkedInCredentialManager');
vi.mock('../../../../src/services/oauth/shared/OAuthCallbackServer');
vi.mock('../../../../src/services/oauth/shared/OAuthSecurityValidator');
vi.mock('../../../../src/services/oauth/shared/OAuthPKCEManager', () => ({
  pkceManager: {
    generatePKCEChallenge: vi.fn(),
    getAuthorizationParams: vi.fn(),
    storePendingVerifier: vi.fn(),
    getTokenExchangeParams: vi.fn(),
    clearAllVerifiers: vi.fn()
  }
}));
vi.mock('../../../../src/utils/logger');
vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn().mockResolvedValue(undefined)
  }
}));

describe('LinkedInAuthenticationService', () => {
  let authService: LinkedInAuthenticationService;
  let mockCredentialManager: vi.Mocked<LinkedInCredentialManager>;
  let mockCallbackServer: vi.Mocked<OAuthCallbackServer>;
  let mockSecurityValidator: vi.Mocked<OAuthSecurityValidator>;
  let mockPkceManager: typeof pkceManager;
  const mockLogger = vi.mocked(logger);

  beforeAll(() => {
    // Set up required environment variables
    process.env.LINKEDIN_CLIENT_ID = 'test-linkedin-client-id';
    process.env.LINKEDIN_CLIENT_SECRET = 'test-linkedin-client-secret';
    process.env.LINKEDIN_REDIRECT_URI = 'http://localhost:8080/auth/linkedin/callback';
  });

  beforeEach(() => {
    vi.clearAllMocks();

    mockCredentialManager = {
      saveCredentials: vi.fn().mockResolvedValue({ success: true, data: null }),
      loadStoredCredentials: vi.fn().mockResolvedValue({ success: true, data: null }),
      getCredentials: vi.fn().mockReturnValue(null),
      getConnectionStatus: vi.fn().mockResolvedValue({
        success: true,
        data: { isConnected: false, provider: 'linkedin' }
      }),
      clearCredentials: vi.fn().mockResolvedValue({ success: true }),
      hasValidCredentials: vi.fn().mockReturnValue(false),
      updateUserInfo: vi.fn().mockResolvedValue({ success: true })
    } as any;

    mockCallbackServer = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
      getPort: vi.fn().mockReturnValue(8080)
    } as any;

    mockSecurityValidator = {
      generateOAuthState: vi.fn().mockReturnValue('test-linkedin-state'),
      validateOAuthState: vi.fn().mockReturnValue(true),
      validateRedirectUri: vi.fn().mockReturnValue(true),
      validateCallbackRequest: vi.fn().mockReturnValue(null),
      clearPendingOAuthState: vi.fn(),
      hasPendingOAuthState: vi.fn().mockReturnValue(false),
      getAllowedRedirectUris: vi.fn().mockReturnValue(['http://localhost:8080/auth/linkedin/callback'])
    } as any;

    mockPkceManager = vi.mocked(pkceManager);
    mockPkceManager.generatePKCEChallenge.mockReturnValue({
      verifier: 'test-linkedin-verifier',
      challenge: 'test-linkedin-challenge',
      method: 'S256'
    });
    mockPkceManager.getAuthorizationParams.mockReturnValue({
      code_challenge: 'test-linkedin-challenge',
      code_challenge_method: 'S256'
    });
    mockPkceManager.getTokenExchangeParams.mockReturnValue({
      code_verifier: 'test-linkedin-verifier'
    });

    // Mock constructors
    vi.mocked(LinkedInCredentialManager).mockReturnValue(mockCredentialManager);
    vi.mocked(OAuthCallbackServer).mockReturnValue(mockCallbackServer);
    vi.mocked(OAuthSecurityValidator).mockReturnValue(mockSecurityValidator);

    authService = new LinkedInAuthenticationService();
  });

  afterEach(() => {
    // Clean up environment variables
    delete process.env.NODE_ENV;
  });

  describe('Constructor and IOAuthProvider Interface', () => {
    it('should implement IOAuthProvider interface correctly', () => {
      expect(authService.providerName).toBe('linkedin');
    });

    it('should initialize with required dependencies', () => {
      expect(LinkedInCredentialManager).toHaveBeenCalledTimes(1);
      expect(OAuthCallbackServer).toHaveBeenCalledWith(mockSecurityValidator);
      expect(OAuthSecurityValidator).toHaveBeenCalledTimes(1);
    });
  });

  describe('initialize', () => {
    it('should initialize successfully with valid OAuth configuration', async () => {
      const result = await authService.initialize();

      expect(result?.success).toBe(true);
      expect(mockCredentialManager.loadStoredCredentials).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith(
        'LinkedIn authentication service initialized successfully'
      );
    });

    it('should handle missing OAuth credentials gracefully', async () => {
      delete process.env.LINKEDIN_CLIENT_ID;

      const newAuthService = new LinkedInAuthenticationService();
      const result = await newAuthService.initialize();

      expect(result?.success).toBe(false);
      expect(result?.error).toContain('LinkedIn OAuth not configured');
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'LinkedIn OAuth credentials not configured',
        expect.objectContaining({
          hasClientId: false,
          hasClientSecret: true
        })
      );
    });

    it('should handle credential loading errors', async () => {
      mockCredentialManager.loadStoredCredentials.mockResolvedValue({
        success: false,
        error: 'Failed to load credentials'
      });

      const result = await authService.initialize();

      expect(result?.success).toBe(false);
      expect(result?.error).toContain('Failed to load credentials');
    });

    it('should validate redirect URI during initialization', async () => {
      mockSecurityValidator.validateRedirectUri.mockReturnValue(false);

      const result = await authService.initialize();

      expect(result?.success).toBe(false);
      expect(result?.error).toContain('Invalid redirect URI');
    });
  });

  describe('startOAuthFlow', () => {
    beforeEach(async () => {
      await authService.initialize();
    });

    it('should start OAuth flow with PKCE successfully', async () => {
      const result = await authService.startOAuthFlow({ usePKCE: true });

      expect(result.success).toBe(true);
      expect(result.data).toMatch(/https:\/\/www\.linkedin\.com\/oauth\/v2\/authorization/);

      expect(mockCallbackServer.start).toHaveBeenCalled();
      expect(mockSecurityValidator.generateOAuthState).toHaveBeenCalled();
      expect(mockPkceManager.generatePKCEChallenge).toHaveBeenCalled();
      expect(mockPkceManager.storePendingVerifier).toHaveBeenCalledWith(
        'test-linkedin-state',
        'test-linkedin-verifier'
      );
    });

    it('should start OAuth flow without PKCE', async () => {
      const result = await authService.startOAuthFlow({ usePKCE: false });

      expect(result.success).toBe(true);
      expect(result.data).toMatch(/https:\/\/www\.linkedin\.com\/oauth\/v2\/authorization/);

      expect(mockPkceManager.generatePKCEChallenge).not.toHaveBeenCalled();
      expect(mockSecurityValidator.generateOAuthState).toHaveBeenCalled();
    });

    it('should include additional parameters in OAuth URL', async () => {
      const result = await authService.startOAuthFlow({
        additionalParams: {
          custom_param: 'custom_value',
          another_param: 'another_value'
        }
      });

      expect(result.success).toBe(true);
      expect(result.data).toContain('custom_param=custom_value');
      expect(result.data).toContain('another_param=another_value');
    });

    it('should open authorization URL in browser', async () => {
      const { shell } = await import('electron');

      const result = await authService.startOAuthFlow();

      expect(shell.openExternal).toHaveBeenCalledWith(result.data);
      expect(mockLogger.info).toHaveBeenCalledWith(
        'LinkedIn OAuth URL opened in browser successfully'
      );
    });

    it('should handle browser open failure gracefully', async () => {
      const { shell } = await import('electron');
      vi.mocked(shell.openExternal).mockRejectedValue(new Error('Browser error'));

      const result = await authService.startOAuthFlow();

      expect(result.success).toBe(true); // Should still succeed even if browser fails
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Failed to open LinkedIn OAuth URL in browser',
        expect.objectContaining({ error: expect.any(Error) })
      );
    });

    it('should fail when not initialized', async () => {
      delete process.env.LINKEDIN_CLIENT_ID;
      const uninitializedAuthService = new LinkedInAuthenticationService();

      const result = await uninitializedAuthService.startOAuthFlow();

      expect(result.success).toBe(false);
      expect(result.error).toContain('LinkedIn OAuth not configured');
    });

    it('should include correct LinkedIn scopes', async () => {
      const result = await authService.startOAuthFlow();

      expect(result.data).toContain('scope=r_liteprofile%20r_emailaddress');
    });

    it('should use custom state parameter when provided', async () => {
      const customState = 'custom-state-123';

      const result = await authService.startOAuthFlow({ state: customState });

      expect(result.data).toContain(`state=${customState}`);
      expect(mockSecurityValidator.generateOAuthState).not.toHaveBeenCalled();
    });
  });

  describe('handleOAuthCallback', () => {
    beforeEach(async () => {
      await authService.initialize();
    });

    it('should handle OAuth callback successfully with PKCE', async () => {
      const authCode = 'test-linkedin-code';
      const mockTokens: OAuthTokens = {
        access_token: 'linkedin-access-token',
        token_type: 'Bearer',
        expires_in: 5184000
      };

      // Mock fetch for token exchange
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockTokens)
      });

      mockPkceManager.getTokenExchangeParams.mockReturnValue({
        code_verifier: 'test-linkedin-verifier'
      });

      const result = await authService.handleOAuthCallback(authCode, 'test-linkedin-state');

      expect(result.success).toBe(true);
      expect(mockCredentialManager.saveCredentials).toHaveBeenCalledWith(mockTokens);
      expect(mockLogger.info).toHaveBeenCalledWith(
        'LinkedIn OAuth callback handled successfully'
      );
    });

    it('should handle OAuth callback without PKCE', async () => {
      const authCode = 'test-linkedin-code';
      const mockTokens: OAuthTokens = {
        access_token: 'linkedin-access-token',
        token_type: 'Bearer',
        expires_in: 5184000
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockTokens)
      });

      mockPkceManager.getTokenExchangeParams.mockReturnValue(null);

      const result = await authService.handleOAuthCallback(authCode, 'test-linkedin-state');

      expect(result.success).toBe(true);
      expect(mockCredentialManager.saveCredentials).toHaveBeenCalledWith(mockTokens);
    });

    it('should validate state parameter', async () => {
      mockSecurityValidator.validateOAuthState.mockReturnValue(false);

      const result = await authService.handleOAuthCallback('code', 'invalid-state');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid state parameter');
      expect(mockLogger.error).toHaveBeenCalledWith('Invalid OAuth state parameter');
    });

    it('should handle token exchange failure', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: () => Promise.resolve('Bad Request')
      });

      const result = await authService.handleOAuthCallback('code', 'valid-state');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Token exchange failed');
      expect(mockLogger.error).toHaveBeenCalledWith(
        'LinkedIn token exchange failed',
        expect.objectContaining({
          status: 400,
          error: 'Bad Request'
        })
      );
    });

    it('should handle network errors during token exchange', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      const result = await authService.handleOAuthCallback('code', 'valid-state');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Token exchange failed');
      expect(mockLogger.error).toHaveBeenCalledWith(
        'LinkedIn token exchange error',
        expect.objectContaining({ error: expect.any(Error) })
      );
    });

    it('should handle credential save failure', async () => {
      const mockTokens: OAuthTokens = {
        access_token: 'linkedin-access-token',
        token_type: 'Bearer',
        expires_in: 5184000
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockTokens)
      });

      mockCredentialManager.saveCredentials.mockResolvedValue({
        success: false,
        error: 'Storage failed'
      });

      const result = await authService.handleOAuthCallback('code', 'valid-state');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to save credentials: Storage failed');
    });
  });

  describe('getConnectionStatus', () => {
    it('should return connection status from credential manager', async () => {
      const mockStatus: OAuthConnectionStatus = {
        isConnected: true,
        userEmail: 'user@linkedin.com',
        userName: 'LinkedIn User',
        lastConnected: new Date(),
        tokenExpiry: new Date(Date.now() + 5184000000),
        scopes: ['r_liteprofile', 'r_emailaddress'],
        provider: 'linkedin'
      };

      mockCredentialManager.getConnectionStatus.mockResolvedValue({
        success: true,
        data: mockStatus
      });

      const result = await authService.getConnectionStatus();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockStatus);
    });

    it('should handle credential manager errors', async () => {
      mockCredentialManager.getConnectionStatus.mockResolvedValue({
        success: false,
        error: 'Connection check failed'
      });

      const result = await authService.getConnectionStatus();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Connection check failed');
    });
  });

  describe('disconnect', () => {
    it('should disconnect and clear credentials', async () => {
      const result = await authService.disconnect({ clearLocalData: true });

      expect(result.success).toBe(true);
      expect(mockCredentialManager.clearCredentials).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith('LinkedIn OAuth disconnected successfully');
    });

    it('should handle disconnect errors', async () => {
      mockCredentialManager.clearCredentials.mockResolvedValue({
        success: false,
        error: 'Clear failed'
      });

      const result = await authService.disconnect();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Clear failed');
    });

    it('should stop callback server during disconnect', async () => {
      await authService.disconnect();

      expect(mockCallbackServer.stop).toHaveBeenCalled();
    });
  });

  describe('getAccessToken', () => {
    it('should return access token when available', async () => {
      const mockCredentials: OAuthTokens = {
        access_token: 'linkedin-access-token',
        token_type: 'Bearer',
        expires_in: 5184000
      };

      mockCredentialManager.getCredentials.mockReturnValue(mockCredentials);
      mockCredentialManager.hasValidCredentials.mockReturnValue(true);

      const token = await authService.getAccessToken();

      expect(token).toBe('linkedin-access-token');
    });

    it('should return null when no valid credentials', async () => {
      mockCredentialManager.hasValidCredentials.mockReturnValue(false);

      const token = await authService.getAccessToken();

      expect(token).toBeNull();
    });

    it('should return null when access token is missing', async () => {
      const mockCredentials: OAuthTokens = {
        access_token: '',
        token_type: 'Bearer',
        expires_in: 5184000
      };

      mockCredentialManager.getCredentials.mockReturnValue(mockCredentials);
      mockCredentialManager.hasValidCredentials.mockReturnValue(false);

      const token = await authService.getAccessToken();

      expect(token).toBeNull();
    });
  });

  describe('shutdown', () => {
    it('should shutdown gracefully', async () => {
      await authService.shutdown();

      expect(mockCallbackServer.stop).toHaveBeenCalled();
      expect(mockPkceManager.clearAllVerifiers).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith('LinkedIn authentication service shutdown');
    });

    it('should handle shutdown errors gracefully', async () => {
      mockCallbackServer.stop.mockRejectedValue(new Error('Stop failed'));

      await authService.shutdown();

      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Error during LinkedIn authentication service shutdown',
        expect.objectContaining({ error: expect.any(Error) })
      );
    });
  });

  describe('Security Tests', () => {
    beforeEach(async () => {
      await authService.initialize();
    });

    it('should use secure LinkedIn OAuth endpoints', async () => {
      const result = await authService.startOAuthFlow();

      expect(result.data).toContain('https://www.linkedin.com/oauth/v2/authorization');
    });

    it('should validate redirect URI against whitelist', async () => {
      await authService.startOAuthFlow();

      expect(mockSecurityValidator.validateRedirectUri).toHaveBeenCalledWith(
        'http://localhost:8080/auth/linkedin/callback'
      );
    });

    it('should use PKCE for enhanced security', async () => {
      await authService.startOAuthFlow({ usePKCE: true });

      expect(mockPkceManager.generatePKCEChallenge).toHaveBeenCalled();
      expect(mockPkceManager.storePendingVerifier).toHaveBeenCalled();
    });

    it('should generate secure state parameter', async () => {
      await authService.startOAuthFlow();

      expect(mockSecurityValidator.generateOAuthState).toHaveBeenCalled();
    });

    it('should validate state parameter in callback', async () => {
      await authService.handleOAuthCallback('code', 'state');

      expect(mockSecurityValidator.validateOAuthState).toHaveBeenCalledWith('state');
    });

    it('should use HTTPS for token exchange', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ access_token: 'token' })
      });

      await authService.handleOAuthCallback('code', 'state');

      const fetchCall = (global.fetch as any).mock.calls[0];
      expect(fetchCall[0]).toContain('https://www.linkedin.com/oauth/v2/accessToken');
    });

    it('should include proper headers in token exchange', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ access_token: 'token' })
      });

      await authService.handleOAuthCallback('code', 'state');

      const fetchCall = (global.fetch as any).mock.calls[0];
      const options = fetchCall[1];

      expect(options.method).toBe('POST');
      expect(options.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
      expect(options.headers['Accept']).toBe('application/json');
      expect(options.headers['User-Agent']).toContain('PersonalFlow');
    });
  });

  describe('Integration Tests', () => {
    beforeEach(async () => {
      await authService.initialize();
    });

    it('should handle complete OAuth flow end-to-end', async () => {
      // Start OAuth flow
      const authResult = await authService.startOAuthFlow({ usePKCE: true });
      expect(authResult.success).toBe(true);

      // Mock successful token exchange
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({
          access_token: 'linkedin-token',
          token_type: 'Bearer',
          expires_in: 5184000
        })
      });

      // Handle callback
      const callbackResult = await authService.handleOAuthCallback('auth-code', 'test-linkedin-state');
      expect(callbackResult.success).toBe(true);

      // Verify credentials were saved
      expect(mockCredentialManager.saveCredentials).toHaveBeenCalled();
    });

    it('should coordinate server startup and callback handling', async () => {
      await authService.startOAuthFlow();

      // Verify server started
      expect(mockCallbackServer.start).toHaveBeenCalled();

      // Verify callback handler was provided
      const callbackHandler = mockCallbackServer.start.mock.calls[0][0];
      expect(typeof callbackHandler).toBe('function');
    });

    it('should handle service lifecycle properly', async () => {
      // Initialize
      const initResult = await authService.initialize();
      expect(initResult?.success).toBe(true);

      // Start OAuth
      const oauthResult = await authService.startOAuthFlow();
      expect(oauthResult.success).toBe(true);

      // Shutdown
      await authService.shutdown();

      expect(mockCallbackServer.stop).toHaveBeenCalled();
    });
  });

  describe('Error Handling Edge Cases', () => {
    it('should handle malformed authorization codes', async () => {
      await authService.initialize();

      const malformedCodes = ['', null, undefined, 'x'.repeat(10000)];

      for (const code of malformedCodes) {
        const result = await authService.handleOAuthCallback(code as any, 'state');
        expect(result.success).toBe(false);
      }
    });

    it('should handle invalid JSON responses from LinkedIn', async () => {
      await authService.initialize();

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.reject(new Error('Invalid JSON'))
      });

      const result = await authService.handleOAuthCallback('code', 'state');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Token exchange failed');
    });

    it('should handle LinkedIn API rate limiting', async () => {
      await authService.initialize();

      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        text: () => Promise.resolve('Rate limit exceeded')
      });

      const result = await authService.handleOAuthCallback('code', 'state');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Token exchange failed');
      expect(mockLogger.error).toHaveBeenCalledWith(
        'LinkedIn token exchange failed',
        expect.objectContaining({ status: 429 })
      );
    });

    it('should handle concurrent OAuth flows safely', async () => {
      await authService.initialize();

      // Start multiple OAuth flows
      const flows = [
        authService.startOAuthFlow(),
        authService.startOAuthFlow(),
        authService.startOAuthFlow()
      ];

      const results = await Promise.allSettled(flows);

      // All should succeed independently
      results.forEach(result => {
        if (result.status === 'fulfilled') {
          expect(result.value.success).toBe(true);
        }
      });
    });
  });

  describe('Environment Configuration Tests', () => {
    it('should use custom LinkedIn redirect URI from environment', async () => {
      process.env.LINKEDIN_REDIRECT_URI = 'http://custom:9000/linkedin/callback';
      mockSecurityValidator.validateRedirectUri.mockReturnValue(true);

      const customAuthService = new LinkedInAuthenticationService();
      await customAuthService.initialize();

      const result = await customAuthService.startOAuthFlow();

      expect(result.data).toContain('redirect_uri=http%3A%2F%2Fcustom%3A9000%2Flinkedin%2Fcallback');
    });

    it('should handle missing environment variables gracefully', async () => {
      const originalEnv = { ...process.env };

      delete process.env.LINKEDIN_CLIENT_ID;
      delete process.env.LINKEDIN_CLIENT_SECRET;

      const authService = new LinkedInAuthenticationService();
      const initResult = await authService.initialize();

      expect(initResult?.success).toBe(false);
      expect(initResult?.error).toContain('LinkedIn OAuth not configured');

      // Restore environment
      Object.assign(process.env, originalEnv);
    });
  });
});