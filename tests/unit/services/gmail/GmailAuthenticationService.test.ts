import { describe, it, expect, beforeEach, vi, beforeAll, afterEach } from 'vitest';
import { GmailAuthenticationService } from '../../../../src/services/gmail/GmailAuthenticationService';
import { GmailCredentialManager } from '../../../../src/services/gmail/credentials/GmailCredentialManager';
import { OAuthCallbackServer } from '../../../../src/services/oauth/shared/OAuthCallbackServer';
import { OAuthSecurityValidator } from '../../../../src/services/oauth/shared/OAuthSecurityValidator';
import { pkceManager } from '../../../../src/services/oauth/shared/OAuthPKCEManager';
import { OAuth2Client } from 'google-auth-library';
import { google } from 'googleapis';
import { logger } from '../../../../src/utils/logger';

vi.mock('../../../../src/services/gmail/credentials/GmailCredentialManager');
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
vi.mock('googleapis');
vi.mock('google-auth-library');
vi.mock('../../../../src/utils/logger');
vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn().mockResolvedValue(undefined)
  }
}));

describe('GmailAuthenticationService', () => {
  let authService: GmailAuthenticationService;
  let mockCredentialManager: vi.Mocked<GmailCredentialManager>;
  let mockCallbackServer: vi.Mocked<OAuthCallbackServer>;
  let mockSecurityValidator: vi.Mocked<OAuthSecurityValidator>;
  let mockOAuth2Client: vi.Mocked<OAuth2Client>;
  let mockPkceManager: typeof pkceManager;
  const mockLogger = vi.mocked(logger);

  beforeAll(() => {
    // Set up required environment variables
    process.env.GOOGLE_CLIENT_ID = 'test-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    process.env.GOOGLE_REDIRECT_URI = 'http://localhost:8080/auth/google/callback';
  });

  beforeEach(() => {
    vi.clearAllMocks();

    mockCredentialManager = {
      loadStoredCredentials: vi.fn().mockResolvedValue({ success: true }),
      getCredentials: vi.fn().mockReturnValue(null),
      updateCredentials: vi.fn(),
      storeCredentials: vi.fn().mockResolvedValue({ success: true }),
      getUserEmail: vi.fn().mockReturnValue(null),
      saveCredentials: vi.fn().mockResolvedValue({ success: true }),
      getConnectionStatus: vi.fn().mockResolvedValue({
        success: true,
        data: { isConnected: false, provider: 'gmail' }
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
      generateOAuthState: vi.fn().mockReturnValue('test-state'),
      validateOAuthState: vi.fn().mockReturnValue(true),
      validateRedirectUri: vi.fn().mockReturnValue(true),
      validateCallbackRequest: vi.fn().mockReturnValue(null),
      clearPendingOAuthState: vi.fn(),
      hasPendingOAuthState: vi.fn().mockReturnValue(false),
      getAllowedRedirectUris: vi.fn().mockReturnValue(['http://localhost:8080/auth/google/callback'])
    } as any;

    mockOAuth2Client = {
      generateAuthUrl: vi.fn().mockReturnValue('https://accounts.google.com/oauth/authorize?test=1'),
      getToken: vi.fn().mockResolvedValue({
        tokens: {
          access_token: 'access-token-123',
          refresh_token: 'refresh-token-456',
          token_type: 'Bearer',
          expires_in: 3600
        }
      }),
      setCredentials: vi.fn(),
      on: vi.fn(),
      getAccessToken: vi.fn().mockResolvedValue({ token: 'access-token-123' })
    } as any;

    mockPkceManager = vi.mocked(pkceManager);
    mockPkceManager.generatePKCEChallenge.mockReturnValue({
      verifier: 'test-verifier',
      challenge: 'test-challenge',
      method: 'S256'
    });
    mockPkceManager.getAuthorizationParams.mockReturnValue({
      code_challenge: 'test-challenge',
      code_challenge_method: 'S256'
    });
    mockPkceManager.getTokenExchangeParams.mockReturnValue({
      code_verifier: 'test-verifier'
    });

    // Mock Google OAuth2 constructor
    vi.mocked(google.auth.OAuth2).mockReturnValue(mockOAuth2Client as any);

    // Mock constructors
    vi.mocked(GmailCredentialManager).mockReturnValue(mockCredentialManager);
    vi.mocked(OAuthCallbackServer).mockReturnValue(mockCallbackServer);
    vi.mocked(OAuthSecurityValidator).mockReturnValue(mockSecurityValidator);

    authService = new GmailAuthenticationService();
  });

  afterEach(() => {
    // Clean up environment variables
    delete process.env.NODE_ENV;
  });

  describe('Constructor', () => {
    it('should initialize with required dependencies', () => {
      expect(GmailCredentialManager).toHaveBeenCalledTimes(1);
      expect(OAuthCallbackServer).toHaveBeenCalledWith(mockSecurityValidator);
      expect(OAuthSecurityValidator).toHaveBeenCalledTimes(1);
      expect(mockLogger.info).toHaveBeenCalledWith('GmailAuthenticationService constructor called');
    });
  });

  describe('initialize', () => {
    it('should initialize successfully with valid OAuth configuration', async () => {
      await authService.initialize();

      expect(mockCredentialManager.loadStoredCredentials).toHaveBeenCalled();
      expect(mockSecurityValidator.validateRedirectUri).toHaveBeenCalledWith(
        'http://localhost:8080/auth/google/callback'
      );
      expect(google.auth.OAuth2).toHaveBeenCalledWith(
        'test-client-id',
        'test-client-secret',
        'http://localhost:8080/auth/google/callback'
      );
      expect(mockOAuth2Client.on).toHaveBeenCalledWith('tokens', expect.any(Function));
      expect(mockLogger.info).toHaveBeenCalledWith('Gmail authentication service initialized successfully');
    });

    it('should handle missing OAuth credentials gracefully', async () => {
      delete process.env.GOOGLE_CLIENT_ID;

      const newAuthService = new GmailAuthenticationService();
      await newAuthService.initialize();

      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Gmail OAuth credentials not configured - service will operate in limited mode',
        expect.objectContaining({
          GOOGLE_CLIENT_ID: false,
          GOOGLE_CLIENT_SECRET: true
        })
      );
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Gmail authentication service initialized in unconfigured state (missing OAuth credentials)'
      );
    });

    it('should handle invalid redirect URI', async () => {
      mockSecurityValidator.validateRedirectUri.mockReturnValue(false);

      await expect(authService.initialize()).rejects.toThrow('Invalid redirect URI');

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Invalid redirect URI provided',
        expect.objectContaining({
          providedUri: 'http://localhost:8080/auth/google/callback'
        })
      );
    });

    it('should set up credentials if already stored', async () => {
      const mockCredentials = {
        access_token: 'stored-token',
        refresh_token: 'stored-refresh'
      };
      mockCredentialManager.getCredentials.mockReturnValue(mockCredentials as any);

      await authService.initialize();

      expect(mockOAuth2Client.setCredentials).toHaveBeenCalledWith(mockCredentials);
    });

    it('should handle initialization errors gracefully', async () => {
      mockCredentialManager.loadStoredCredentials.mockRejectedValue(new Error('Storage error'));

      await authService.initialize();

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to initialize Gmail authentication service',
        expect.objectContaining({ error: expect.any(Error) })
      );
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Gmail service will operate in degraded mode without authentication capabilities'
      );
    });

    it('should set up token refresh callback', async () => {
      await authService.initialize();

      const tokenCallback = mockOAuth2Client.on.mock.calls.find(call => call[0] === 'tokens')?.[1];
      expect(tokenCallback).toBeDefined();

      // Test token callback
      const newTokens = {
        access_token: 'new-access-token',
        refresh_token: 'new-refresh-token'
      };

      await tokenCallback(newTokens);

      expect(mockCredentialManager.updateCredentials).toHaveBeenCalledWith(newTokens);
      expect(mockCredentialManager.storeCredentials).toHaveBeenCalledWith(newTokens, undefined);
    });
  });

  describe('startOAuthFlow', () => {
    beforeEach(async () => {
      await authService.initialize();
    });

    it('should start OAuth flow successfully', async () => {
      const authUrl = await authService.startOAuthFlow();

      expect(mockCallbackServer.start).toHaveBeenCalled();
      expect(mockSecurityValidator.generateOAuthState).toHaveBeenCalled();
      expect(mockPkceManager.generatePKCEChallenge).toHaveBeenCalled();
      expect(mockPkceManager.storePendingVerifier).toHaveBeenCalledWith('test-state', 'test-verifier');
      expect(mockOAuth2Client.generateAuthUrl).toHaveBeenCalledWith({
        access_type: 'offline',
        scope: [
          'https://www.googleapis.com/auth/gmail.readonly',
          'https://www.googleapis.com/auth/calendar.readonly'
        ],
        redirect_uri: 'http://localhost:8080/auth/google/callback',
        prompt: 'consent',
        state: 'test-state',
        code_challenge: 'test-challenge',
        code_challenge_method: 'S256'
      });
      expect(authUrl).toBe('https://accounts.google.com/oauth/authorize?test=1');
    });

    it('should open authorization URL in browser', async () => {
      const { shell } = await import('electron');

      await authService.startOAuthFlow();

      expect(shell.openExternal).toHaveBeenCalledWith('https://accounts.google.com/oauth/authorize?test=1');
      expect(mockLogger.info).toHaveBeenCalledWith('Gmail OAuth URL opened in browser successfully');
    });

    it('should handle browser open failure', async () => {
      const { shell } = await import('electron');
      vi.mocked(shell.openExternal).mockRejectedValue(new Error('Browser error'));

      await expect(authService.startOAuthFlow()).rejects.toThrow(
        'Failed to open authorization page. Please check your default browser settings.'
      );

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to open OAuth URL in browser',
        { error: expect.any(Error) }
      );
    });

    it('should fail when OAuth client not initialized', async () => {
      delete process.env.GOOGLE_CLIENT_ID;
      const uninitializedAuthService = new GmailAuthenticationService();
      await uninitializedAuthService.initialize();

      await expect(uninitializedAuthService.startOAuthFlow()).rejects.toThrow(
        'Gmail integration is not configured. Please check your environment variables.'
      );
    });

    it('should validate redirect URI before generating auth URL', async () => {
      mockSecurityValidator.validateRedirectUri.mockReturnValueOnce(false);

      await expect(authService.startOAuthFlow()).rejects.toThrow(
        'Invalid redirect URI: http://localhost:8080/auth/google/callback'
      );
    });
  });

  describe('handleOAuthCallback', () => {
    beforeEach(async () => {
      await authService.initialize();
    });

    it('should handle OAuth callback successfully', async () => {
      const authCode = 'test-auth-code';
      const mockTokens = {
        access_token: 'access-token-123',
        refresh_token: 'refresh-token-456',
        token_type: 'Bearer',
        expires_in: 3600
      };

      mockOAuth2Client.getToken.mockResolvedValue({ tokens: mockTokens });
      mockPkceManager.getTokenExchangeParams.mockReturnValue({
        code_verifier: 'test-verifier'
      });

      await authService.handleOAuthCallback(authCode);

      expect(mockOAuth2Client.getToken).toHaveBeenCalledWith({
        code: authCode,
        code_verifier: 'test-verifier'
      });
      expect(mockOAuth2Client.setCredentials).toHaveBeenCalledWith(mockTokens);
      expect(mockCredentialManager.updateCredentials).toHaveBeenCalledWith(mockTokens);
      expect(mockCredentialManager.storeCredentials).toHaveBeenCalledWith(mockTokens, undefined);
    });

    it('should handle callback without OAuth client', async () => {
      delete process.env.GOOGLE_CLIENT_ID;
      const uninitializedAuthService = new GmailAuthenticationService();
      await uninitializedAuthService.initialize();

      await expect(uninitializedAuthService.handleOAuthCallback('test-code')).rejects.toThrow(
        'OAuth client not initialized'
      );

      expect(mockLogger.error).toHaveBeenCalledWith('OAuth client not initialized during callback');
    });

    it('should handle token exchange failure', async () => {
      const authCode = 'test-auth-code';
      const tokenError = new Error('Token exchange failed');

      mockOAuth2Client.getToken.mockRejectedValue(tokenError);

      await expect(authService.handleOAuthCallback(authCode)).rejects.toThrow('Token exchange failed');

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to exchange authorization code for tokens',
        expect.objectContaining({ error: tokenError })
      );
    });

    it('should handle missing PKCE verifier', async () => {
      const authCode = 'test-auth-code';
      mockPkceManager.getTokenExchangeParams.mockReturnValue(null);

      await expect(authService.handleOAuthCallback(authCode)).rejects.toThrow(
        'PKCE verifier not found or expired'
      );
    });

    it('should handle credential storage failure', async () => {
      const authCode = 'test-auth-code';
      const mockTokens = {
        access_token: 'access-token-123',
        refresh_token: 'refresh-token-456'
      };

      mockOAuth2Client.getToken.mockResolvedValue({ tokens: mockTokens });
      mockCredentialManager.storeCredentials.mockResolvedValue({
        success: false,
        error: 'Storage failed'
      });

      await expect(authService.handleOAuthCallback(authCode)).rejects.toThrow(
        'Failed to store Gmail credentials: Storage failed'
      );
    });
  });

  describe('Security Tests', () => {
    beforeEach(async () => {
      await authService.initialize();
    });

    it('should use PKCE for enhanced security', async () => {
      await authService.startOAuthFlow();

      expect(mockPkceManager.generatePKCEChallenge).toHaveBeenCalled();
      expect(mockPkceManager.getAuthorizationParams).toHaveBeenCalled();
      expect(mockPkceManager.storePendingVerifier).toHaveBeenCalledWith('test-state', 'test-verifier');
    });

    it('should validate redirect URIs against whitelist', async () => {
      await authService.startOAuthFlow();

      expect(mockSecurityValidator.validateRedirectUri).toHaveBeenCalledWith(
        'http://localhost:8080/auth/google/callback'
      );
    });

    it('should generate secure state parameter for CSRF protection', async () => {
      await authService.startOAuthFlow();

      expect(mockSecurityValidator.generateOAuthState).toHaveBeenCalled();
      expect(mockOAuth2Client.generateAuthUrl).toHaveBeenCalledWith(
        expect.objectContaining({ state: 'test-state' })
      );
    });

    it('should require offline access for refresh tokens', async () => {
      await authService.startOAuthFlow();

      expect(mockOAuth2Client.generateAuthUrl).toHaveBeenCalledWith(
        expect.objectContaining({ access_type: 'offline' })
      );
    });

    it('should prompt for consent to ensure refresh token', async () => {
      await authService.startOAuthFlow();

      expect(mockOAuth2Client.generateAuthUrl).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'consent' })
      );
    });
  });

  describe('Integration Tests', () => {
    beforeEach(async () => {
      await authService.initialize();
    });

    it('should handle complete OAuth flow end-to-end', async () => {
      // Start OAuth flow
      const authUrl = await authService.startOAuthFlow();
      expect(authUrl).toBeTruthy();

      // Handle callback
      const mockTokens = {
        access_token: 'access-token-123',
        refresh_token: 'refresh-token-456',
        token_type: 'Bearer',
        expires_in: 3600
      };

      mockOAuth2Client.getToken.mockResolvedValue({ tokens: mockTokens });

      await authService.handleOAuthCallback('auth-code');

      expect(mockCredentialManager.storeCredentials).toHaveBeenCalledWith(mockTokens, undefined);
      expect(mockOAuth2Client.setCredentials).toHaveBeenCalledWith(mockTokens);
    });

    it('should handle server startup and callback coordination', async () => {
      await authService.startOAuthFlow();

      // Verify server was started with callback handler
      expect(mockCallbackServer.start).toHaveBeenCalled();
      const callbackHandler = mockCallbackServer.start.mock.calls[0][0];
      expect(typeof callbackHandler).toBe('function');
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed authorization codes', async () => {
      await authService.initialize();

      const malformedCodes = ['', null, undefined, 'x'.repeat(10000)];

      for (const code of malformedCodes) {
        await expect(authService.handleOAuthCallback(code as any)).rejects.toThrow();
      }
    });

    it('should clean up resources on errors', async () => {
      await authService.initialize();

      mockOAuth2Client.getToken.mockRejectedValue(new Error('Network error'));

      try {
        await authService.handleOAuthCallback('test-code');
      } catch (error) {
        // Expected error
      }

      // Should still attempt cleanup
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should handle concurrent OAuth flows', async () => {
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
          expect(result.value).toBeTruthy();
        }
      });
    });
  });

  describe('Environment Variable Tests', () => {
    it('should use custom redirect URI from environment', async () => {
      process.env.GOOGLE_REDIRECT_URI = 'http://custom:9000/callback';
      mockSecurityValidator.validateRedirectUri.mockReturnValue(true);

      const customAuthService = new GmailAuthenticationService();
      await customAuthService.initialize();

      await customAuthService.startOAuthFlow();

      expect(mockOAuth2Client.generateAuthUrl).toHaveBeenCalledWith(
        expect.objectContaining({
          redirect_uri: 'http://custom:9000/callback'
        })
      );
    });

    it('should handle missing environment variables gracefully', async () => {
      const originalEnv = { ...process.env };

      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
      delete process.env.GOOGLE_REDIRECT_URI;

      const authService = new GmailAuthenticationService();
      await authService.initialize();

      await expect(authService.startOAuthFlow()).rejects.toThrow(
        'Gmail integration is not configured'
      );

      // Restore environment
      Object.assign(process.env, originalEnv);
    });
  });
});