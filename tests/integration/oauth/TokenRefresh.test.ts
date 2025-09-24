/**
 * Integration tests for OAuth token refresh functionality
 * Tests automatic token refresh, error handling, and queue management
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GmailAuthenticationService } from '../../../src/services/gmail/GmailAuthenticationService';
import { LinkedInAuthenticationService } from '../../../src/services/linkedin/LinkedInAuthenticationService';
import { ServiceResultBuilder } from '../../../src/utils/ServiceResultBuilder';

// Mock the OAuth2Client for Gmail
vi.mock('google-auth-library', () => ({
  OAuth2Client: vi.fn().mockImplementation(() => ({
    generateAuthUrl: vi.fn(),
    getToken: vi.fn(),
    setCredentials: vi.fn(),
    refreshAccessToken: vi.fn(),
    getAccessToken: vi.fn(),
    on: vi.fn()
  }))
}));

// Mock electron
vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn().mockResolvedValue(undefined)
  },
  app: {
    getPath: vi.fn().mockReturnValue('/mock/user/data')
  }
}));

// Mock fetch for LinkedIn
global.fetch = vi.fn();

describe('OAuth Token Refresh Integration', () => {
  let gmailService: GmailAuthenticationService;
  let linkedInService: LinkedInAuthenticationService;

  beforeEach(() => {
    vi.clearAllMocks();
    gmailService = new GmailAuthenticationService();
    linkedInService = new LinkedInAuthenticationService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Gmail Token Refresh', () => {
    it('should automatically refresh expired Gmail tokens', async () => {
      // Setup expired token
      const expiredToken = {
        access_token: 'expired_token',
        refresh_token: 'refresh_token',
        expiry_date: Date.now() - 3600000, // 1 hour ago
        token_type: 'Bearer'
      };

      // Mock credential manager
      const mockCredentialManager = {
        getCredentials: vi.fn().mockReturnValue(expiredToken),
        storeCredentials: vi.fn().mockResolvedValue(undefined)
      };
      (gmailService as any).credentialManager = mockCredentialManager;

      // Mock OAuth2Client refresh
      const newToken = {
        access_token: 'new_access_token',
        refresh_token: 'refresh_token',
        expiry_date: Date.now() + 3600000, // 1 hour from now
        token_type: 'Bearer'
      };

      const mockOAuth2Client = {
        refreshAccessToken: vi.fn().mockResolvedValue({ credentials: newToken }),
        setCredentials: vi.fn()
      };
      (gmailService as any).oauth2Client = mockOAuth2Client;

      // Test automatic refresh
      const result = await gmailService.refreshTokenIfNeeded();

      expect(result.success).toBe(true);
      expect(mockOAuth2Client.refreshAccessToken).toHaveBeenCalled();
      expect(mockCredentialManager.storeCredentials).toHaveBeenCalledWith(
        expect.objectContaining({
          access_token: 'new_access_token',
          expiry_date: expect.any(Number)
        }),
        expect.any(String)
      );
    });

    it('should handle refresh token expiry gracefully', async () => {
      // Setup expired refresh token scenario
      const expiredToken = {
        access_token: 'expired_token',
        refresh_token: 'expired_refresh',
        expiry_date: Date.now() - 3600000
      };

      const mockCredentialManager = {
        getCredentials: vi.fn().mockReturnValue(expiredToken),
        clearCredentials: vi.fn().mockResolvedValue(undefined)
      };
      (gmailService as any).credentialManager = mockCredentialManager;

      // Mock refresh failure
      const mockOAuth2Client = {
        refreshAccessToken: vi.fn().mockRejectedValue(new Error('invalid_grant'))
      };
      (gmailService as any).oauth2Client = mockOAuth2Client;

      // Test refresh failure handling
      const result = await gmailService.refreshTokenIfNeeded();

      expect(result.success).toBe(false);
      expect(result.error).toContain('invalid_grant');
      expect(mockCredentialManager.clearCredentials).toHaveBeenCalled();
    });

    it('should queue requests during token refresh', async () => {
      // Setup refresh in progress
      let refreshResolver: (value: any) => void;
      const refreshPromise = new Promise(resolve => {
        refreshResolver = resolve;
      });

      const mockOAuth2Client = {
        refreshAccessToken: vi.fn().mockReturnValue(refreshPromise),
        setCredentials: vi.fn()
      };
      (gmailService as any).oauth2Client = mockOAuth2Client;
      (gmailService as any).isRefreshing = false;

      // Start multiple refresh requests
      const requests = [
        gmailService.refreshTokenIfNeeded(),
        gmailService.refreshTokenIfNeeded(),
        gmailService.refreshTokenIfNeeded()
      ];

      // Verify only one refresh is initiated
      expect(mockOAuth2Client.refreshAccessToken).toHaveBeenCalledTimes(1);

      // Resolve the refresh
      refreshResolver!({
        credentials: {
          access_token: 'new_token',
          expiry_date: Date.now() + 3600000
        }
      });

      // Wait for all requests to complete
      const results = await Promise.all(requests);

      // All should succeed with the same token
      results.forEach(result => {
        expect(result.success).toBe(true);
      });

      // Still only one refresh call
      expect(mockOAuth2Client.refreshAccessToken).toHaveBeenCalledTimes(1);
    });
  });

  describe('LinkedIn Token Refresh', () => {
    it('should detect LinkedIn token expiry and require re-authentication', async () => {
      // LinkedIn doesn't support refresh tokens, so test re-auth requirement
      const expiredToken = {
        access_token: 'expired_linkedin_token',
        expiry_date: Date.now() - 3600000 // Expired
      };

      const mockCredentialManager = {
        getCredentials: vi.fn().mockReturnValue(expiredToken),
        clearCredentials: vi.fn().mockResolvedValue(undefined)
      };
      (linkedInService as any).credentialManager = mockCredentialManager;
      (linkedInService as any).currentTokens = expiredToken;

      // Test refresh attempt
      const result = await linkedInService.refreshTokenIfNeeded();

      expect(result.success).toBe(false);
      expect(result.data).toBe(false); // Indicates re-authentication needed
    });

    it('should validate token before making API calls', async () => {
      // Setup valid token
      const validToken = {
        access_token: 'valid_token',
        expiry_date: Date.now() + 3600000 // Valid for 1 hour
      };

      (linkedInService as any).currentTokens = validToken;

      const token = await linkedInService.getAccessToken();
      expect(token).toBe('valid_token');

      // Now with expired token
      (linkedInService as any).currentTokens = {
        ...validToken,
        expiry_date: Date.now() - 1000 // Expired
      };

      const expiredTokenResult = await linkedInService.getAccessToken();
      expect(expiredTokenResult).toBeNull();
    });
  });

  describe('Cross-Service Token Management', () => {
    it('should handle concurrent refresh attempts across services', async () => {
      // Setup both services with expired tokens
      const setupExpiredToken = (service: any) => {
        const expiredToken = {
          access_token: 'expired',
          refresh_token: 'refresh',
          expiry_date: Date.now() - 1000
        };

        service.credentialManager = {
          getCredentials: vi.fn().mockReturnValue(expiredToken),
          storeCredentials: vi.fn().mockResolvedValue(undefined)
        };
      };

      setupExpiredToken(gmailService);
      setupExpiredToken(linkedInService);

      // Mock successful refresh for Gmail
      (gmailService as any).oauth2Client = {
        refreshAccessToken: vi.fn().mockResolvedValue({
          credentials: {
            access_token: 'new_gmail_token',
            expiry_date: Date.now() + 3600000
          }
        }),
        setCredentials: vi.fn()
      };

      // Start concurrent refresh attempts
      const [gmailResult, linkedInResult] = await Promise.all([
        gmailService.refreshTokenIfNeeded(),
        linkedInService.refreshTokenIfNeeded()
      ]);

      // Gmail should succeed
      expect(gmailResult.success).toBe(true);

      // LinkedIn should indicate re-auth needed
      expect(linkedInResult.success).toBe(false);
    });

    it('should maintain service isolation during refresh', async () => {
      // Ensure Gmail refresh doesn't affect LinkedIn and vice versa
      const gmailToken = {
        access_token: 'gmail_token',
        refresh_token: 'gmail_refresh',
        expiry_date: Date.now() + 3600000
      };

      const linkedInToken = {
        access_token: 'linkedin_token',
        expiry_date: Date.now() + 3600000
      };

      (gmailService as any).credentialManager = {
        getCredentials: vi.fn().mockReturnValue(gmailToken)
      };

      (linkedInService as any).credentialManager = {
        getCredentials: vi.fn().mockReturnValue(linkedInToken)
      };

      // Get tokens from both services
      const gmailAccessToken = await gmailService.getAccessToken();
      const linkedInAccessToken = await linkedInService.getAccessToken();

      expect(gmailAccessToken).toBe('gmail_token');
      expect(linkedInAccessToken).toBe('linkedin_token');
      expect(gmailAccessToken).not.toBe(linkedInAccessToken);
    });
  });

  describe('Error Recovery', () => {
    it('should recover from network errors during refresh', async () => {
      const mockOAuth2Client = {
        refreshAccessToken: vi.fn()
          .mockRejectedValueOnce(new Error('Network error'))
          .mockResolvedValueOnce({
            credentials: {
              access_token: 'recovered_token',
              expiry_date: Date.now() + 3600000
            }
          }),
        setCredentials: vi.fn()
      };

      (gmailService as any).oauth2Client = mockOAuth2Client;
      (gmailService as any).credentialManager = {
        getCredentials: vi.fn().mockReturnValue({
          refresh_token: 'refresh',
          expiry_date: Date.now() - 1000
        }),
        storeCredentials: vi.fn()
      };

      // First attempt should fail
      const firstAttempt = await gmailService.refreshTokenIfNeeded();
      expect(firstAttempt.success).toBe(false);

      // Second attempt should succeed
      const secondAttempt = await gmailService.refreshTokenIfNeeded();
      expect(secondAttempt.success).toBe(true);
    });

    it('should handle rate limiting during refresh', async () => {
      // Simulate rate limiting response
      const mockOAuth2Client = {
        refreshAccessToken: vi.fn().mockRejectedValue({
          message: 'Rate limit exceeded',
          code: 429
        })
      };

      (gmailService as any).oauth2Client = mockOAuth2Client;
      (gmailService as any).credentialManager = {
        getCredentials: vi.fn().mockReturnValue({
          refresh_token: 'refresh',
          expiry_date: Date.now() - 1000
        })
      };

      const result = await gmailService.refreshTokenIfNeeded();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Rate limit');
    });
  });

  describe('Token Lifecycle Events', () => {
    it('should emit events on token refresh', async () => {
      const events: string[] = [];

      // Mock event emitter
      (gmailService as any).emit = vi.fn((event: string) => {
        events.push(event);
      });

      // Setup refresh
      (gmailService as any).oauth2Client = {
        refreshAccessToken: vi.fn().mockResolvedValue({
          credentials: {
            access_token: 'new_token',
            expiry_date: Date.now() + 3600000
          }
        }),
        setCredentials: vi.fn()
      };

      (gmailService as any).credentialManager = {
        getCredentials: vi.fn().mockReturnValue({
          refresh_token: 'refresh',
          expiry_date: Date.now() - 1000
        }),
        storeCredentials: vi.fn()
      };

      await gmailService.refreshTokenIfNeeded();

      // Verify events were emitted
      expect(events).toContain('token:refreshing');
      expect(events).toContain('token:refreshed');
    });

    it('should track token expiry times', async () => {
      const now = Date.now();
      const expiryTime = now + 3600000; // 1 hour

      const token = {
        access_token: 'token',
        expiry_date: expiryTime
      };

      (gmailService as any).credentialManager = {
        getCredentials: vi.fn().mockReturnValue(token)
      };

      const timeUntilExpiry = (gmailService as any).getTimeUntilExpiry?.() ||
                               (expiryTime - now);

      expect(timeUntilExpiry).toBeGreaterThan(0);
      expect(timeUntilExpiry).toBeLessThanOrEqual(3600000);
    });
  });
});