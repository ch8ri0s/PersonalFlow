/**
 * Tests for PlatformSecureStorage
 * Platform-native secure storage for OAuth tokens and sensitive credentials
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PlatformSecureStorage } from '../../../../src/services/kg/PlatformSecureStorage';
import type { OAuthConfig, IntegrationTokens } from '../../../../src/services/kg/PlatformSecureStorage';

// Mock keytar
vi.mock('keytar', () => ({
  setPassword: vi.fn(),
  getPassword: vi.fn(),
  deletePassword: vi.fn(),
  findCredentials: vi.fn(),
}));

const keytar = await import('keytar');

describe('PlatformSecureStorage', () => {
  let storage: PlatformSecureStorage;

  beforeEach(() => {
    vi.clearAllMocks();
    storage = new PlatformSecureStorage();
  });

  afterEach(() => {
    storage.clearCache();
  });

  describe('OAuth Configuration', () => {
    const mockOAuthConfig: OAuthConfig = {
      provider: 'google',
      client_id: 'test-client-id',
      client_secret: 'test-client-secret',
      redirect_uri: 'http://localhost:3000/callback',
      scopes: ['openid', 'profile', 'email'],
    };

    describe('storeOAuthConfig', () => {
      it('should store OAuth config in platform keystore', async () => {
        vi.mocked(keytar.setPassword).mockResolvedValue();

        const result = await storage.storeOAuthConfig('google', mockOAuthConfig);

        expect(result.success).toBe(true);
        expect(keytar.setPassword).toHaveBeenCalledWith(
          'PersonalFlow-CRM',
          'oauth_google',
          JSON.stringify(mockOAuthConfig)
        );
      });

      it('should clear cache after storing', async () => {
        vi.mocked(keytar.setPassword).mockResolvedValue();
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockOAuthConfig));

        // First get (populates cache)
        await storage.getOAuthConfig('google');
        expect(keytar.getPassword).toHaveBeenCalledTimes(1);

        // Store (should clear cache)
        await storage.storeOAuthConfig('google', mockOAuthConfig);

        // Second get (should hit keytar again, not cache)
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockOAuthConfig));
        await storage.getOAuthConfig('google');
        expect(keytar.getPassword).toHaveBeenCalledTimes(2);
      });

      it('should handle storage errors gracefully', async () => {
        const error = new Error('Keystore access denied');
        vi.mocked(keytar.setPassword).mockRejectedValue(error);

        const result = await storage.storeOAuthConfig('google', mockOAuthConfig);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Keystore access denied');
      });
    });

    describe('getOAuthConfig', () => {
      it('should retrieve OAuth config from platform keystore', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockOAuthConfig));

        const result = await storage.getOAuthConfig('google');

        expect(result.success).toBe(true);
        expect(result.data).toEqual(mockOAuthConfig);
        expect(keytar.getPassword).toHaveBeenCalledWith('PersonalFlow-CRM', 'oauth_google');
      });

      it('should cache OAuth config after first retrieval', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockOAuthConfig));

        // First call
        const result1 = await storage.getOAuthConfig('google');
        expect(result1.success).toBe(true);
        expect(keytar.getPassword).toHaveBeenCalledTimes(1);

        // Second call (should use cache)
        const result2 = await storage.getOAuthConfig('google');
        expect(result2.success).toBe(true);
        expect(keytar.getPassword).toHaveBeenCalledTimes(1); // Still 1
      });

      it('should return error if config not found', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue(null);

        const result = await storage.getOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });

      it('should handle JSON parse errors', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue('invalid-json');

        const result = await storage.getOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toBeTruthy();
      });

      it('should handle keytar errors', async () => {
        const error = new Error('Keystore unavailable');
        vi.mocked(keytar.getPassword).mockRejectedValue(error);

        const result = await storage.getOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Keystore unavailable');
      });
    });

    describe('deleteOAuthConfig', () => {
      it('should delete OAuth config from platform keystore', async () => {
        vi.mocked(keytar.deletePassword).mockResolvedValue(true);

        const result = await storage.deleteOAuthConfig('google');

        expect(result.success).toBe(true);
        expect(keytar.deletePassword).toHaveBeenCalledWith('PersonalFlow-CRM', 'oauth_google');
      });

      it('should clear cache after deletion', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockOAuthConfig));
        vi.mocked(keytar.deletePassword).mockResolvedValue(true);

        // Populate cache
        await storage.getOAuthConfig('google');

        // Delete
        await storage.deleteOAuthConfig('google');

        // Should hit keytar again (cache cleared)
        vi.mocked(keytar.getPassword).mockResolvedValue(null);
        const result = await storage.getOAuthConfig('google');
        expect(result.success).toBe(false);
      });

      it('should return error if config not found', async () => {
        vi.mocked(keytar.deletePassword).mockResolvedValue(false);

        const result = await storage.deleteOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });

      it('should handle deletion errors', async () => {
        const error = new Error('Access denied');
        vi.mocked(keytar.deletePassword).mockRejectedValue(error);

        const result = await storage.deleteOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Access denied');
      });
    });
  });

  describe('Integration Tokens', () => {
    const mockTokens: IntegrationTokens = {
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expires_at: '2025-12-31T23:59:59Z',
      scope: 'openid profile email',
    };

    describe('storeIntegrationTokens', () => {
      it('should store integration tokens in platform keystore', async () => {
        vi.mocked(keytar.setPassword).mockResolvedValue();

        const result = await storage.storeIntegrationTokens('google-oauth', mockTokens);

        expect(result.success).toBe(true);
        expect(keytar.setPassword).toHaveBeenCalledWith(
          'PersonalFlow-CRM',
          'integration_tokens_google-oauth',
          JSON.stringify(mockTokens)
        );
      });

      it('should clear cache after storing', async () => {
        vi.mocked(keytar.setPassword).mockResolvedValue();
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockTokens));

        // Populate cache
        await storage.getIntegrationTokens('google-oauth');

        // Store (clears cache)
        await storage.storeIntegrationTokens('google-oauth', mockTokens);

        // Should hit keytar again
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockTokens));
        await storage.getIntegrationTokens('google-oauth');
        expect(keytar.getPassword).toHaveBeenCalledTimes(2);
      });

      it('should handle storage errors', async () => {
        const error = new Error('Permission denied');
        vi.mocked(keytar.setPassword).mockRejectedValue(error);

        const result = await storage.storeIntegrationTokens('google-oauth', mockTokens);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Permission denied');
      });
    });

    describe('getIntegrationTokens', () => {
      it('should retrieve integration tokens from platform keystore', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockTokens));

        const result = await storage.getIntegrationTokens('google-oauth');

        expect(result).toEqual(mockTokens);
        expect(keytar.getPassword).toHaveBeenCalledWith(
          'PersonalFlow-CRM',
          'integration_tokens_google-oauth'
        );
      });

      it('should cache integration tokens', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockTokens));

        await storage.getIntegrationTokens('google-oauth');
        await storage.getIntegrationTokens('google-oauth');

        expect(keytar.getPassword).toHaveBeenCalledTimes(1);
      });

      it('should return null if tokens not found', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue(null);

        const result = await storage.getIntegrationTokens('google-oauth');

        expect(result).toBeNull();
      });

      it('should handle retrieval errors', async () => {
        const error = new Error('Keystore error');
        vi.mocked(keytar.getPassword).mockRejectedValue(error);

        const result = await storage.getIntegrationTokens('google-oauth');

        expect(result).toBeNull();
      });
    });

    describe('deleteIntegrationTokens', () => {
      it('should delete integration tokens from platform keystore', async () => {
        vi.mocked(keytar.deletePassword).mockResolvedValue(true);

        const result = await storage.deleteIntegrationTokens('google-oauth');

        expect(result.success).toBe(true);
        expect(keytar.deletePassword).toHaveBeenCalledWith(
          'PersonalFlow-CRM',
          'integration_tokens_google-oauth'
        );
      });

      it('should clear cache after deletion', async () => {
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockTokens));
        vi.mocked(keytar.deletePassword).mockResolvedValue(true);

        // Populate cache
        await storage.getIntegrationTokens('google-oauth');

        // Delete
        await storage.deleteIntegrationTokens('google-oauth');

        // Should hit keytar again
        vi.mocked(keytar.getPassword).mockResolvedValue(null);
        const result = await storage.getIntegrationTokens('google-oauth');
        expect(result).toBeNull();
      });

      it('should return error if tokens not found', async () => {
        vi.mocked(keytar.deletePassword).mockResolvedValue(false);

        const result = await storage.deleteIntegrationTokens('google-oauth');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });
    });
  });

  describe('Utility Methods', () => {
    describe('getAllCredentials', () => {
      it('should list all stored credentials', async () => {
        const mockCredentials = [
          { account: 'oauth_google', password: 'encrypted-data' },
          { account: 'oauth_linkedin', password: 'encrypted-data' },
          { account: 'integration_tokens_google-oauth', password: 'encrypted-data' },
        ];
        vi.mocked(keytar.findCredentials).mockResolvedValue(mockCredentials);

        const accounts = await storage.getAllCredentials();

        expect(accounts).toEqual(['oauth_google', 'oauth_linkedin', 'integration_tokens_google-oauth']);
        expect(keytar.findCredentials).toHaveBeenCalledWith('PersonalFlow-CRM');
      });

      it('should return empty array on error', async () => {
        vi.mocked(keytar.findCredentials).mockRejectedValue(new Error('Access denied'));

        const accounts = await storage.getAllCredentials();

        expect(accounts).toEqual([]);
      });
    });

    describe('clearCache', () => {
      it('should clear all cached credentials', async () => {
        const mockOAuthConfig: OAuthConfig = {
          provider: 'google',
          client_id: 'test',
          client_secret: 'test',
          redirect_uri: 'http://localhost',
          scopes: [],
        };
        vi.mocked(keytar.getPassword).mockResolvedValue(JSON.stringify(mockOAuthConfig));

        // Populate cache
        await storage.getOAuthConfig('google');
        expect(keytar.getPassword).toHaveBeenCalledTimes(1);

        // Clear cache
        storage.clearCache();

        // Should hit keytar again
        await storage.getOAuthConfig('google');
        expect(keytar.getPassword).toHaveBeenCalledTimes(2);
      });
    });

    describe('isAvailable', () => {
      it('should always return true (keytar abstracts platform differences)', () => {
        expect(storage.isAvailable()).toBe(true);
      });
    });
  });

  describe('Security Properties', () => {
    it('should store credentials per-service with proper isolation', async () => {
      const mockOAuthConfig: OAuthConfig = {
        provider: 'google',
        client_id: 'test',
        client_secret: 'test',
        redirect_uri: 'http://localhost',
        scopes: [],
      };
      vi.mocked(keytar.setPassword).mockResolvedValue();

      await storage.storeOAuthConfig('google', mockOAuthConfig);

      expect(keytar.setPassword).toHaveBeenCalledWith(
        'PersonalFlow-CRM', // Service isolation
        expect.any(String),
        expect.any(String)
      );
    });

    it('should use unique account names for different providers', async () => {
      vi.mocked(keytar.getPassword).mockResolvedValue('{}');

      await storage.getOAuthConfig('google');
      await storage.getOAuthConfig('linkedin');

      expect(keytar.getPassword).toHaveBeenCalledWith('PersonalFlow-CRM', 'oauth_google');
      expect(keytar.getPassword).toHaveBeenCalledWith('PersonalFlow-CRM', 'oauth_linkedin');
    });
  });
});
