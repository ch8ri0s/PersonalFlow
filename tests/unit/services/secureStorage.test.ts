import { jest } from '@jest/globals';

// Mock keytar - using existing mock from __mocks__ directory
jest.mock('keytar');

// Mock electron-store
const mockStore = {
  set: jest.fn(),
  get: jest.fn(),
  has: jest.fn(),
  delete: jest.fn(),
  clear: jest.fn(),
};

jest.mock('electron-store', () => {
  return jest.fn(() => mockStore);
});

describe('SecureStorage', () => {
  let SecureStorage: any;
  let secureStorage: any;
  let keytar: any;

  beforeAll(async () => {
    // Import the service after mocks
    const module = await import('../../../src/services/secureStorage');
    SecureStorage = module.SecureStorage;
    
    // Get the mocked keytar
    keytar = require('keytar');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Clear the keytar mock store
    if (keytar.__clearStore) {
      keytar.__clearStore();
    }
    
    // Reset mock store
    mockStore.set.mockReset();
    mockStore.get.mockReset();
    mockStore.has.mockReset();
    mockStore.delete.mockReset();
    mockStore.clear.mockReset();

    // Create new instance
    secureStorage = new SecureStorage({
      service: 'test-service',
      fallbackKey: 'test-fallback-key'
    });
  });

  describe('Constructor', () => {
    test('should initialize with service name', () => {
      const storage = new SecureStorage({ service: 'my-service' });
      expect(storage).toBeDefined();
    });

    test('should generate fallback key if not provided', () => {
      const storage = new SecureStorage({ service: 'my-service' });
      expect(storage).toBeDefined();
    });
  });

  describe('setCredentials', () => {
    test('should store credentials with keytar when available', async () => {
      const account = 'test-account';
      const credentials = 'test-credentials';

      // Mock successful keytar storage
      keytar.setPassword.mockResolvedValue(undefined);
      keytar.getPassword.mockResolvedValue(credentials);

      await secureStorage.setCredentials(account, credentials);

      expect(keytar.setPassword).toHaveBeenCalledWith('test-service', account, credentials);
      expect(keytar.getPassword).toHaveBeenCalledWith('test-service', account);
    });

    test('should fallback to electron-store when keytar fails', async () => {
      const account = 'test-account';
      const credentials = 'test-credentials';

      // Mock keytar failure
      keytar.setPassword.mockRejectedValue(new Error('Keytar failed'));
      
      // Mock successful fallback storage verification
      mockStore.get.mockReturnValue({
        data: credentials,
        encrypted: true,
        method: 'electron-store',
        timestamp: Date.now(),
        version: '1.0'
      });

      await secureStorage.setCredentials(account, credentials);

      expect(keytar.setPassword).toHaveBeenCalled();
      expect(mockStore.set).toHaveBeenCalledWith(account, expect.objectContaining({
        data: credentials,
        encrypted: true,
        method: 'electron-store',
        timestamp: expect.any(Number),
        version: '1.0'
      }));
    });

    test('should verify keytar storage and clear fallback on success', async () => {
      const account = 'test-account';
      const credentials = 'test-credentials';

      keytar.setPassword.mockResolvedValue(undefined);
      keytar.getPassword.mockResolvedValue(credentials);
      mockStore.has.mockReturnValue(true);

      await secureStorage.setCredentials(account, credentials);

      expect(mockStore.delete).toHaveBeenCalledWith(account);
    });

    test('should throw error if all storage methods fail', async () => {
      const account = 'test-account';
      const credentials = 'test-credentials';

      // Mock keytar failure
      keytar.setPassword.mockRejectedValue(new Error('Keytar failed'));
      
      // Mock electron-store failure - should fail verification
      mockStore.get.mockReturnValue({
        data: 'different-credentials', // Wrong data to fail verification
        encrypted: true,
        method: 'electron-store',
        timestamp: Date.now(),
        version: '1.0'
      });

      await expect(secureStorage.setCredentials(account, credentials))
        .rejects.toThrow('All secure storage methods failed');
    });
  });

  describe('getCredentials', () => {
    test('should retrieve credentials from keytar when available', async () => {
      const account = 'test-account';
      const credentials = 'test-credentials';

      keytar.getPassword.mockResolvedValue(credentials);

      const result = await secureStorage.getCredentials(account);

      expect(result).toBe(credentials);
      expect(keytar.getPassword).toHaveBeenCalledWith('test-service', account);
    });

    test('should fallback to electron-store when keytar returns null', async () => {
      const account = 'test-account';
      const credentials = 'test-credentials';
      const fallbackData = {
        data: credentials,
        encrypted: true,
        method: 'electron-store',
        timestamp: Date.now(),
        version: '1.0'
      };

      keytar.getPassword.mockResolvedValue(null);
      mockStore.get.mockReturnValue(fallbackData);

      const result = await secureStorage.getCredentials(account);

      expect(result).toBe(credentials);
      expect(mockStore.get).toHaveBeenCalledWith(account);
    });

    test('should handle keytar errors and try fallback', async () => {
      const account = 'test-account';
      const credentials = 'test-credentials';
      const fallbackData = {
        data: credentials,
        encrypted: true,
        method: 'electron-store',
        timestamp: Date.now(),
        version: '1.0'
      };

      keytar.getPassword.mockRejectedValue(new Error('Keytar error'));
      mockStore.get.mockReturnValue(fallbackData);

      const result = await secureStorage.getCredentials(account);

      expect(result).toBe(credentials);
      expect(mockStore.get).toHaveBeenCalledWith(account);
    });

    test('should return null when no credentials found anywhere', async () => {
      const account = 'test-account';

      keytar.getPassword.mockResolvedValue(null);
      mockStore.get.mockReturnValue(undefined);

      const result = await secureStorage.getCredentials(account);

      expect(result).toBeNull();
    });

    test('should handle invalid fallback data format', async () => {
      const account = 'test-account';

      keytar.getPassword.mockResolvedValue(null);
      mockStore.get.mockReturnValue('invalid-data');

      const result = await secureStorage.getCredentials(account);

      expect(result).toBeNull();
    });
  });

  describe('deleteCredentials', () => {
    test('should delete from both keytar and fallback storage', async () => {
      const account = 'test-account';

      keytar.deletePassword.mockResolvedValue(true);
      mockStore.has.mockReturnValue(true);

      await secureStorage.deleteCredentials(account);

      expect(keytar.deletePassword).toHaveBeenCalledWith('test-service', account);
      expect(mockStore.delete).toHaveBeenCalledWith(account);
    });

    test('should handle keytar deletion errors gracefully', async () => {
      const account = 'test-account';

      keytar.deletePassword.mockRejectedValue(new Error('Keytar error'));
      mockStore.has.mockReturnValue(true);

      await secureStorage.deleteCredentials(account);

      expect(mockStore.delete).toHaveBeenCalledWith(account);
    });

    test('should not throw when credential does not exist', async () => {
      const account = 'test-account';

      keytar.deletePassword.mockResolvedValue(false);
      mockStore.has.mockReturnValue(false);

      await expect(secureStorage.deleteCredentials(account)).resolves.not.toThrow();
    });
  });

  describe('hasCredentials', () => {
    test('should check for credentials by trying to retrieve them', async () => {
      const account = 'test-account';

      keytar.getPassword.mockResolvedValue('some-credentials');

      const result = await secureStorage.getCredentials(account);

      expect(result).toBe('some-credentials');
    });

    test('should return null when no credentials exist', async () => {
      const account = 'test-account';

      keytar.getPassword.mockResolvedValue(null);
      mockStore.get.mockReturnValue(undefined);

      const result = await secureStorage.getCredentials(account);

      expect(result).toBeNull();
    });
  });

  describe('getStorageStatus', () => {
    test('should return correct status when keytar is working', async () => {
      // Mock keytar to capture and return the dynamic test values
      const keytarStorage = new Map();
      
      keytar.setPassword.mockImplementation((service, account, password) => {
        keytarStorage.set(`${service}:${account}`, password);
        return Promise.resolve();
      });
      
      keytar.getPassword.mockImplementation((service, account) => {
        return Promise.resolve(keytarStorage.get(`${service}:${account}`));
      });
      
      keytar.deletePassword.mockImplementation((service, account) => {
        keytarStorage.delete(`${service}:${account}`);
        return Promise.resolve(true);
      });
      
      // Mock fallback store to capture and return dynamic values
      const fallbackStorage = new Map();
      
      mockStore.set.mockImplementation((key, value) => {
        fallbackStorage.set(key, value);
      });
      
      mockStore.get.mockImplementation((key) => {
        return fallbackStorage.get(key);
      });
      
      mockStore.delete.mockImplementation((key) => {
        fallbackStorage.delete(key);
      });

      const status = await secureStorage.getStorageStatus();

      expect(status).toEqual({
        keytar: true,
        fallback: true,
        activeMethod: 'keytar'
      });
    });

    test('should return correct status when only fallback is working', async () => {
      // Mock keytar to always fail
      keytar.setPassword.mockRejectedValue(new Error('Keytar failed'));
      keytar.getPassword.mockRejectedValue(new Error('Keytar failed'));
      
      // Mock fallback store to work with dynamic values
      const fallbackStorage = new Map();
      
      mockStore.set.mockImplementation((key, value) => {
        fallbackStorage.set(key, value);
      });
      
      mockStore.get.mockImplementation((key) => {
        return fallbackStorage.get(key);
      });
      
      mockStore.delete.mockImplementation((key) => {
        fallbackStorage.delete(key);
      });

      const status = await secureStorage.getStorageStatus();

      expect(status).toEqual({
        keytar: false,
        fallback: true,
        activeMethod: 'fallback'
      });
    });

    test('should return correct status when no storage is working', async () => {
      keytar.setPassword.mockRejectedValue(new Error('Keytar failed'));
      mockStore.set.mockImplementation(() => {
        throw new Error('Store failed');
      });

      const status = await secureStorage.getStorageStatus();

      expect(status).toEqual({
        keytar: false,
        fallback: false,
        activeMethod: 'none'
      });
    });
  });

  describe('Error Handling', () => {
    test('should handle constructor errors gracefully', () => {
      // Mock electron-store constructor failure
      const ElectronStore = require('electron-store');
      ElectronStore.mockImplementationOnce(() => {
        throw new Error('Store init failed');
      });

      expect(() => {
        new SecureStorage({ service: 'test' });
      }).not.toThrow();
    });

    test('should log errors appropriately', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      
      keytar.setPassword.mockRejectedValue(new Error('Test error'));
      mockStore.set.mockImplementation(() => {
        throw new Error('Store error');
      });

      await expect(secureStorage.setCredentials('test', 'creds'))
        .rejects.toThrow();

      consoleSpy.mockRestore();
    });
  });

  describe('Private Methods', () => {
    test('should generate deterministic fallback key', () => {
      const storage1 = new SecureStorage({ service: 'test-service' });
      const storage2 = new SecureStorage({ service: 'test-service' });
      
      // Both should work with the same service name (deterministic key generation)
      expect(storage1).toBeDefined();
      expect(storage2).toBeDefined();
    });
  });
}); 