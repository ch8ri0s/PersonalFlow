/**
 * Tests for SecureConfigService
 * Validates AC2 (OAuth token storage in OS keychain) and AC3 (no plain text credentials)
 * SecureConfigService wraps PlatformSecureStorage for secure credential management
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the keychain utility (safeStorage-based)
vi.mock('../../../../src/utils/keychain.js', () => {
  const store = new Map<string, string>();
  return {
    default: {
      getPassword: vi
        .fn()
        .mockImplementation((service: string, account: string) => {
          const key = `${service}:${account}`;
          return Promise.resolve(store.get(key) ?? null);
        }),
      setPassword: vi
        .fn()
        .mockImplementation(
          (service: string, account: string, password: string) => {
            const key = `${service}:${account}`;
            store.set(key, password);
            return Promise.resolve();
          }
        ),
      deletePassword: vi
        .fn()
        .mockImplementation((service: string, account: string) => {
          const key = `${service}:${account}`;
          const existed = store.has(key);
          store.delete(key);
          return Promise.resolve(existed);
        }),
      __store: store,
    },
  };
});

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock BaseService
vi.mock('../../../../src/services/BaseService.js', () => ({
  BaseService: class MockBaseService {
    constructor(
      public name: string,
      public db: any
    ) {}
    async initialize(): Promise<void> {}
  },
}));

const keychainModule = await import('../../../../src/utils/keychain.js');
const keychain = keychainModule.default;

import {
  SecureConfigService,
  LINKEDIN_OIDC_SCOPES,
} from '../../../../src/services/kg/SecureConfigService';
import type { OAuthConfig } from '../../../../src/services/kg/PlatformSecureStorage';

describe('SecureConfigService', () => {
  let service: SecureConfigService;
  const mockDb: any = {};

  beforeEach(() => {
    vi.clearAllMocks();
    (keychain as any).__store.clear();
    service = new SecureConfigService(mockDb);
  });

  describe('storeOAuthConfig (AC2 - secure credential storage)', () => {
    it('should store OAuth config in platform keystore', async () => {
      const config: OAuthConfig = {
        provider: 'google',
        client_id: 'test-client-id',
        client_secret: 'test-secret',
        redirect_uri: 'http://localhost:3000/callback',
        scopes: ['openid', 'email'],
      };

      const result = await service.storeOAuthConfig('google', config);

      expect(result.success).toBe(true);
      // Verify stored in keychain
      expect(keychain.setPassword).toHaveBeenCalledWith(
        'PersonalFlow-CRM',
        'oauth_google',
        JSON.stringify(config)
      );
    });

    it('should not store credentials in plain text (AC2)', async () => {
      const config: OAuthConfig = {
        provider: 'google',
        client_id: 'test-client-id',
        client_secret: 'super-secret-value',
        redirect_uri: 'http://localhost:3000/callback',
        scopes: ['openid'],
      };

      await service.storeOAuthConfig('google', config);

      // Credentials go through platform keystore, not plain text
      expect(keychain.setPassword).toHaveBeenCalled();
      const call = vi.mocked(keychain.setPassword).mock.calls[0];
      expect(call[0]).toBe('PersonalFlow-CRM'); // Service name for isolation
    });
  });

  describe('getOAuthConfig', () => {
    it('should retrieve stored OAuth config from keystore', async () => {
      const config: OAuthConfig = {
        provider: 'google',
        client_id: 'test-client-id',
        client_secret: 'test-secret',
        redirect_uri: 'http://localhost:3000/callback',
        scopes: ['openid'],
      };

      await service.storeOAuthConfig('google', config);
      service.clearCache();

      const result = await service.getOAuthConfig('google');

      expect(result.success).toBe(true);
      expect(result.data?.client_id).toBe('test-client-id');
      expect(result.data?.client_secret).toBe('test-secret');
    });

    it('should fall back to environment variables when not in keystore', async () => {
      // Set environment variables
      const originalClientId = process.env.GOOGLE_CLIENT_ID;
      const originalClientSecret = process.env.GOOGLE_CLIENT_SECRET;
      process.env.GOOGLE_CLIENT_ID = 'env-client-id';
      process.env.GOOGLE_CLIENT_SECRET = 'env-client-secret';

      try {
        const result = await service.getOAuthConfig('google');

        expect(result.success).toBe(true);
        expect(result.data?.client_id).toBe('env-client-id');
      } finally {
        // Restore
        if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
        else process.env.GOOGLE_CLIENT_ID = originalClientId;
        if (originalClientSecret === undefined)
          delete process.env.GOOGLE_CLIENT_SECRET;
        else process.env.GOOGLE_CLIENT_SECRET = originalClientSecret;
      }
    });

    it('should return error when no credentials configured', async () => {
      const originalClientId = process.env.GOOGLE_CLIENT_ID;
      const originalClientSecret = process.env.GOOGLE_CLIENT_SECRET;
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;

      try {
        const result = await service.getOAuthConfig('google');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not configured');
      } finally {
        if (originalClientId !== undefined)
          process.env.GOOGLE_CLIENT_ID = originalClientId;
        if (originalClientSecret !== undefined)
          process.env.GOOGLE_CLIENT_SECRET = originalClientSecret;
      }
    });
  });

  describe('LinkedIn OIDC scopes (single source of truth)', () => {
    it('exports the OpenID Connect scope set and nothing legacy', () => {
      expect([...LINKEDIN_OIDC_SCOPES]).toEqual(['openid', 'profile', 'email']);
      expect(LINKEDIN_OIDC_SCOPES).not.toContain('r_liteprofile');
      expect(LINKEDIN_OIDC_SCOPES).not.toContain('r_emailaddress');
      expect(LINKEDIN_OIDC_SCOPES).not.toContain('w_member_social');
    });

    it("getOAuthCredential('linkedin','scopes') serves the canonical set", async () => {
      const scopes = await service.getOAuthCredential('linkedin', 'scopes');
      expect(scopes).toBe('openid,profile,email');
    });

    it('serves scopes even when no LinkedIn credentials are configured', async () => {
      const originalId = process.env.LINKEDIN_CLIENT_ID;
      const originalSecret = process.env.LINKEDIN_CLIENT_SECRET;
      delete process.env.LINKEDIN_CLIENT_ID;
      delete process.env.LINKEDIN_CLIENT_SECRET;

      try {
        // client_id is unavailable...
        expect(
          await service.getOAuthCredential('linkedin', 'client_id')
        ).toBeNull();
        // ...but scopes are a protocol constant and must still resolve.
        expect(await service.getOAuthCredential('linkedin', 'scopes')).toBe(
          'openid,profile,email'
        );
      } finally {
        if (originalId !== undefined)
          process.env.LINKEDIN_CLIENT_ID = originalId;
        if (originalSecret !== undefined)
          process.env.LINKEDIN_CLIENT_SECRET = originalSecret;
      }
    });

    it('ignores a stale legacy scope set persisted in the keystore', async () => {
      // A keystore entry written by an older build still carries the
      // deprecated pre-OIDC scopes. Serving it would silently resurrect a
      // broken authorization request.
      await service.storeOAuthConfig('linkedin', {
        provider: 'linkedin',
        client_id: 'stale-id',
        client_secret: 'stale-secret',
        redirect_uri: 'http://localhost:3003/auth/linkedin/callback',
        scopes: ['r_liteprofile', 'r_emailaddress', 'w_member_social'],
      });
      service.clearCache();

      expect(await service.getOAuthCredential('linkedin', 'scopes')).toBe(
        'openid,profile,email'
      );
    });

    it('still resolves linkedin client_id — the lookup the DMA connector shares', async () => {
      // dma/LinkedInDmaService.getDmaOAuthConfig() calls exactly this.
      await service.storeOAuthConfig('linkedin', {
        provider: 'linkedin',
        client_id: 'shared-linkedin-client-id',
        client_secret: 'shared-secret',
        redirect_uri: 'http://localhost:3003/auth/linkedin/callback',
        scopes: ['openid', 'profile', 'email'],
      });
      service.clearCache();

      expect(await service.getOAuthCredential('linkedin', 'client_id')).toBe(
        'shared-linkedin-client-id'
      );
      expect(
        await service.getOAuthCredential('linkedin', 'client_secret')
      ).toBe('shared-secret');
    });

    it('leaves the google scope list untouched', async () => {
      const originalId = process.env.GOOGLE_CLIENT_ID;
      const originalSecret = process.env.GOOGLE_CLIENT_SECRET;
      process.env.GOOGLE_CLIENT_ID = 'g-id';
      process.env.GOOGLE_CLIENT_SECRET = 'g-secret';

      try {
        const scopes = await service.getOAuthCredential('google', 'scopes');
        expect(scopes).toContain(
          'https://www.googleapis.com/auth/gmail.metadata'
        );
        expect(scopes).not.toContain('openid,profile,email');
      } finally {
        if (originalId === undefined) delete process.env.GOOGLE_CLIENT_ID;
        else process.env.GOOGLE_CLIENT_ID = originalId;
        if (originalSecret === undefined)
          delete process.env.GOOGLE_CLIENT_SECRET;
        else process.env.GOOGLE_CLIENT_SECRET = originalSecret;
      }
    });
  });

  describe('Microsoft identity-platform credentials (env-backed)', () => {
    const saved = {
      id: process.env.MICROSOFT_CLIENT_ID,
      tenant: process.env.MICROSOFT_TENANT,
    };
    afterEach(() => {
      for (const [key, value] of [
        ['MICROSOFT_CLIENT_ID', saved.id],
        ['MICROSOFT_TENANT', saved.tenant],
      ] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });

    it('serves client_id and tenant from env', async () => {
      process.env.MICROSOFT_CLIENT_ID = 'ms-client';
      process.env.MICROSOFT_TENANT = 'organizations';
      expect(await service.getOAuthCredential('microsoft', 'client_id')).toBe(
        'ms-client'
      );
      expect(await service.getOAuthCredential('microsoft', 'tenant')).toBe(
        'organizations'
      );
    });

    it('returns null when unset or empty (Vite injects "" for unset vars)', async () => {
      delete process.env.MICROSOFT_CLIENT_ID;
      process.env.MICROSOFT_TENANT = '';
      expect(
        await service.getOAuthCredential('microsoft', 'client_id')
      ).toBeNull();
      expect(
        await service.getOAuthCredential('microsoft', 'tenant')
      ).toBeNull();
    });
  });

  describe('storeIntegrationCredentials (AC2 - token storage)', () => {
    it('should store integration tokens in platform keystore', async () => {
      const tokens = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        expires_at: '2026-12-31T23:59:59Z',
      };

      const result = await service.storeIntegrationCredentials(
        'gmail-123',
        tokens
      );

      expect(result.success).toBe(true);
      expect(keychain.setPassword).toHaveBeenCalledWith(
        'PersonalFlow-CRM',
        'integration_tokens_gmail-123',
        JSON.stringify(tokens)
      );
    });
  });

  describe('getIntegrationCredentials (AC2)', () => {
    it('should retrieve stored integration tokens', async () => {
      const tokens = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        expires_at: '2026-12-31T23:59:59Z',
      };

      await service.storeIntegrationCredentials('gmail-123', tokens);
      service.clearCache();

      const result = await service.getIntegrationCredentials('gmail-123');

      expect(result).toBeDefined();
      expect(result?.access_token).toBe('test-access-token');
      expect(result?.refresh_token).toBe('test-refresh-token');
    });

    it('should return null when no tokens exist', async () => {
      const result = await service.getIntegrationCredentials('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('deleteOAuthConfig', () => {
    it('should delete OAuth config from keystore', async () => {
      const config: OAuthConfig = {
        provider: 'google',
        client_id: 'test',
        client_secret: 'test',
        redirect_uri: 'http://localhost',
        scopes: [],
      };

      await service.storeOAuthConfig('google', config);
      const result = await service.deleteOAuthConfig('google');

      expect(result.success).toBe(true);
    });

    it('should return error when config does not exist', async () => {
      const result = await service.deleteOAuthConfig('nonexistent');

      expect(result.success).toBe(false);
    });
  });

  describe('deleteIntegrationCredentials', () => {
    it('should delete integration tokens from keystore', async () => {
      await service.storeIntegrationCredentials('gmail-123', {
        access_token: 'token',
      });

      const result = await service.deleteIntegrationCredentials('gmail-123');

      expect(result.success).toBe(true);
    });
  });

  describe('isEncryptionAvailable', () => {
    it('should return true when platform storage is available', () => {
      expect(service.isEncryptionAvailable()).toBe(true);
    });
  });

  describe('clearCache', () => {
    it('should clear cached credentials', async () => {
      const config: OAuthConfig = {
        provider: 'google',
        client_id: 'test',
        client_secret: 'test',
        redirect_uri: 'http://localhost',
        scopes: [],
      };

      await service.storeOAuthConfig('google', config);
      // Populate cache
      await service.getOAuthConfig('google');
      const callCountBefore = vi.mocked(keychain.getPassword).mock.calls.length;

      // Clear cache
      service.clearCache();

      // Next call should hit keystore again
      await service.getOAuthConfig('google');
      expect(vi.mocked(keychain.getPassword).mock.calls).toHaveLength(
        callCountBefore + 1
      );
    });
  });

  describe('security isolation', () => {
    it('should use PersonalFlow-CRM service name for keystore isolation', async () => {
      const config: OAuthConfig = {
        provider: 'google',
        client_id: 'test',
        client_secret: 'test',
        redirect_uri: 'http://localhost',
        scopes: [],
      };

      await service.storeOAuthConfig('google', config);

      expect(keychain.setPassword).toHaveBeenCalledWith(
        'PersonalFlow-CRM',
        expect.any(String),
        expect.any(String)
      );
    });

    it('should use distinct accounts for different providers', async () => {
      const googleConfig: OAuthConfig = {
        provider: 'google',
        client_id: 'google-id',
        client_secret: 'google-secret',
        redirect_uri: 'http://localhost',
        scopes: [],
      };

      const linkedinConfig: OAuthConfig = {
        provider: 'linkedin',
        client_id: 'linkedin-id',
        client_secret: 'linkedin-secret',
        redirect_uri: 'http://localhost',
        scopes: [],
      };

      await service.storeOAuthConfig('google', googleConfig);
      await service.storeOAuthConfig('linkedin', linkedinConfig);

      const calls = vi.mocked(keychain.setPassword).mock.calls;
      const accounts = calls.map((c) => c[1]);
      expect(accounts).toContain('oauth_google');
      expect(accounts).toContain('oauth_linkedin');
    });
  });
});
