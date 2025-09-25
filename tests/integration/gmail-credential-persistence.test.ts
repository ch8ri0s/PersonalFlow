import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GmailCredentialManager } from '../../src/services/gmail/credentials/GmailCredentialManager';
import { SecureStorage } from '../../src/services/security/secureStorage';

/**
 * Gmail Credential Persistence Test Suite
 *
 * This test suite specifically focuses on credential storage and retrieval
 * to identify why stored credentials are not being loaded correctly.
 */

// Mock keytar
const mockKeytar = {
  setPassword: vi.fn().mockResolvedValue(undefined),
  getPassword: vi.fn().mockResolvedValue(null),
  deletePassword: vi.fn().mockResolvedValue(undefined),
};

vi.mock('keytar', () => mockKeytar);

// Mock electron-store
const mockElectronStore = {
  get: vi.fn().mockReturnValue(null),
  set: vi.fn(),
  delete: vi.fn(),
  has: vi.fn().mockReturnValue(false),
};

vi.mock('electron-store', () => ({
  default: vi.fn().mockImplementation(() => mockElectronStore),
}));

vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('Gmail Credential Persistence Deep Dive', () => {
  let credentialManager: GmailCredentialManager;
  let secureStorage: SecureStorage;

  const mockCredentials = {
    access_token: 'ya29.mock_access_token_abcdef123456',
    refresh_token: 'mock_refresh_token_xyz789',
    scope:
      'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly',
    token_type: 'Bearer',
    expiry_date: Date.now() + 3600000,
  };

  const mockUserEmail = 'testuser@gmail.com';

  beforeEach(() => {
    vi.clearAllMocks();

    // Set test environment
    process.env.NODE_ENV = 'test';
    process.env.DISABLE_BIOMETRIC_AUTH = 'true';

    credentialManager = new GmailCredentialManager();
    secureStorage = new SecureStorage({
      service: 'PersonalFlow-Gmail-Test',
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Credential Storage Mechanisms', () => {
    it('should store credentials using keytar (primary method)', async () => {
      // Mock successful keytar storage
      mockKeytar.setPassword.mockResolvedValue(undefined);
      mockKeytar.getPassword.mockResolvedValue(
        JSON.stringify({
          ...mockCredentials,
          userEmail: mockUserEmail,
        })
      );

      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      expect(mockKeytar.setPassword).toHaveBeenCalledWith(
        'PersonalFlow-Gmail',
        'gmail-credentials',
        expect.stringContaining(mockCredentials.access_token)
      );

      // Verify in-memory state
      expect(credentialManager.getCredentials()).toEqual(mockCredentials);
      expect(credentialManager.getUserEmail()).toBe(mockUserEmail);
    });

    it('should fallback to electron-store when keytar fails', async () => {
      // Mock keytar failure
      mockKeytar.setPassword.mockRejectedValue(
        new Error('Keytar not available')
      );
      mockKeytar.getPassword.mockRejectedValue(
        new Error('Keytar not available')
      );

      // Mock electron-store success
      mockElectronStore.set.mockImplementation(() => {});
      mockElectronStore.get.mockReturnValue({
        data: JSON.stringify({
          ...mockCredentials,
          userEmail: mockUserEmail,
        }),
        encrypted: true,
        method: 'electron-store',
        timestamp: Date.now(),
        version: '1.0',
      });

      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      expect(mockElectronStore.set).toHaveBeenCalled();
      expect(credentialManager.getCredentials()).toEqual(mockCredentials);
      expect(credentialManager.getUserEmail()).toBe(mockUserEmail);
    });

    it('should store connection metadata separately', async () => {
      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      // Verify connection info is stored
      expect(mockElectronStore.set).toHaveBeenCalledWith(
        'gmail-connection-info',
        expect.stringContaining('lastConnected')
      );
    });
  });

  describe('Credential Loading Mechanisms', () => {
    it('should load credentials from keytar when available', async () => {
      const storedData = JSON.stringify({
        ...mockCredentials,
        userEmail: mockUserEmail,
      });

      mockKeytar.getPassword.mockResolvedValue(storedData);

      await credentialManager.loadStoredCredentials();

      expect(mockKeytar.getPassword).toHaveBeenCalledWith(
        'PersonalFlow-Gmail',
        'gmail-credentials'
      );

      expect(credentialManager.getCredentials()).toEqual(
        expect.objectContaining({
          access_token: mockCredentials.access_token,
          refresh_token: mockCredentials.refresh_token,
        })
      );
      expect(credentialManager.getUserEmail()).toBe(mockUserEmail);
    });

    it('should fallback to electron-store when keytar fails', async () => {
      // Mock keytar failure
      mockKeytar.getPassword.mockRejectedValue(
        new Error('Keytar not available')
      );

      // Mock electron-store with stored credentials
      mockElectronStore.get.mockReturnValue(
        JSON.stringify({
          ...mockCredentials,
          userEmail: mockUserEmail,
        })
      );

      await credentialManager.loadStoredCredentials();

      expect(mockElectronStore.get).toHaveBeenCalledWith('gmail-credentials');
      expect(credentialManager.getCredentials()).toEqual(
        expect.objectContaining({
          access_token: mockCredentials.access_token,
          refresh_token: mockCredentials.refresh_token,
        })
      );
      expect(credentialManager.getUserEmail()).toBe(mockUserEmail);
    });

    it('should handle corrupt stored credentials gracefully', async () => {
      // Mock corrupted data
      mockKeytar.getPassword.mockResolvedValue('invalid-json-data');
      mockElectronStore.get.mockReturnValue('also-invalid-json');

      await credentialManager.loadStoredCredentials();

      // Should not throw and should have null credentials
      expect(credentialManager.getCredentials()).toBeNull();
      expect(credentialManager.getUserEmail()).toBeNull();
    });
  });

  describe('Connection Status Flow', () => {
    it('should return correct status when credentials are loaded', async () => {
      // Store credentials first
      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe(mockUserEmail);
      expect(status.tokenExpiry).toBeInstanceOf(Date);
    });

    it('should reload credentials if not in memory', async () => {
      // Mock stored credentials in keytar
      mockKeytar.getPassword.mockResolvedValue(
        JSON.stringify({
          ...mockCredentials,
          userEmail: mockUserEmail,
        })
      );

      // Ensure credentials are not in memory initially
      expect(credentialManager.getCredentials()).toBeNull();

      const status = await credentialManager.getConnectionStatus();

      // Should have loaded credentials automatically
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe(mockUserEmail);
      expect(credentialManager.getCredentials()).toEqual(
        expect.objectContaining({
          access_token: mockCredentials.access_token,
        })
      );
    });

    it('should handle missing userEmail gracefully', async () => {
      // Store credentials without userEmail
      const credentialsWithoutEmail = { ...mockCredentials };
      await credentialManager.storeCredentials(credentialsWithoutEmail);

      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBeUndefined();
    });
  });

  describe('Force Reload Functionality', () => {
    it('should clear memory and reload from storage', async () => {
      // Store credentials
      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      // Verify credentials are in memory
      expect(credentialManager.getCredentials()).toEqual(mockCredentials);

      // Mock updated credentials in storage
      const updatedCredentials = {
        ...mockCredentials,
        access_token: 'new_access_token_updated',
      };

      mockKeytar.getPassword.mockResolvedValue(
        JSON.stringify({
          ...updatedCredentials,
          userEmail: mockUserEmail,
        })
      );

      // Force reload
      await credentialManager.forceReloadCredentials();

      // Should have updated credentials from storage
      expect(credentialManager.getCredentials()).toEqual(
        expect.objectContaining({
          access_token: 'new_access_token_updated',
        })
      );
    });

    it('should handle storage errors during force reload', async () => {
      // Mock storage error
      mockKeytar.getPassword.mockRejectedValue(
        new Error('Storage unavailable')
      );
      mockElectronStore.get.mockImplementation(() => {
        throw new Error('Electron store error');
      });

      await credentialManager.forceReloadCredentials();

      // Should not throw and should have null credentials
      expect(credentialManager.getCredentials()).toBeNull();
      expect(credentialManager.getUserEmail()).toBeNull();
    });
  });

  describe('Biometric Integration', () => {
    it('should work with biometric authentication disabled', async () => {
      process.env.DISABLE_BIOMETRIC_AUTH = 'true';

      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe(mockUserEmail);
    });

    it('should handle biometric service availability', async () => {
      const mockBiometricService = {
        storeCredentials: vi.fn().mockResolvedValue(undefined),
        getCredentials: vi.fn().mockResolvedValue({
          ...mockCredentials,
          userEmail: mockUserEmail,
        }),
        removeCredentials: vi.fn().mockResolvedValue(undefined),
      };

      credentialManager.setBiometricService(mockBiometricService);

      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      expect(mockBiometricService.storeCredentials).toHaveBeenCalledWith(
        'gmail',
        expect.objectContaining({
          access_token: mockCredentials.access_token,
          userEmail: mockUserEmail,
        })
      );
    });
  });

  describe('Real-world Scenarios', () => {
    it('should simulate the exact production flow', async () => {
      console.log('🧪 Simulating production OAuth flow...');

      // Step 1: User completes OAuth, credentials are stored
      console.log('📝 Step 1: Storing credentials after OAuth...');
      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      const initialCredentials = credentialManager.getCredentials();
      const initialEmail = credentialManager.getUserEmail();

      console.log('Initial state:', {
        hasCredentials: !!initialCredentials,
        email: initialEmail,
        accessToken: initialCredentials?.access_token?.substring(0, 20) + '...',
      });

      expect(initialCredentials).toEqual(mockCredentials);
      expect(initialEmail).toBe(mockUserEmail);

      // Step 2: Simulate app restart - clear memory
      console.log('🔄 Step 2: Simulating app restart...');
      const newCredentialManager = new GmailCredentialManager();

      // Initially no credentials in memory
      expect(newCredentialManager.getCredentials()).toBeNull();
      expect(newCredentialManager.getUserEmail()).toBeNull();

      // Step 3: Mock storage returning the stored credentials
      console.log('💾 Step 3: Loading credentials from storage...');
      mockKeytar.getPassword.mockResolvedValue(
        JSON.stringify({
          ...mockCredentials,
          userEmail: mockUserEmail,
        })
      );

      await newCredentialManager.loadStoredCredentials();

      const loadedCredentials = newCredentialManager.getCredentials();
      const loadedEmail = newCredentialManager.getUserEmail();

      console.log('Loaded state:', {
        hasCredentials: !!loadedCredentials,
        email: loadedEmail,
        accessToken: loadedCredentials?.access_token?.substring(0, 20) + '...',
      });

      expect(loadedCredentials).toEqual(
        expect.objectContaining({
          access_token: mockCredentials.access_token,
          refresh_token: mockCredentials.refresh_token,
        })
      );
      expect(loadedEmail).toBe(mockUserEmail);

      // Step 4: Check connection status (this is what the frontend calls)
      console.log('📡 Step 4: Checking connection status...');
      const status = await newCredentialManager.getConnectionStatus();

      console.log('Connection status:', {
        isConnected: status.isConnected,
        userEmail: status.userEmail,
        hasTokenExpiry: !!status.tokenExpiry,
      });

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe(mockUserEmail);

      // Step 5: Simulate the IPC handler response mapping
      console.log('🔄 Step 5: IPC handler mapping...');
      const mappedResponse = {
        connected: status.isConnected,
        email: status.userEmail,
        lastSync: status.lastConnected,
      };

      console.log('Mapped response:', mappedResponse);

      expect(mappedResponse.connected).toBe(true);
      expect(mappedResponse.email).toBe(mockUserEmail);

      console.log('✅ Production flow simulation completed successfully!');
    });

    it('should identify the exact failure point', async () => {
      console.log('🔍 Identifying failure points...');

      const testSteps = [
        {
          name: 'Store credentials',
          action: async () => {
            await credentialManager.storeCredentials(
              mockCredentials,
              mockUserEmail
            );
            return {
              hasCredentials: !!credentialManager.getCredentials(),
              email: credentialManager.getUserEmail(),
            };
          },
        },
        {
          name: 'Keytar storage check',
          action: async () => {
            return {
              keytarCalled: mockKeytar.setPassword.mock.calls.length > 0,
              keytarSuccess: !mockKeytar.setPassword.mock.results.some(
                (r) => r.type === 'throw'
              ),
            };
          },
        },
        {
          name: 'Electron-store fallback check',
          action: async () => {
            return {
              electronStoreCalled: mockElectronStore.set.mock.calls.length > 0,
              electronStoreSuccess: !mockElectronStore.set.mock.results?.some(
                (r) => r?.type === 'throw'
              ),
            };
          },
        },
        {
          name: 'Load stored credentials',
          action: async () => {
            mockKeytar.getPassword.mockResolvedValue(
              JSON.stringify({
                ...mockCredentials,
                userEmail: mockUserEmail,
              })
            );

            const newManager = new GmailCredentialManager();
            await newManager.loadStoredCredentials();

            return {
              hasCredentials: !!newManager.getCredentials(),
              email: newManager.getUserEmail(),
            };
          },
        },
        {
          name: 'Connection status check',
          action: async () => {
            const newManager = new GmailCredentialManager();
            mockKeytar.getPassword.mockResolvedValue(
              JSON.stringify({
                ...mockCredentials,
                userEmail: mockUserEmail,
              })
            );

            const status = await newManager.getConnectionStatus();
            return {
              isConnected: status.isConnected,
              userEmail: status.userEmail,
              hasTokenExpiry: !!status.tokenExpiry,
            };
          },
        },
      ];

      for (const step of testSteps) {
        try {
          console.log(`🧪 Testing: ${step.name}`);
          const result = await step.action();
          console.log(`✅ ${step.name}:`, result);

          // All steps should succeed
          expect(result).toBeDefined();
        } catch (error) {
          console.error(`❌ ${step.name} failed:`, error);
          throw error;
        }
      }

      console.log('🎉 All failure point tests passed!');
    });
  });

  describe('Storage Method Validation', () => {
    it('should validate storage method availability', async () => {
      const storageStatus = await secureStorage.getStorageStatus();

      console.log('Storage status:', storageStatus);

      expect(storageStatus).toEqual({
        keytar: expect.any(Boolean),
        fallback: expect.any(Boolean),
        activeMethod: expect.stringMatching(/keytar|fallback|none/),
      });
    });

    it('should handle keytar unavailability gracefully', async () => {
      // Mock keytar as completely unavailable
      mockKeytar.setPassword.mockRejectedValue(
        new Error('Keytar module not found')
      );
      mockKeytar.getPassword.mockRejectedValue(
        new Error('Keytar module not found')
      );

      await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

      // Should fall back to electron-store
      expect(mockElectronStore.set).toHaveBeenCalled();
      expect(credentialManager.getCredentials()).toEqual(mockCredentials);
    });

    it('should handle complete storage failure', async () => {
      // Mock all storage methods failing
      mockKeytar.setPassword.mockRejectedValue(new Error('Keytar failed'));
      mockElectronStore.set.mockImplementation(() => {
        throw new Error('Electron store failed');
      });

      await expect(
        credentialManager.storeCredentials(mockCredentials, mockUserEmail)
      ).rejects.toThrow();
    });
  });
});
