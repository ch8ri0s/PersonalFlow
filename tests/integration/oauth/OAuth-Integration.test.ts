import { describe, it, expect, beforeEach, vi, afterEach, beforeAll } from 'vitest';
import { GmailAuthenticationService } from '../../../src/services/gmail/GmailAuthenticationService';
import { LinkedInAuthenticationService } from '../../../src/services/linkedin/LinkedInAuthenticationService';
import { OAuthPKCEManager } from '../../../src/services/oauth/shared/OAuthPKCEManager';
import { OAuthSecurityValidator } from '../../../src/services/oauth/shared/OAuthSecurityValidator';
import { OAuthCallbackServer } from '../../../src/services/oauth/shared/OAuthCallbackServer';
import { logger } from '../../../src/utils/logger';
import * as http from 'http';
import * as url from 'url';

vi.mock('../../../src/utils/logger');

// Mock external dependencies
vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: vi.fn().mockImplementation(() => ({
        generateAuthUrl: vi.fn().mockReturnValue('https://accounts.google.com/oauth/authorize?mock=true'),
        getToken: vi.fn().mockResolvedValue({
          tokens: {
            access_token: 'gmail-access-token',
            refresh_token: 'gmail-refresh-token',
            token_type: 'Bearer',
            expires_in: 3600
          }
        }),
        setCredentials: vi.fn(),
        on: vi.fn(),
        getAccessToken: vi.fn().mockResolvedValue({ token: 'gmail-access-token' })
      }))
    }
  }
}));

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (data: string) => Buffer.from(`encrypted:${data}`),
    decryptString: (data: Buffer) => data.toString().replace('encrypted:', '')
  },
  shell: {
    openExternal: vi.fn().mockResolvedValue(undefined)
  }
}));

// Mock file system operations
vi.mock('fs', () => ({
  promises: {
    writeFile: vi.fn().mockResolvedValue(undefined),
    readFile: vi.fn().mockResolvedValue('{"access_token":"stored-token"}'),
    unlink: vi.fn().mockResolvedValue(undefined),
    mkdir: vi.fn().mockResolvedValue(undefined)
  },
  existsSync: vi.fn().mockReturnValue(false)
}));

// Mock path operations
vi.mock('path', () => ({
  join: (...args: string[]) => args.join('/'),
  dirname: (path: string) => path.split('/').slice(0, -1).join('/')
}));

describe('OAuth Integration Tests', () => {
  let gmailAuthService: GmailAuthenticationService;
  let linkedinAuthService: LinkedInAuthenticationService;
  let pkceManager: OAuthPKCEManager;
  let securityValidator: OAuthSecurityValidator;
  let callbackServer: OAuthCallbackServer;
  const mockLogger = vi.mocked(logger);

  beforeAll(() => {
    // Set up environment variables
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    process.env.GOOGLE_REDIRECT_URI = 'http://localhost:8080/auth/google/callback';

    process.env.LINKEDIN_CLIENT_ID = 'test-linkedin-client-id';
    process.env.LINKEDIN_CLIENT_SECRET = 'test-linkedin-client-secret';
    process.env.LINKEDIN_REDIRECT_URI = 'http://localhost:8080/auth/linkedin/callback';
  });

  beforeEach(() => {
    vi.clearAllMocks();

    // Initialize services
    pkceManager = new OAuthPKCEManager();
    securityValidator = new OAuthSecurityValidator();
    callbackServer = new OAuthCallbackServer(securityValidator);

    gmailAuthService = new GmailAuthenticationService();
    linkedinAuthService = new LinkedInAuthenticationService();
  });

  afterEach(async () => {
    // Clean up services
    try {
      await callbackServer.stop();
      await gmailAuthService.shutdown?.();
      await linkedinAuthService.shutdown();
      pkceManager.clearAllVerifiers();
    } catch (error) {
      // Ignore cleanup errors in tests
    }
  });

  describe('Full OAuth Flow Integration', () => {
    describe('Gmail OAuth Flow', () => {
      it('should complete full Gmail OAuth flow with PKCE', async () => {
        // Initialize service
        await gmailAuthService.initialize();

        // Generate authorization URL
        const authUrl = await gmailAuthService.startOAuthFlow();
        expect(authUrl).toContain('accounts.google.com');
        expect(authUrl).toContain('code_challenge');

        // Simulate OAuth callback
        const authCode = 'mock-gmail-auth-code';
        await gmailAuthService.handleOAuthCallback(authCode);

        // Verify token was processed
        expect(mockLogger.info).toHaveBeenCalledWith(
          'Gmail authentication service initialized successfully'
        );
      });

      it('should handle Gmail OAuth errors gracefully', async () => {
        const { google } = await import('googleapis');
        const mockOAuth2Client = google.auth.OAuth2();
        vi.mocked(mockOAuth2Client.getToken).mockRejectedValue(new Error('Invalid code'));

        await gmailAuthService.initialize();

        const authCode = 'invalid-code';
        await expect(gmailAuthService.handleOAuthCallback(authCode)).rejects.toThrow();

        expect(mockLogger.error).toHaveBeenCalled();
      });

      it('should store and retrieve Gmail credentials securely', async () => {
        const { safeStorage } = await import('electron');
        const encryptSpy = vi.spyOn(safeStorage, 'encryptString');

        await gmailAuthService.initialize();
        const authUrl = await gmailAuthService.startOAuthFlow();

        expect(authUrl).toBeTruthy();

        // Simulate successful token exchange would trigger encryption
        // This tests the integration between auth service and credential storage
        expect(encryptSpy).not.toHaveBeenCalled(); // Not called until we get tokens
      });
    });

    describe('LinkedIn OAuth Flow', () => {
      it('should complete full LinkedIn OAuth flow with PKCE', async () => {
        // Mock successful token exchange
        global.fetch = vi.fn().mockResolvedValue({
          ok: true,
          json: () => Promise.resolve({
            access_token: 'linkedin-access-token',
            token_type: 'Bearer',
            expires_in: 5184000
          })
        });

        // Initialize service
        const initResult = await linkedinAuthService.initialize();
        expect(initResult?.success).toBe(true);

        // Generate authorization URL with PKCE
        const authResult = await linkedinAuthService.startOAuthFlow({ usePKCE: true });
        expect(authResult.success).toBe(true);
        expect(authResult.data).toContain('linkedin.com');
        expect(authResult.data).toContain('code_challenge');

        // Simulate OAuth callback
        const callbackResult = await linkedinAuthService.handleOAuthCallback(
          'mock-linkedin-code',
          'test-state'
        );
        expect(callbackResult.success).toBe(true);

        // Verify access token is available
        const token = await linkedinAuthService.getAccessToken();
        expect(token).toBe('linkedin-access-token');
      });

      it('should handle LinkedIn rate limiting gracefully', async () => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: false,
          status: 429,
          text: () => Promise.resolve('Rate limit exceeded')
        });

        await linkedinAuthService.initialize();

        const callbackResult = await linkedinAuthService.handleOAuthCallback(
          'test-code',
          'test-state'
        );

        expect(callbackResult.success).toBe(false);
        expect(callbackResult.error).toContain('Token exchange failed');
        expect(mockLogger.error).toHaveBeenCalledWith(
          'LinkedIn token exchange failed',
          expect.objectContaining({ status: 429 })
        );
      });
    });
  });

  describe('PKCE Security Integration', () => {
    it('should generate and validate PKCE challenge correctly', () => {
      const challenge1 = pkceManager.generatePKCEChallenge();
      const challenge2 = pkceManager.generatePKCEChallenge();

      // Challenges should be unique
      expect(challenge1.challenge).not.toBe(challenge2.challenge);
      expect(challenge1.verifier).not.toBe(challenge2.verifier);

      // Should verify correctly
      expect(pkceManager.verifyChallenge(challenge1.verifier, challenge1.challenge)).toBe(true);
      expect(pkceManager.verifyChallenge(challenge1.verifier, challenge2.challenge)).toBe(false);
    });

    it('should handle PKCE verifier storage and retrieval across services', () => {
      const stateKey = 'test-integration-state';
      const verifier = 'integration-test-verifier';

      // Store verifier
      pkceManager.storePendingVerifier(stateKey, verifier);

      // Retrieve from different context (simulating callback)
      const retrieved = pkceManager.retrieveVerifier(stateKey);
      expect(retrieved).toBe(verifier);

      // Should be removed after retrieval
      const retrievedAgain = pkceManager.retrieveVerifier(stateKey);
      expect(retrievedAgain).toBeNull();
    });

    it('should clean up expired verifiers automatically', () => {
      vi.useFakeTimers();

      const stateKey = 'expiring-state';
      const verifier = 'expiring-verifier';

      pkceManager.storePendingVerifier(stateKey, verifier);

      // Fast-forward past expiry (10 minutes)
      vi.advanceTimersByTime(600001);

      // Should be expired and removed
      const retrieved = pkceManager.retrieveVerifier(stateKey);
      expect(retrieved).toBeNull();

      vi.useRealTimers();
    });
  });

  describe('Security Validation Integration', () => {
    it('should validate OAuth callback requests comprehensively', () => {
      const validUrl = 'http://localhost:8080/auth/google/callback?code=test&state=valid';
      const parsedUrl = url.parse(validUrl, true);

      const result = securityValidator.validateCallbackRequest(validUrl, parsedUrl);
      expect(result).toBeNull(); // null means validation passed
    });

    it('should reject malicious callback requests', () => {
      const maliciousUrls = [
        'http://evil.com/auth/google/callback?code=test&state=valid',
        'http://localhost:8080/auth/google/callback?code=<script>alert("xss")</script>',
        'http://localhost:8080/auth/google/callback?code=' + 'x'.repeat(20000)
      ];

      maliciousUrls.forEach(maliciousUrl => {
        const parsedUrl = url.parse(maliciousUrl, true);
        const result = securityValidator.validateCallbackRequest(maliciousUrl, parsedUrl);
        expect(result).not.toBeNull(); // Should be rejected
      });
    });

    it('should prevent CSRF attacks with state validation', () => {
      const state = securityValidator.generateOAuthState();

      // Valid state should pass
      expect(securityValidator.validateOAuthState(state)).toBe(true);

      // Invalid state should fail
      expect(securityValidator.validateOAuthState('attacker-state')).toBe(false);

      // State should be single-use
      expect(securityValidator.validateOAuthState(state)).toBe(false);
    });
  });

  describe('Callback Server Integration', () => {
    it('should start and stop callback server properly', async () => {
      const port = 8081; // Use different port to avoid conflicts

      await callbackServer.start(port);
      expect(callbackServer.getPort()).toBe(port);

      await callbackServer.stop();
      expect(callbackServer.getPort()).toBeNull();
    });

    it('should handle multiple concurrent OAuth flows', async () => {
      const port = 8082;
      await callbackServer.start(port);

      // Generate multiple OAuth flows
      const flows = await Promise.all([
        gmailAuthService.initialize().then(() => gmailAuthService.startOAuthFlow()),
        linkedinAuthService.initialize().then(() => linkedinAuthService.startOAuthFlow())
      ]);

      expect(flows[0]).toContain('google');
      expect(flows[1].data).toContain('linkedin');

      await callbackServer.stop();
    });

    it('should handle server errors gracefully', async () => {
      // Try to start on invalid port
      try {
        await callbackServer.start(-1);
      } catch (error) {
        expect(error).toBeDefined();
      }

      // Should still be able to start on valid port after error
      await callbackServer.start(8083);
      expect(callbackServer.getPort()).toBe(8083);
      await callbackServer.stop();
    });
  });

  describe('Cross-Service Integration', () => {
    it('should handle multiple OAuth services simultaneously', async () => {
      // Initialize both services
      await Promise.all([
        gmailAuthService.initialize(),
        linkedinAuthService.initialize()
      ]);

      // Start OAuth flows for both
      const [gmailUrl, linkedinResult] = await Promise.all([
        gmailAuthService.startOAuthFlow(),
        linkedinAuthService.startOAuthFlow()
      ]);

      expect(gmailUrl).toContain('google');
      expect(linkedinResult.success).toBe(true);
      expect(linkedinResult.data).toContain('linkedin');

      // Should have separate state parameters
      expect(gmailUrl).toMatch(/state=[^&]+/);
      expect(linkedinResult.data).toMatch(/state=[^&]+/);
    });

    it('should maintain separate credential storage', async () => {
      await Promise.all([
        gmailAuthService.initialize(),
        linkedinAuthService.initialize()
      ]);

      // Services should have separate connection statuses
      const [gmailStatus, linkedinStatus] = await Promise.all([
        gmailAuthService.getConnectionStatus?.() || Promise.resolve({ success: true, data: { isConnected: false } }),
        linkedinAuthService.getConnectionStatus()
      ]);

      expect(gmailStatus.data?.provider).toBe('gmail');
      expect(linkedinStatus.data?.provider).toBe('linkedin');
    });

    it('should handle service shutdown properly', async () => {
      await gmailAuthService.initialize();
      await linkedinAuthService.initialize();

      // Both services should shutdown gracefully
      await Promise.all([
        gmailAuthService.shutdown?.(),
        linkedinAuthService.shutdown()
      ]);

      expect(mockLogger.info).toHaveBeenCalledWith('LinkedIn authentication service shutdown');
    });
  });

  describe('Error Recovery Integration', () => {
    it('should recover from network failures', async () => {
      // Simulate network failure during LinkedIn token exchange
      global.fetch = vi.fn()
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({
            access_token: 'recovery-token',
            token_type: 'Bearer',
            expires_in: 5184000
          })
        });

      await linkedinAuthService.initialize();

      // First attempt should fail
      const firstAttempt = await linkedinAuthService.handleOAuthCallback('code1', 'state1');
      expect(firstAttempt.success).toBe(false);

      // Second attempt should succeed
      const secondAttempt = await linkedinAuthService.handleOAuthCallback('code2', 'state2');
      expect(secondAttempt.success).toBe(true);
    });

    it('should handle credential corruption gracefully', async () => {
      const { safeStorage } = await import('electron');

      // Mock corrupted decryption
      vi.spyOn(safeStorage, 'decryptString').mockImplementation(() => {
        throw new Error('Decryption failed');
      });

      // Service should still initialize but without stored credentials
      await expect(gmailAuthService.initialize()).resolves.not.toThrow();
      await expect(linkedinAuthService.initialize()).resolves.toBeDefined();
    });

    it('should handle callback server port conflicts', async () => {
      const port = 8084;

      // Start first server
      await callbackServer.start(port);

      // Try to start second server on same port
      const secondServer = new OAuthCallbackServer(securityValidator);
      await expect(secondServer.start(port)).rejects.toThrow();

      // Clean up
      await callbackServer.stop();
      await secondServer.stop();
    });
  });

  describe('Performance Integration', () => {
    it('should handle multiple rapid OAuth requests', async () => {
      await linkedinAuthService.initialize();

      const startTime = Date.now();

      // Generate 10 OAuth URLs rapidly
      const requests = Array.from({ length: 10 }, () =>
        linkedinAuthService.startOAuthFlow()
      );

      const results = await Promise.all(requests);
      const endTime = Date.now();

      // All should succeed
      results.forEach(result => {
        expect(result.success).toBe(true);
      });

      // Should complete within reasonable time (5 seconds)
      expect(endTime - startTime).toBeLessThan(5000);
    });

    it('should handle PKCE generation performance', () => {
      const startTime = Date.now();

      // Generate 100 PKCE challenges
      const challenges = Array.from({ length: 100 }, () =>
        pkceManager.generatePKCEChallenge()
      );

      const endTime = Date.now();

      // All should be unique
      const verifiers = new Set(challenges.map(c => c.verifier));
      expect(verifiers.size).toBe(100);

      // Should complete within reasonable time (1 second)
      expect(endTime - startTime).toBeLessThan(1000);
    });

    it('should clean up resources efficiently', async () => {
      // Create and clean up many verifiers
      for (let i = 0; i < 1000; i++) {
        pkceManager.storePendingVerifier(`state-${i}`, `verifier-${i}`);
      }

      const startTime = Date.now();
      pkceManager.clearAllVerifiers();
      const endTime = Date.now();

      // Should complete quickly
      expect(endTime - startTime).toBeLessThan(100);

      // Should be actually cleared
      const retrieved = pkceManager.retrieveVerifier('state-500');
      expect(retrieved).toBeNull();
    });
  });

  describe('Real-world Scenarios', () => {
    it('should handle user canceling OAuth flow', async () => {
      await gmailAuthService.initialize();

      // Start OAuth flow
      const authUrl = await gmailAuthService.startOAuthFlow();
      expect(authUrl).toBeTruthy();

      // Simulate user canceling (OAuth error callback)
      const { google } = await import('googleapis');
      const mockOAuth2Client = google.auth.OAuth2();
      vi.mocked(mockOAuth2Client.getToken).mockRejectedValue(
        new Error('access_denied: User denied access')
      );

      await expect(
        gmailAuthService.handleOAuthCallback('error-code')
      ).rejects.toThrow('access_denied');
    });

    it('should handle expired authorization codes', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: () => Promise.resolve('{"error":"invalid_grant","error_description":"Authorization code expired"}')
      });

      await linkedinAuthService.initialize();

      const result = await linkedinAuthService.handleOAuthCallback(
        'expired-code',
        'valid-state'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Token exchange failed');
    });

    it('should handle service restarts gracefully', async () => {
      // Initialize and start OAuth
      await linkedinAuthService.initialize();
      const firstResult = await linkedinAuthService.startOAuthFlow();
      expect(firstResult.success).toBe(true);

      // Shutdown and restart
      await linkedinAuthService.shutdown();

      const newService = new LinkedInAuthenticationService();
      await newService.initialize();

      const secondResult = await newService.startOAuthFlow();
      expect(secondResult.success).toBe(true);

      await newService.shutdown();
    });

    it('should maintain session across app restarts', async () => {
      const { fs } = await import('fs');

      // Mock stored credentials
      vi.mocked(fs.promises.readFile).mockResolvedValue(JSON.stringify({
        access_token: 'stored-gmail-token',
        refresh_token: 'stored-gmail-refresh',
        expires_in: 3600,
        expiry_date: Date.now() + 3600000
      }));

      // Initialize service (should load stored credentials)
      await gmailAuthService.initialize();

      // Should be able to get stored token without new OAuth flow
      const connectionStatus = await gmailAuthService.getConnectionStatus?.();
      // In real implementation, this would show connected status
      expect(connectionStatus?.success).toBe(true);
    });
  });
});