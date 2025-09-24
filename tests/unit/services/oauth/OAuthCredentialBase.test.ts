import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { OAuthCredentialBase } from '../../../../src/services/oauth/shared/OAuthCredentialBase';
import { SecureStorage } from '../../../../src/services/security/secureStorage';
import { logger } from '../../../../src/utils/logger';
import type BiometricAuthenticationService from '../../../../src/services/security/BiometricAuthenticationService';
import { OAuthTokens } from '../../../../src/services/oauth/interfaces/IOAuthProvider';

// Mock dependencies
vi.mock('../../../../src/utils/logger');
vi.mock('../../../../src/services/security/secureStorage');
vi.mock('electron', async (importOriginal) => {
  const actual = await importOriginal() as any;
  return {
    ...actual,
    safeStorage: {
      isEncryptionAvailable: vi.fn().mockReturnValue(true),
      encryptString: vi.fn().mockImplementation((data) => Buffer.from(`encrypted:${data}`)),
      decryptString: vi.fn().mockImplementation((encrypted) => {
        const buffer = Buffer.isBuffer(encrypted) ? encrypted : Buffer.from(encrypted);
        return buffer.toString().replace('encrypted:', '');
      })
    },
    app: {
      getPath: vi.fn().mockReturnValue('/tmp/test-path')
    }
  };
});

// Create concrete test class since OAuthCredentialBase is abstract
class TestOAuthCredentialManager extends OAuthCredentialBase {
  constructor(provider: string = 'test-provider') {
    super(provider, `PersonalFlow-${provider}`);
  }
}

describe('OAuthCredentialBase', () => {
  let credentialManager: TestOAuthCredentialManager;
  let mockSecureStorage: ReturnType<typeof vi.mocked<SecureStorage>>;
  let mockBiometricService: BiometricAuthenticationService;
  const mockLogger = vi.mocked(logger);

  const mockTokens: OAuthTokens = {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    expires_in: 3600,
    scope: 'email profile',
    token_type: 'Bearer',
    expiry_date: Date.now() + 3600000
  };

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock SecureStorage
    mockSecureStorage = {
      setItem: vi.fn().mockResolvedValue(undefined),
      getItem: vi.fn().mockResolvedValue(null),
      removeItem: vi.fn().mockResolvedValue(undefined),
      setBiometricService: vi.fn(),
      clearAll: vi.fn().mockResolvedValue(undefined)
    } as any;

    vi.mocked(SecureStorage).mockImplementation(() => mockSecureStorage);

    // Mock BiometricAuthenticationService
    mockBiometricService = {
      authenticate: vi.fn().mockResolvedValue(true),
      isAvailable: vi.fn().mockReturnValue(true)
    } as any;

    credentialManager = new TestOAuthCredentialManager('test-provider');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Constructor', () => {
    it('should initialize with provider name and default service name', () => {
      const provider = 'test-provider';
      const manager = new TestOAuthCredentialManager(provider);

      expect(manager['provider']).toBe(provider);
      expect(manager['serviceName']).toBe('PersonalFlow-test-provider');
      expect(manager['storageKey']).toBe('test-provider-credentials');
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Initialized OAuth credential manager for test-provider',
        expect.objectContaining({
          serviceName: 'PersonalFlow-test-provider',
          storageKey: 'test-provider-credentials'
        })
      );
    });

    it('should initialize with custom service name', () => {
      const manager = new TestOAuthCredentialManager('custom-provider');
      expect(manager['serviceName']).toBe('PersonalFlow-custom-provider');
    });

    it('should create SecureStorage instance', () => {
      expect(SecureStorage).toHaveBeenCalledWith({
        service: 'PersonalFlow-test-provider',
        biometricService: undefined
      });
    });
  });

  describe('setBiometricService', () => {
    it('should set biometric service and configure secure storage', async () => {
      const loadStoredCredentialsSpy = vi.spyOn(credentialManager, 'loadStoredCredentials')
        .mockResolvedValue();

      credentialManager.setBiometricService(mockBiometricService);

      expect(mockSecureStorage.setBiometricService).toHaveBeenCalledWith(mockBiometricService);
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Biometric service configured for test-provider credential manager'
      );

      // Wait for async operations
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(loadStoredCredentialsSpy).toHaveBeenCalled();
    });

    it('should handle errors during credential loading after biometric setup', async () => {
      const error = new Error('Load failed');
      vi.spyOn(credentialManager, 'loadStoredCredentials').mockRejectedValue(error);

      credentialManager.setBiometricService(mockBiometricService);

      // Wait for async operations
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Failed to load credentials after setting biometric service for test-provider',
        { error: 'Load failed' }
      );
    });
  });

  describe('storeCredentials', () => {
    it('should store credentials successfully', async () => {
      await credentialManager.storeCredentials(mockTokens, 'test@example.com', 'Test User');

      expect(mockSecureStorage.setItem).toHaveBeenCalledWith(
        'test-provider-credentials',
        expect.stringMatching(/test-access-token.*test@example\.com.*Test User.*test-provider/)
      );

      expect(mockLogger.info).toHaveBeenCalledWith(
        '✅ test-provider credentials stored successfully',
        expect.objectContaining({
          userEmail: 'test@example.com',
          userName: 'Test User',
          hasAccessToken: true,
          hasRefreshToken: true
        })
      );
    });

    it('should store credentials without optional user info', async () => {
      await credentialManager.storeCredentials(mockTokens);

      expect(mockSecureStorage.setItem).toHaveBeenCalledWith(
        'test-provider-credentials',
        expect.stringMatching(/test-access-token.*test-provider/)
      );
    });

    it('should handle storage errors gracefully', async () => {
      const error = new Error('Storage failed');
      mockSecureStorage.setItem.mockRejectedValue(error);

      await expect(credentialManager.storeCredentials(mockTokens)).rejects.toThrow('Storage failed');

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to store test-provider credentials',
        { error: 'Storage failed' }
      );
    });

    it('should update in-memory credentials after successful storage', async () => {
      await credentialManager.storeCredentials(mockTokens, 'test@example.com', 'Test User');

      expect(credentialManager.getAccessToken()).toBe(mockTokens.access_token);
      expect(credentialManager.getRefreshToken()).toBe(mockTokens.refresh_token);
      expect(credentialManager['userEmail']).toBe('test@example.com');
      expect(credentialManager['userName']).toBe('Test User');
    });
  });

  describe('loadStoredCredentials', () => {
    it('should load stored credentials successfully', async () => {
      const storedCredentials = {
        ...mockTokens,
        userEmail: 'stored@example.com',
        userName: 'Stored User',
        lastUpdated: Date.now(),
        provider: 'test-provider'
      };

      mockSecureStorage.getItem.mockResolvedValue(JSON.stringify(storedCredentials));

      await credentialManager.loadStoredCredentials();

      expect(mockSecureStorage.getItem).toHaveBeenCalledWith('test-provider-credentials');
      expect(credentialManager.getAccessToken()).toBe(mockTokens.access_token);
      expect(credentialManager['userEmail']).toBe('stored@example.com');

      expect(mockLogger.info).toHaveBeenCalledWith(
        '✅ Successfully loaded test-provider credentials from secure storage',
        expect.objectContaining({
          userEmail: 'stored@example.com',
          userName: 'Stored User',
          hasAccessToken: true,
          hasRefreshToken: true
        })
      );
    });

    it('should handle missing stored credentials', async () => {
      mockSecureStorage.getItem.mockResolvedValue(null);

      await credentialManager.loadStoredCredentials();

      expect(credentialManager.getCredentials()).toBeNull();
      expect(mockLogger.info).toHaveBeenCalledWith('ℹ️ No stored test-provider credentials found');
    });

    it('should handle load errors gracefully', async () => {
      const error = new Error('Load failed');
      mockSecureStorage.getItem.mockRejectedValue(error);

      await expect(credentialManager.loadStoredCredentials()).rejects.toThrow('Load failed');

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to load test-provider credentials',
        { error: 'Load failed' }
      );
    });

    it('should handle corrupted stored data', async () => {
      mockSecureStorage.getItem.mockResolvedValue('invalid-json');

      await expect(credentialManager.loadStoredCredentials()).rejects.toThrow();

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to load test-provider credentials',
        expect.objectContaining({ error: expect.any(String) })
      );
    });
  });

  describe('clearCredentials', () => {
    it('should clear stored credentials successfully', async () => {
      // First store some credentials
      await credentialManager.storeCredentials(mockTokens, 'test@example.com');

      // Then clear them
      await credentialManager.clearCredentials();

      expect(mockSecureStorage.removeItem).toHaveBeenCalledWith('test-provider-credentials');
      expect(credentialManager.getCredentials()).toBeNull();
      expect(credentialManager['userEmail']).toBeNull();

      expect(mockLogger.info).toHaveBeenCalledWith('✅ test-provider credentials cleared successfully');
    });

    it('should handle clear errors gracefully', async () => {
      const error = new Error('Clear failed');
      mockSecureStorage.removeItem.mockRejectedValue(error);

      await expect(credentialManager.clearCredentials()).rejects.toThrow('Clear failed');

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to clear test-provider credentials',
        { error: 'Clear failed' }
      );
    });
  });

  describe('getAccessToken', () => {
    it('should return access token when credentials exist', async () => {
      await credentialManager.storeCredentials(mockTokens);

      expect(credentialManager.getAccessToken()).toBe(mockTokens.access_token);
    });

    it('should return null when no credentials exist', () => {
      expect(credentialManager.getAccessToken()).toBeNull();
    });
  });

  describe('getRefreshToken', () => {
    it('should return refresh token when credentials exist', async () => {
      await credentialManager.storeCredentials(mockTokens);

      expect(credentialManager.getRefreshToken()).toBe(mockTokens.refresh_token);
    });

    it('should return null when no credentials exist', () => {
      expect(credentialManager.getRefreshToken()).toBeNull();
    });
  });

  describe('getCredentials', () => {
    it('should return copy of credentials when they exist', async () => {
      await credentialManager.storeCredentials(mockTokens, 'test@example.com');

      const credentials = credentialManager.getCredentials();

      expect(credentials).toBeTruthy();
      expect(credentials?.access_token).toBe(mockTokens.access_token);
      expect(credentials?.userEmail).toBe('test@example.com');

      // Should be a copy, not the original object
      expect(credentials).not.toBe(credentialManager['credentials']);
    });

    it('should return null when no credentials exist', () => {
      expect(credentialManager.getCredentials()).toBeNull();
    });
  });

  describe('isTokenExpired', () => {
    it('should return false for valid tokens', async () => {
      const validTokens = {
        ...mockTokens,
        expiry_date: Date.now() + 3600000 // 1 hour from now
      };

      await credentialManager.storeCredentials(validTokens);

      expect(credentialManager.isTokenExpired()).toBe(false);
    });

    it('should return true for expired tokens', async () => {
      const expiredTokens = {
        ...mockTokens,
        expiry_date: Date.now() - 3600000 // 1 hour ago
      };

      await credentialManager.storeCredentials(expiredTokens);

      expect(credentialManager.isTokenExpired()).toBe(true);
    });

    it('should return true when no credentials exist', () => {
      expect(credentialManager.isTokenExpired()).toBe(true);
    });

    it('should return true when no expiry date exists', async () => {
      const tokensWithoutExpiry = { ...mockTokens };
      delete tokensWithoutExpiry.expiry_date;

      await credentialManager.storeCredentials(tokensWithoutExpiry);

      expect(credentialManager.isTokenExpired()).toBe(true);
    });
  });

  describe('updateTokenExpiry', () => {
    it('should update token expiry and store credentials', async () => {
      await credentialManager.storeCredentials(mockTokens);

      vi.spyOn(credentialManager, 'storeCredentials').mockResolvedValue();

      const expiresIn = 7200; // 2 hours
      credentialManager.updateTokenExpiry(expiresIn);

      const credentials = credentialManager.getCredentials();
      expect(credentials?.expires_in).toBe(expiresIn);
      expect(credentials?.expiry_date).toBeCloseTo(Date.now() + (expiresIn * 1000), -3);
      expect(credentials?.lastUpdated).toBeCloseTo(Date.now(), -3);
    });

    it('should handle update errors gracefully', async () => {
      await credentialManager.storeCredentials(mockTokens);

      const storeCredentialsSpy = vi.spyOn(credentialManager, 'storeCredentials')
        .mockRejectedValue(new Error('Store failed'));

      credentialManager.updateTokenExpiry(3600);

      // Wait for async error handling
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(storeCredentialsSpy).toHaveBeenCalled();
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to update token expiry for test-provider',
        { error: 'Store failed' }
      );
    });

    it('should do nothing when no credentials exist', () => {
      expect(() => credentialManager.updateTokenExpiry(3600)).not.toThrow();
    });
  });

  describe('getConnectionStatus', () => {
    it('should return connected status with valid credentials', async () => {
      await credentialManager.storeCredentials(mockTokens, 'test@example.com', 'Test User');

      const status = credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@example.com');
      expect(status.userName).toBe('Test User');
      expect(status.tokenExpiry).toBeInstanceOf(Date);
      expect(status.lastUpdated).toBeInstanceOf(Date);
    });

    it('should return disconnected status without credentials', () => {
      const status = credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(false);
      expect(status.userEmail).toBeUndefined();
      expect(status.userName).toBeUndefined();
      expect(status.tokenExpiry).toBeUndefined();
      expect(status.lastUpdated).toBeUndefined();
    });

    it('should return disconnected status with credentials without access token', async () => {
      const credentialsWithoutAccessToken = { ...mockTokens };
      delete credentialsWithoutAccessToken.access_token;

      await credentialManager.storeCredentials(credentialsWithoutAccessToken);

      const status = credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(false);
    });
  });

  describe('Security', () => {
    it('should use SecureStorage for credential management', async () => {
      await credentialManager.storeCredentials(mockTokens);

      expect(mockSecureStorage.setItem).toHaveBeenCalledWith(
        'test-provider-credentials',
        expect.any(String)
      );
    });

    it('should not log sensitive credential data', async () => {
      await credentialManager.storeCredentials(mockTokens, 'test@example.com');

      // Check that logged data doesn't contain sensitive information
      const logCalls = mockLogger.info.mock.calls.flat();
      const logContent = JSON.stringify(logCalls);

      expect(logContent).not.toContain(mockTokens.access_token);
      expect(logContent).not.toContain(mockTokens.refresh_token);
    });

    it('should handle biometric service integration', () => {
      credentialManager.setBiometricService(mockBiometricService);

      expect(mockSecureStorage.setBiometricService).toHaveBeenCalledWith(mockBiometricService);
      expect(credentialManager['biometricService']).toBe(mockBiometricService);
    });
  });

  describe('Edge Cases', () => {
    it('should handle concurrent storage operations', async () => {
      const operations = Array.from({ length: 5 }, () =>
        credentialManager.storeCredentials(mockTokens)
      );

      await Promise.all(operations);

      expect(mockSecureStorage.setItem).toHaveBeenCalledTimes(5);
    });

    it('should handle very large credential payloads', async () => {
      const largeTokens = {
        ...mockTokens,
        access_token: 'x'.repeat(100000),
        refresh_token: 'y'.repeat(100000)
      };

      await credentialManager.storeCredentials(largeTokens);

      expect(mockSecureStorage.setItem).toHaveBeenCalledWith(
        'test-provider-credentials',
        expect.stringContaining('x'.repeat(100000))
      );
    });

    it('should handle special characters in tokens', async () => {
      const specialTokens = {
        ...mockTokens,
        access_token: 'token-with-special-chars!@#$%^&*()[]{}|;:,.<>?',
        refresh_token: 'refresh-token-with-unicode-中文-🚀'
      };

      await credentialManager.storeCredentials(specialTokens);

      expect(mockSecureStorage.setItem).toHaveBeenCalledWith(
        'test-provider-credentials',
        expect.stringContaining(specialTokens.access_token)
      );
    });

    it('should handle missing optional fields gracefully', async () => {
      const minimalTokens = {
        access_token: 'minimal-token',
        token_type: 'Bearer'
      } as OAuthTokens;

      await credentialManager.storeCredentials(minimalTokens);

      const credentials = credentialManager.getCredentials();
      expect(credentials?.access_token).toBe('minimal-token');
      expect(credentials?.refresh_token).toBeUndefined();
    });
  });
});