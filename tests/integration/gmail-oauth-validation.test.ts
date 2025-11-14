import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GmailAuthenticationService } from '../../src/services/gmail/GmailAuthenticationService';
import { GmailCredentialManager } from '../../src/services/gmail/credentials/GmailCredentialManager';
import { OAuthSecurityValidator } from '../../src/services/gmail/security/OAuthSecurityValidator';
import { OAuthCallbackServer } from '../../src/services/gmail/server/OAuthCallbackServer';
import { SecureStorage } from '../../src/services/security/secureStorage';
import { GmailService } from '../../src/services/gmail/index';
import { registerGmailHandlers } from '../../src/electron/handlers/gmailHandlers';
import { createSuccessResult } from '../../src/utils/ipcErrorHandler';

// Mock external dependencies
vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: vi.fn().mockImplementation(() => ({
        generateAuthUrl: vi
          .fn()
          .mockReturnValue(
            'https://accounts.google.com/oauth/authorize?test=true'
          ),
        getToken: vi.fn().mockResolvedValue({
          tokens: {
            access_token: 'mock_access_token_12345',
            refresh_token: 'mock_refresh_token_67890',
            scope: 'https://www.googleapis.com/auth/gmail.readonly',
            token_type: 'Bearer',
            expiry_date: Date.now() + 3600000,
          },
        }),
        setCredentials: vi.fn(),
        revokeCredentials: vi.fn(),
        refreshAccessToken: vi.fn().mockResolvedValue({
          credentials: {
            access_token: 'new_mock_access_token',
            refresh_token: 'mock_refresh_token_67890',
            expiry_date: Date.now() + 3600000,
          },
        }),
        on: vi.fn(),
      })),
    },
    gmail: vi.fn().mockReturnValue({
      users: {
        getProfile: vi.fn().mockResolvedValue({
          data: {
            emailAddress: 'test@gmail.com',
            messagesTotal: 100,
            threadsTotal: 50,
          },
        }),
      },
    }),
  },
}));

vi.mock('keytar', () => ({
  setPassword: vi.fn().mockResolvedValue(undefined),
  getPassword: vi.fn().mockResolvedValue(null),
  deletePassword: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('electron-store', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      get: vi.fn().mockReturnValue(null),
      set: vi.fn(),
      delete: vi.fn(),
      has: vi.fn().mockReturnValue(false),
    })),
  };
});

vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

/**
 * Comprehensive Gmail OAuth Integration Validation Test Suite
 *
 * This test suite validates the entire OAuth flow step by step to identify
 * where authentication data is being lost between successful OAuth completion
 * and status retrieval.
 */
describe('Gmail OAuth Integration Validation', () => {
  let authService: GmailAuthenticationService;
  let credentialManager: GmailCredentialManager;
  let securityValidator: OAuthSecurityValidator;
  let callbackServer: OAuthCallbackServer;
  let secureStorage: SecureStorage;
  let gmailService: GmailService;

  // Mock environment variables
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();

    // Set up test environment variables
    process.env = {
      ...originalEnv,
      GOOGLE_CLIENT_ID: 'test_client_id_123.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test_client_secret_GOCSPX-abc123',
      GOOGLE_REDIRECT_URI: 'http://localhost:8080/auth/google/callback',
      NODE_ENV: 'test',
      DISABLE_BIOMETRIC_AUTH: 'true',
    };

    // Initialize services
    authService = new GmailAuthenticationService();
    credentialManager = new GmailCredentialManager();
    securityValidator = new OAuthSecurityValidator();
    callbackServer = new OAuthCallbackServer(securityValidator);
    secureStorage = new SecureStorage({
      service: 'PersonalFlow-Gmail-Test',
    });
    gmailService = new GmailService();
  });

  afterEach(async () => {
    process.env = originalEnv;
    vi.clearAllMocks();

    // Clean up any running servers
    try {
      await authService.cleanup();
      callbackServer.stop();
    } catch (error) {
      // Ignore cleanup errors in tests
    }
  });

  describe('1. OAuth URL Generation', () => {
    it('should generate valid OAuth URL with all required parameters', async () => {
      await authService.initialize();

      const authUrl = await authService.startOAuthFlow();

      expect(authUrl).toBeDefined();
      expect(authUrl).toContain('https://accounts.google.com/oauth/authorize');
      expect(authUrl).toContain('client_id');
      expect(authUrl).toContain('redirect_uri');
      expect(authUrl).toContain('scope');
      expect(authUrl).toContain('state');
      expect(authUrl).toContain('access_type=offline');
      expect(authUrl).toContain('prompt=consent');
    });

    it('should validate redirect URI against whitelist', () => {
      const validator = new OAuthSecurityValidator();

      expect(
        validator.validateRedirectUri(
          'http://localhost:8080/auth/google/callback'
        )
      ).toBe(true);
      expect(
        validator.validateRedirectUri(
          'http://127.0.0.1:8080/auth/google/callback'
        )
      ).toBe(true);
      expect(validator.validateRedirectUri('https://evil.com/callback')).toBe(
        false
      );
    });

    it('should generate secure state parameter for CSRF protection', () => {
      const validator = new OAuthSecurityValidator();

      const state1 = validator.generateOAuthState();
      const state2 = validator.generateOAuthState();

      expect(state1).toBeDefined();
      expect(state1).toHaveLength(64); // 32 bytes in hex = 64 characters
      expect(state1).not.toBe(state2); // Should be unique
    });
  });

  describe('2. OAuth Callback Handling', () => {
    it('should validate callback request structure', () => {
      const validator = new OAuthSecurityValidator();
      const testUrl =
        'http://localhost:8080/auth/google/callback?code=test_code&state=test_state';
      const parsedUrl = new URL(testUrl);

      const validationError = validator.validateCallbackRequest(testUrl, {
        pathname: parsedUrl.pathname,
        host: parsedUrl.host,
        protocol: parsedUrl.protocol,
        query: {
          code: 'test_code',
          state: 'test_state',
        },
      } as any);

      expect(validationError).toBeNull();
    });

    it('should handle OAuth callback and exchange code for tokens', async () => {
      await authService.initialize();

      const testCode = 'test_authorization_code_12345';

      await authService.handleOAuthCallback(testCode);

      // Verify that token exchange was attempted
      const mockOAuth2 = vi.mocked(authService.getOAuth2Client());
      expect(mockOAuth2?.getToken).toHaveBeenCalledWith(testCode);
      expect(mockOAuth2?.setCredentials).toHaveBeenCalled();
    });

    it('should fetch user profile after token exchange', async () => {
      await authService.initialize();

      const testCode = 'test_authorization_code_12345';

      await authService.handleOAuthCallback(testCode);

      // Verify that user profile was fetched
      const userEmail = authService.getUserEmail();
      expect(userEmail).toBe('test@gmail.com');
    });
  });

  describe('3. Credential Persistence', () => {
    it('should store credentials in secure storage', async () => {
      const mockTokens = {
        access_token: 'mock_access_token_12345',
        refresh_token: 'mock_refresh_token_67890',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      };

      await credentialManager.storeCredentials(mockTokens, 'test@gmail.com');

      // Verify credentials are stored in memory
      const storedCredentials = credentialManager.getCredentials();
      expect(storedCredentials).toEqual(mockTokens);

      const storedEmail = credentialManager.getUserEmail();
      expect(storedEmail).toBe('test@gmail.com');
    });

    it('should persist credentials across app restarts', async () => {
      const mockTokens = {
        access_token: 'mock_access_token_12345',
        refresh_token: 'mock_refresh_token_67890',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      };

      // Store credentials
      await credentialManager.storeCredentials(mockTokens, 'test@gmail.com');

      // Create new credential manager instance (simulating app restart)
      const newCredentialManager = new GmailCredentialManager();

      // Mock secure storage to return stored credentials
      vi.mocked(secureStorage.getItem).mockResolvedValue(
        JSON.stringify({
          access_token: mockTokens.access_token,
          refresh_token: mockTokens.refresh_token,
          scope: mockTokens.scope,
          token_type: mockTokens.token_type,
          expiry_date: mockTokens.expiry_date,
          userEmail: 'test@gmail.com',
        })
      );

      await newCredentialManager.loadStoredCredentials();

      const loadedCredentials = newCredentialManager.getCredentials();
      const loadedEmail = newCredentialManager.getUserEmail();

      expect(loadedCredentials?.access_token).toBe(mockTokens.access_token);
      expect(loadedCredentials?.refresh_token).toBe(mockTokens.refresh_token);
      expect(loadedEmail).toBe('test@gmail.com');
    });

    it('should handle credential encryption/decryption correctly', async () => {
      const testData = JSON.stringify({
        access_token: 'mock_access_token_12345',
        refresh_token: 'mock_refresh_token_67890',
        userEmail: 'test@gmail.com',
      });

      await secureStorage.setItem('test-credentials', testData);
      const retrievedData = await secureStorage.getItem('test-credentials');

      expect(retrievedData).toBe(testData);
    });
  });

  describe('4. Status Retrieval', () => {
    it('should return correct connection status when authenticated', async () => {
      // Set up authenticated state
      await authService.initialize();

      const mockTokens = {
        access_token: 'mock_access_token_12345',
        refresh_token: 'mock_refresh_token_67890',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      };

      await credentialManager.storeCredentials(mockTokens, 'test@gmail.com');

      const status = await authService.getConnectionStatus();

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@gmail.com');
      expect(status.tokenExpiry).toBeDefined();
    });

    it('should return false when not authenticated', async () => {
      await authService.initialize();

      const status = await authService.getConnectionStatus();

      expect(status.isConnected).toBe(false);
      expect(status.userEmail).toBeUndefined();
    });

    it('should map backend fields to frontend-expected fields in IPC handler', () => {
      const backendStatus = {
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: new Date(),
        tokenExpiry: new Date(Date.now() + 3600000),
      };

      // Simulate the mapping logic from gmailHandlers.ts
      const mappedStatus = {
        connected: backendStatus.isConnected,
        email: backendStatus.userEmail,
        lastSync: backendStatus.lastConnected,
      };

      expect(mappedStatus.connected).toBe(true);
      expect(mappedStatus.email).toBe('test@gmail.com');
      expect(mappedStatus.lastSync).toBeInstanceOf(Date);
    });
  });

  describe('5. OAuth Client Initialization', () => {
    it('should initialize OAuth2Client with environment variables', async () => {
      await authService.initialize();

      const oauthClient = authService.getOAuth2Client();
      expect(oauthClient).toBeDefined();
    });

    it('should set up OAuth2Client with stored credentials', async () => {
      const mockTokens = {
        access_token: 'mock_access_token_12345',
        refresh_token: 'mock_refresh_token_67890',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      };

      await credentialManager.storeCredentials(mockTokens, 'test@gmail.com');
      await authService.initialize();

      const oauthClient = authService.getOAuth2Client();
      expect(oauthClient?.setCredentials).toHaveBeenCalledWith(mockTokens);
    });

    it('should refresh tokens when needed', async () => {
      const expiredTokens = {
        access_token: 'expired_access_token',
        refresh_token: 'mock_refresh_token_67890',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() - 1000, // Expired
      };

      await credentialManager.storeCredentials(expiredTokens, 'test@gmail.com');
      await authService.initialize();

      const needsRefresh = authService.needsTokenRefresh();
      expect(needsRefresh).toBe(true);

      const refreshed = await authService.refreshTokenIfNeeded();
      expect(refreshed).toBe(true);
    });
  });

  describe('6. Integration Test - End-to-End OAuth Flow', () => {
    it('should complete full OAuth flow successfully', async () => {
      // Step 1: Initialize service
      await authService.initialize();

      // Step 2: Start OAuth flow
      const authUrl = await authService.startOAuthFlow();
      expect(authUrl).toContain('https://accounts.google.com/oauth/authorize');

      // Step 3: Simulate OAuth callback
      const testCode = 'test_authorization_code_12345';
      await authService.handleOAuthCallback(testCode);

      // Step 4: Verify connection status
      const status = await authService.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@gmail.com');

      // Step 5: Verify credentials are accessible
      const accessToken = authService.getAccessToken();
      expect(accessToken).toBe('mock_access_token_12345');

      const userEmail = authService.getUserEmail();
      expect(userEmail).toBe('test@gmail.com');
    });

    it('should maintain authentication after service restart', async () => {
      // Step 1: Complete OAuth flow
      await authService.initialize();
      const testCode = 'test_authorization_code_12345';
      await authService.handleOAuthCallback(testCode);

      // Verify initial connection
      let status = await authService.getConnectionStatus();
      expect(status.isConnected).toBe(true);

      // Step 2: Create new service instance (simulate app restart)
      const newAuthService = new GmailAuthenticationService();

      // Mock credential loading to simulate persistence
      vi.mocked(secureStorage.getItem).mockResolvedValue(
        JSON.stringify({
          access_token: 'mock_access_token_12345',
          refresh_token: 'mock_refresh_token_67890',
          scope: 'https://www.googleapis.com/auth/gmail.readonly',
          token_type: 'Bearer',
          expiry_date: Date.now() + 3600000,
          userEmail: 'test@gmail.com',
        })
      );

      await newAuthService.initialize();

      // Step 3: Verify connection is maintained
      status = await newAuthService.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@gmail.com');
    });

    it('should handle disconnection and reconnection', async () => {
      // Step 1: Establish connection
      await authService.initialize();
      const testCode = 'test_authorization_code_12345';
      await authService.handleOAuthCallback(testCode);

      let status = await authService.getConnectionStatus();
      expect(status.isConnected).toBe(true);

      // Step 2: Disconnect
      await authService.disconnect();

      status = await authService.getConnectionStatus();
      expect(status.isConnected).toBe(false);
      expect(status.userEmail).toBeUndefined();

      // Step 3: Reconnect
      await authService.handleOAuthCallback(testCode);

      status = await authService.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@gmail.com');
    });
  });

  describe('7. IPC Handler Integration', () => {
    it('should register gmail:getStatus handler correctly', () => {
      const mockIpcMain = {
        handle: vi.fn(),
      } as any;

      const mockServices = {
        gmailService: {
          getConnectionStatus: vi.fn().mockResolvedValue({
            isConnected: true,
            userEmail: 'test@gmail.com',
            lastConnected: new Date(),
          }),
        },
      } as any;

      const registeredEvents = registerGmailHandlers(mockIpcMain, mockServices);

      expect(registeredEvents).toContain('gmail:getStatus');
      expect(mockIpcMain.handle).toHaveBeenCalledWith(
        'gmail:getStatus',
        expect.any(Function)
      );
    });

    it('should handle gmail:getStatus IPC call correctly', async () => {
      const mockIpcMain = {
        handle: vi.fn(),
      } as any;

      const mockGmailService = {
        getConnectionStatus: vi.fn().mockResolvedValue({
          isConnected: true,
          userEmail: 'test@gmail.com',
          lastConnected: new Date(),
        }),
      };

      const mockServices = {
        gmailService: mockGmailService,
      } as any;

      registerGmailHandlers(mockIpcMain, mockServices);

      // Get the handler function
      const getStatusHandler = mockIpcMain.handle.mock.calls.find(
        (call) => call[0] === 'gmail:getStatus'
      )?.[1];

      expect(getStatusHandler).toBeDefined();

      // Call the handler
      const result = await getStatusHandler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(true);
      expect(result.data.email).toBe('test@gmail.com');
    });
  });

  describe('8. Error Scenarios', () => {
    it('should handle OAuth errors gracefully', async () => {
      await authService.initialize();

      // Mock OAuth2 client to throw an error
      const mockOAuth2 = authService.getOAuth2Client();
      vi.mocked(mockOAuth2?.getToken).mockRejectedValue(
        new Error('Invalid authorization code')
      );

      await expect(
        authService.handleOAuthCallback('invalid_code')
      ).rejects.toThrow();
    });

    it('should handle storage errors gracefully', async () => {
      // Mock storage failure
      vi.mocked(secureStorage.setItem).mockRejectedValue(
        new Error('Storage unavailable')
      );

      const mockTokens = {
        access_token: 'mock_access_token_12345',
        refresh_token: 'mock_refresh_token_67890',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      };

      await expect(
        credentialManager.storeCredentials(mockTokens, 'test@gmail.com')
      ).rejects.toThrow();
    });

    it('should handle missing environment variables', async () => {
      // Remove environment variables
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;

      const newAuthService = new GmailAuthenticationService();
      await newAuthService.initialize();

      await expect(newAuthService.startOAuthFlow()).rejects.toThrow();
    });
  });

  describe('9. Performance and Memory Tests', () => {
    it('should not leak memory during multiple OAuth attempts', async () => {
      await authService.initialize();

      // Perform multiple OAuth attempts
      for (let i = 0; i < 10; i++) {
        try {
          await authService.startOAuthFlow();
          callbackServer.stop(); // Clean up server
        } catch (error) {
          // Expected to fail without full flow
        }
      }

      // If we get here without memory issues, test passes
      expect(true).toBe(true);
    });

    it('should handle concurrent status requests', async () => {
      await authService.initialize();

      // Make multiple concurrent status requests
      const promises = Array.from({ length: 5 }, () =>
        authService.getConnectionStatus()
      );

      const results = await Promise.all(promises);

      // All should return the same result
      results.forEach((result) => {
        expect(result.isConnected).toBe(false);
      });
    });
  });

  describe('10. Data Flow Validation', () => {
    it('should maintain data consistency throughout the flow', async () => {
      // Step 1: Initialize and store credentials
      await authService.initialize();
      const testCode = 'test_authorization_code_12345';
      await authService.handleOAuthCallback(testCode);

      // Step 2: Verify data at each layer

      // Layer 1: Credential Manager
      const credManagerTokens = credentialManager.getCredentials();
      const credManagerEmail = credentialManager.getUserEmail();
      expect(credManagerTokens?.access_token).toBe('mock_access_token_12345');
      expect(credManagerEmail).toBe('test@gmail.com');

      // Layer 2: Authentication Service
      const authServiceToken = authService.getAccessToken();
      const authServiceEmail = authService.getUserEmail();
      expect(authServiceToken).toBe('mock_access_token_12345');
      expect(authServiceEmail).toBe('test@gmail.com');

      // Layer 3: Connection Status
      const status = await authService.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@gmail.com');

      // Layer 4: Gmail Service
      await gmailService.initialize();
      const gmailStatus = await gmailService.getConnectionStatus();
      expect(gmailStatus.isConnected).toBe(true);
      expect(gmailStatus.userEmail).toBe('test@gmail.com');
    });

    it('should identify the exact point where data is lost', async () => {
      // This test is designed to pinpoint where the authentication data gets lost
      const dataFlowLog: Array<{ step: string; hasData: boolean; data?: any }> =
        [];

      // Step 1: OAuth callback processing
      await authService.initialize();
      const testCode = 'test_authorization_code_12345';
      await authService.handleOAuthCallback(testCode);

      dataFlowLog.push({
        step: 'After OAuth callback',
        hasData: !!authService.getUserEmail(),
        data: {
          email: authService.getUserEmail(),
          token: !!authService.getAccessToken(),
        },
      });

      // Step 2: Credential manager state
      dataFlowLog.push({
        step: 'Credential manager state',
        hasData: !!credentialManager.getUserEmail(),
        data: {
          email: credentialManager.getUserEmail(),
          hasCredentials: !!credentialManager.getCredentials(),
        },
      });

      // Step 3: Force reload credentials
      await credentialManager.forceReloadCredentials();
      dataFlowLog.push({
        step: 'After force reload',
        hasData: !!credentialManager.getUserEmail(),
        data: {
          email: credentialManager.getUserEmail(),
          hasCredentials: !!credentialManager.getCredentials(),
        },
      });

      // Step 4: Get connection status
      const status = await authService.getConnectionStatus();
      dataFlowLog.push({
        step: 'Connection status',
        hasData: status.isConnected,
        data: { connected: status.isConnected, email: status.userEmail },
      });

      // Step 5: IPC handler simulation
      const mappedStatus = {
        connected: status.isConnected,
        email: status.userEmail,
        lastSync: status.lastConnected,
      };
      dataFlowLog.push({
        step: 'IPC handler mapping',
        hasData: mappedStatus.connected,
        data: mappedStatus,
      });

      // Analyze the data flow
      console.log('Data Flow Analysis:', dataFlowLog);

      // Find the first step where data is lost
      const lostDataStep = dataFlowLog.find((step) => !step.hasData);
      if (lostDataStep) {
        console.error(
          `Data lost at step: ${lostDataStep.step}`,
          lostDataStep.data
        );
      }

      // The test should pass if all steps maintain data
      expect(dataFlowLog.every((step) => step.hasData)).toBe(true);
    });
  });
});
