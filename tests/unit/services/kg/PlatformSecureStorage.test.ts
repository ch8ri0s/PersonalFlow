/**
 * Tests for PlatformSecureStorage
 * Platform-native secure storage for OAuth tokens and sensitive credentials
 * Uses safeStorage-based keychain utility (not keytar)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PlatformSecureStorage } from '../../../../src/services/kg/PlatformSecureStorage';
import type { OAuthConfig, IntegrationTokens } from '../../../../src/services/kg/PlatformSecureStorage';

// Mock the keychain utility (safeStorage-based)
vi.mock('../../../../src/utils/keychain.js', () => {
  const store = new Map<string, string>();
  return {
    default: {
      getPassword: vi.fn().mockImplementation((service: string, account: string) => {
        const key = `${service}:${account}`;
        return Promise.resolve(store.get(key) ?? null);
      }),
      setPassword: vi.fn().mockImplementation((service: string, account: string, password: string) => {
        const key = `${service}:${account}`;
        store.set(key, password);
        return Promise.resolve();
      }),
      deletePassword: vi.fn().mockImplementation((service: string, account: string) => {
        const key = `${service}:${account}`;
        const existed = store.has(key);
        store.delete(key);
        return Promise.resolve(existed);
      }),
      __store: store,
    },
  };
});

const keychainModule = await import('../../../../src/utils/keychain.js');
const keychain = keychainModule.default;

describe('PlatformSecureStorage', () => {
  let storage: PlatformSecureStorage;

  beforeEach(() => {
    vi.clearAllMocks();
    (keychain as any).__store.clear();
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
        const result = await storage.storeOAuthConfig('google', mockOAuthConfig);

        expect(result.success).toBe(true);
        expect(keychain.setPassword).toHaveBeenCalledWith(
          'PersonalFlow-CRM',
          'oauth_google',
          JSON.stringify(mockOAuthConfig)
        );
      });

      it('should clear cache after storing', async () => {
        // First get (populates cache via store)
        await storage.getOAuthConfig('google');
        expect(keychain.getPassword).toHaveBeenCalledTimes(1);

        // Store (should clear cache)
        await storage.storeOAuthConfig('google', mockOAuthConfig);

        // Second get (should hit keychain again, not cache)
        await storage.getOAuthConfig('google');
        expect(keychain.getPassword).toHaveBeenCalledTimes(2);
      });

      it('should handle storage errors gracefully', async () => {
        vi.mocked(keychain.setPassword).mockRejectedValueOnce(new Error('Keystore access denied'));

        const result = await storage.storeOAuthConfig('google', mockOAuthConfig);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Keystore access denied');
      });
    });

    describe('getOAuthConfig', () => {
      it('should retrieve OAuth config from platform keystore', async () => {
        // Pre-store the config
        await storage.storeOAuthConfig('google', mockOAuthConfig);
        storage.clearCache(); // Force re-read

        const result = await storage.getOAuthConfig('google');

        expect(result.success).toBe(true);
        expect(result.data).toEqual(mockOAuthConfig);
        expect(keychain.getPassword).toHaveBeenCalledWith('PersonalFlow-CRM', 'oauth_google');
      });

      it('should cache OAuth config after first retrieval', async () => {
        await storage.storeOAuthConfig('google', mockOAuthConfig);
        storage.clearCache();

        // First call
        const result1 = await storage.getOAuthConfig('google');
        expect(result1.success).toBe(true);
        const getCallCount = vi.mocked(keychain.getPassword).mock.calls.length;

        // Second call (should use cache)
        const result2 = await storage.getOAuthConfig('google');
        expect(result2.success).toBe(true);
        expect(keychain.getPassword).toHaveBeenCalledTimes(getCallCount); // Still same count
      });

      it('should return error if config not found', async () => {
        const result = await storage.getOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });

      it('should handle JSON parse errors', async () => {
        vi.mocked(keychain.getPassword).mockResolvedValueOnce('invalid-json');

        const result = await storage.getOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toBeTruthy();
      });

      it('should handle keychain errors', async () => {
        vi.mocked(keychain.getPassword).mockRejectedValueOnce(new Error('Keystore unavailable'));

        const result = await storage.getOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toBe('Keystore unavailable');
      });
    });

    describe('deleteOAuthConfig', () => {
      it('should delete OAuth config from platform keystore', async () => {
        await storage.storeOAuthConfig('google', mockOAuthConfig);

        const result = await storage.deleteOAuthConfig('google');

        expect(result.success).toBe(true);
        expect(keychain.deletePassword).toHaveBeenCalledWith('PersonalFlow-CRM', 'oauth_google');
      });

      it('should clear cache after deletion', async () => {
        await storage.storeOAuthConfig('google', mockOAuthConfig);

        // Populate cache
        await storage.getOAuthConfig('google');

        // Delete
        await storage.deleteOAuthConfig('google');

        // Should hit keychain again (cache cleared) and return not found
        const result = await storage.getOAuthConfig('google');
        expect(result.success).toBe(false);
      });

      it('should return error if config not found', async () => {
        const result = await storage.deleteOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });

      it('should handle deletion errors', async () => {
        vi.mocked(keychain.deletePassword).mockRejectedValueOnce(new Error('Access denied'));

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
        const result = await storage.storeIntegrationTokens('google-oauth', mockTokens);

        expect(result.success).toBe(true);
        expect(keychain.setPassword).toHaveBeenCalledWith(
          'PersonalFlow-CRM',
          'integration_tokens_google-oauth',
          JSON.stringify(mockTokens)
        );
      });

      it('should clear cache after storing', async () => {
        // Populate cache
        await storage.storeIntegrationTokens('google-oauth', mockTokens);
        await storage.getIntegrationTokens('google-oauth');

        // Store again (clears cache)
        await storage.storeIntegrationTokens('google-oauth', mockTokens);

        // Should hit keychain again
        await storage.getIntegrationTokens('google-oauth');
        // getPassword called at least twice (once per getIntegrationTokens)
        expect(vi.mocked(keychain.getPassword).mock.calls.length).toBeGreaterThanOrEqual(2);
      });

      it('should handle storage errors', async () => {
        vi.mocked(keychain.setPassword).mockRejectedValueOnce(new Error('Permission denied'));

        const result = await storage.storeIntegrationTokens('google-oauth', mockTokens);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Permission denied');
      });
    });

    describe('getIntegrationTokens', () => {
      it('should retrieve integration tokens from platform keystore', async () => {
        await storage.storeIntegrationTokens('google-oauth', mockTokens);
        storage.clearCache();

        const result = await storage.getIntegrationTokens('google-oauth');

        expect(result).toEqual(mockTokens);
        expect(keychain.getPassword).toHaveBeenCalledWith(
          'PersonalFlow-CRM',
          'integration_tokens_google-oauth'
        );
      });

      it('should cache integration tokens', async () => {
        await storage.storeIntegrationTokens('google-oauth', mockTokens);
        storage.clearCache();

        await storage.getIntegrationTokens('google-oauth');
        const callCount = vi.mocked(keychain.getPassword).mock.calls.length;
        await storage.getIntegrationTokens('google-oauth');

        expect(keychain.getPassword).toHaveBeenCalledTimes(callCount);
      });

      it('should return null if tokens not found', async () => {
        const result = await storage.getIntegrationTokens('google-oauth');

        expect(result).toBeNull();
      });

      it('should handle retrieval errors', async () => {
        vi.mocked(keychain.getPassword).mockRejectedValueOnce(new Error('Keystore error'));

        const result = await storage.getIntegrationTokens('google-oauth');

        expect(result).toBeNull();
      });
    });

    describe('deleteIntegrationTokens', () => {
      it('should delete integration tokens from platform keystore', async () => {
        await storage.storeIntegrationTokens('google-oauth', mockTokens);

        const result = await storage.deleteIntegrationTokens('google-oauth');

        expect(result.success).toBe(true);
        expect(keychain.deletePassword).toHaveBeenCalledWith(
          'PersonalFlow-CRM',
          'integration_tokens_google-oauth'
        );
      });

      it('should clear cache after deletion', async () => {
        await storage.storeIntegrationTokens('google-oauth', mockTokens);

        // Populate cache
        await storage.getIntegrationTokens('google-oauth');

        // Delete
        await storage.deleteIntegrationTokens('google-oauth');

        // Should return null now
        const result = await storage.getIntegrationTokens('google-oauth');
        expect(result).toBeNull();
      });

      it('should return error if tokens not found', async () => {
        const result = await storage.deleteIntegrationTokens('google-oauth');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });
    });
  });

  describe('Utility Methods', () => {
    describe('clearCache', () => {
      it('should clear all cached credentials', async () => {
        const mockOAuthConfig: OAuthConfig = {
          provider: 'google',
          client_id: 'test',
          client_secret: 'test',
          redirect_uri: 'http://localhost',
          scopes: [],
        };

        await storage.storeOAuthConfig('google', mockOAuthConfig);

        // Populate cache
        await storage.getOAuthConfig('google');
        const callCount = vi.mocked(keychain.getPassword).mock.calls.length;

        // Clear cache
        storage.clearCache();

        // Should hit keychain again
        await storage.getOAuthConfig('google');
        expect(vi.mocked(keychain.getPassword).mock.calls.length).toBe(callCount + 1);
      });
    });

    describe('isAvailable', () => {
      it('should always return true', () => {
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

      await storage.storeOAuthConfig('google', mockOAuthConfig);

      expect(keychain.setPassword).toHaveBeenCalledWith(
        'PersonalFlow-CRM', // Service isolation
        expect.any(String),
        expect.any(String)
      );
    });

    it('should use unique account names for different providers', async () => {
      const mockConfig: OAuthConfig = {
        provider: 'google',
        client_id: 'test',
        client_secret: 'test',
        redirect_uri: 'http://localhost',
        scopes: [],
      };

      await storage.storeOAuthConfig('google', mockConfig);
      storage.clearCache();
      await storage.storeOAuthConfig('linkedin', { ...mockConfig, provider: 'linkedin' });
      storage.clearCache();

      await storage.getOAuthConfig('google');
      await storage.getOAuthConfig('linkedin');

      expect(keychain.getPassword).toHaveBeenCalledWith('PersonalFlow-CRM', 'oauth_google');
      expect(keychain.getPassword).toHaveBeenCalledWith('PersonalFlow-CRM', 'oauth_linkedin');
    });
  });
});
