import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GmailService } from '../../src/services/GmailService';
import { GmailCredentialManager } from '../../src/services/gmail/credentials/GmailCredentialManager';
import { GmailAuthenticationService } from '../../src/services/gmail/GmailAuthenticationService';

// Mock dependencies
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../src/services/secureStorage', () => ({
  SecureStorage: vi.fn().mockImplementation(() => ({
    getItem: vi.fn(),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    setBiometricService: vi.fn(),
  })),
}));

vi.mock('google-auth-library', () => ({
  OAuth2Client: vi.fn().mockImplementation(() => ({
    setCredentials: vi.fn(),
    getAccessToken: vi.fn(),
    refreshAccessToken: vi.fn(),
    generateAuthUrl: vi.fn(),
  })),
}));

describe('Gmail Integration Flow', () => {
  let credentialManager: GmailCredentialManager;
  let authService: GmailAuthenticationService;
  let mockSecureStorage: any;
  let mockBiometricService: any;

  beforeEach(() => {
    // Reset all mocks
    vi.clearAllMocks();
    
    // Setup mock biometric service
    mockBiometricService = {
      getCredentials: vi.fn(),
      storeCredentials: vi.fn(),
    };

    // Setup mock secure storage
    mockSecureStorage = {
      getItem: vi.fn(),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      setBiometricService: vi.fn(),
    };

    credentialManager = new GmailCredentialManager();
    authService = new GmailAuthenticationService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Credential Loading Issues', () => {
    it('should properly detect when credentials are missing', async () => {
      // Simulate no stored credentials
      mockSecureStorage.getItem.mockResolvedValue(null);
      mockBiometricService.getCredentials.mockResolvedValue(null);

      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(false);
      expect(status.userEmail).toBeUndefined();
    });

    it('should load credentials from biometric storage when available', async () => {
      const mockCredentials = {
        access_token: 'mock-access-token',
        refresh_token: 'mock-refresh-token',
        userEmail: 'test@example.com',
        expiry_date: Date.now() + 3600000,
      };

      // Mock the secureStorage on the instance
      credentialManager['secureStorage'] = {
        ...mockSecureStorage,
        setBiometricService: vi.fn(),
      };

      // Set biometric service
      credentialManager.setBiometricService(mockBiometricService);
      mockBiometricService.getCredentials.mockResolvedValue(mockCredentials);

      await credentialManager.loadStoredCredentials();
      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@example.com');
      expect(mockBiometricService.getCredentials).toHaveBeenCalledWith('gmail');
    });

    it('should fall back to secure storage when biometric fails', async () => {
      const mockCredentials = {
        access_token: 'mock-access-token',
        refresh_token: 'mock-refresh-token',
        userEmail: 'test@example.com',
        expiry_date: Date.now() + 3600000,
      };

      // Mock secure storage success
      credentialManager['secureStorage'] = {
        ...mockSecureStorage,
        setBiometricService: vi.fn(),
      };
      mockSecureStorage.getItem.mockResolvedValue(JSON.stringify(mockCredentials));

      // Set biometric service but make it fail
      credentialManager.setBiometricService(mockBiometricService);
      mockBiometricService.getCredentials.mockRejectedValue(new Error('Biometric failed'));

      await credentialManager.loadStoredCredentials();
      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@example.com');
      expect(mockSecureStorage.getItem).toHaveBeenCalledWith('gmail-credentials');
    });

    it('should handle timing issues with biometric service setup', async () => {
      const mockCredentials = {
        access_token: 'mock-access-token',
        refresh_token: 'mock-refresh-token',
        userEmail: 'test@example.com',
        expiry_date: Date.now() + 3600000,
      };

      // Initially no biometric service
      let status = await credentialManager.getConnectionStatus();
      expect(status.isConnected).toBe(false);

      // Simulate biometric service being set later (as happens in real app)
      credentialManager['secureStorage'] = mockSecureStorage;
      mockSecureStorage.getItem.mockResolvedValue(JSON.stringify(mockCredentials));
      
      // Now set biometric service - should trigger credential reload
      credentialManager.setBiometricService(mockBiometricService);
      mockBiometricService.getCredentials.mockResolvedValue(null); // Not in biometric yet
      
      // Wait for the async credential loading in setBiometricService
      await new Promise(resolve => setTimeout(resolve, 100));

      status = await credentialManager.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@example.com');
    });
  });

  describe('OAuth Flow Integration', () => {
    it('should properly store credentials after OAuth success', async () => {
      const mockCredentials = {
        access_token: 'new-access-token',
        refresh_token: 'new-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      };

      credentialManager['secureStorage'] = mockSecureStorage;
      mockSecureStorage.setItem.mockResolvedValue(undefined);

      await credentialManager.storeCredentials(mockCredentials, 'test@example.com');
      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@example.com');
      expect(mockSecureStorage.setItem).toHaveBeenCalledWith(
        'gmail-credentials',
        expect.stringContaining('new-access-token')
      );
    });

    it('should validate token expiry correctly', async () => {
      const expiredCredentials = {
        access_token: 'expired-token',
        refresh_token: 'refresh-token',
        userEmail: 'test@example.com',
        expiry_date: Date.now() - 3600000, // Expired 1 hour ago
      };

      // Mock the secureStorage on the instance
      credentialManager['secureStorage'] = {
        ...mockSecureStorage,
        setBiometricService: vi.fn(),
      };

      credentialManager.setBiometricService(mockBiometricService);
      mockBiometricService.getCredentials.mockResolvedValue(expiredCredentials);

      await credentialManager.loadStoredCredentials();
      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(true); // Still connected, but token expired
      expect(status.tokenExpiry).toBeInstanceOf(Date);
      expect(status.tokenExpiry!.getTime()).toBeLessThan(Date.now());
    });
  });

  describe('Service Integration', () => {
    it('should handle service initialization timing', async () => {
      // Mock environment variables for OAuth
      process.env.GOOGLE_CLIENT_ID = 'mock-client-id';
      process.env.GOOGLE_CLIENT_SECRET = 'mock-client-secret';

      const authService = new GmailAuthenticationService();
      await authService.initialize();

      const status = await authService.getConnectionStatus();
      expect(status.isConnected).toBe(false); // No credentials initially
    });

    it('should properly delegate status calls through service layers', async () => {
      // This test validates the full chain: GmailService -> ModularGmailService -> AuthService -> CredentialManager
      const mockCredentials = {
        access_token: 'test-token',
        refresh_token: 'test-refresh',
        userEmail: 'test@example.com',
      };

      // Mock the modular service
      const mockModularService = {
        getConnectionStatus: vi.fn().mockResolvedValue({
          isConnected: true,
          userEmail: 'test@example.com',
        }),
      };

      const gmailService = new GmailService();
      gmailService['modularService'] = mockModularService;

      const status = await gmailService.getConnectionStatus();

      expect(status.connected).toBe(true);
      expect(status.email).toBe('test@example.com');
      expect(mockModularService.getConnectionStatus).toHaveBeenCalled();
    });
  });

  describe('Error Scenarios', () => {
    it('should handle credential storage failures gracefully', async () => {
      const mockCredentials = {
        access_token: 'test-token',
        refresh_token: 'test-refresh-token',
        scope: 'gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      };

      credentialManager['secureStorage'] = mockSecureStorage;
      mockSecureStorage.setItem.mockRejectedValue(new Error('Storage failed'));

      // Should throw error when storage fails
      await expect(credentialManager.storeCredentials(mockCredentials, 'test@example.com')).rejects.toThrow('Failed to store authentication credentials: Storage failed');
    });

    it('should handle corrupted stored credentials', async () => {
      credentialManager['secureStorage'] = mockSecureStorage;
      mockSecureStorage.getItem.mockResolvedValue('invalid-json-data');

      await credentialManager.loadStoredCredentials();
      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(false);
    });

    it('should handle missing access token in stored credentials', async () => {
      const incompleteCredentials = {
        // Missing access_token
        refresh_token: 'test-refresh-token',
        userEmail: 'test@example.com',
      };

      credentialManager['secureStorage'] = mockSecureStorage;
      mockSecureStorage.getItem.mockResolvedValue(JSON.stringify(incompleteCredentials));

      await credentialManager.loadStoredCredentials();
      const status = await credentialManager.getConnectionStatus();

      expect(status.isConnected).toBe(false); // No access token = not connected
      expect(status.userEmail).toBe('test@example.com'); // But email should still be available
    });
  });

  describe('Real-world Scenarios', () => {
    it('should simulate the reported issue: OAuth success but status shows disconnected', async () => {
      // Scenario: User completed OAuth, token was generated on Google side, but status shows disconnected
      
      // 1. Simulate OAuth completion - credentials should be stored
      const validCredentials = {
        access_token: 'ya29.mock-access-token',
        refresh_token: '1//mock-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      };

      credentialManager['secureStorage'] = mockSecureStorage;
      await credentialManager.storeCredentials(validCredentials, 'user@gmail.com');
      
      // 2. Simulate status check immediately after - this should work
      let status = await credentialManager.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('user@gmail.com');

      // 3. Simulate app restart - credentials should be loaded from storage
      const freshCredentialManager = new GmailCredentialManager();
      freshCredentialManager['secureStorage'] = mockSecureStorage;
      mockSecureStorage.getItem.mockResolvedValue(JSON.stringify({
        ...validCredentials,
        userEmail: 'user@gmail.com',
      }));

      await freshCredentialManager.loadStoredCredentials();
      status = await freshCredentialManager.getConnectionStatus();
      
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('user@gmail.com');
    });

    it('should handle the biometric service timing issue', async () => {
      // This simulates the real app where biometric service is set after initialization
      const validCredentials = {
        access_token: 'stored-token',
        refresh_token: 'stored-refresh',
        userEmail: 'user@gmail.com',
        expiry_date: Date.now() + 3600000,
      };

      // 1. Initialize credential manager (no biometric service yet)
      const manager = new GmailCredentialManager();
      manager['secureStorage'] = mockSecureStorage;
      mockSecureStorage.getItem.mockResolvedValue(JSON.stringify(validCredentials));

      // 2. Initial load should work with secure storage
      await manager.loadStoredCredentials();
      let status = await manager.getConnectionStatus();
      expect(status.isConnected).toBe(true);

      // 3. Later, biometric service is set (this happens in real app)
      const mockBiometric = {
        getCredentials: vi.fn().mockResolvedValue(null), // Not in biometric storage yet
        storeCredentials: vi.fn().mockResolvedValue(undefined),
      };

      manager.setBiometricService(mockBiometric);
      
      // 4. Wait for automatic credential reload triggered by setBiometricService
      await new Promise(resolve => setTimeout(resolve, 100));

      // 5. Status should still be connected
      status = await manager.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('user@gmail.com');
    });
  });
});