import { jest } from '@jest/globals';
import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// Mock dependencies
jest.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: jest.fn(),
    encryptString: jest.fn(),
    decryptString: jest.fn(),
  },
  app: {
    getPath: jest.fn(() => '/mock/userData'),
  },
}));

jest.mock('fs');
jest.mock('path');
jest.mock('crypto', () => ({
  randomBytes: jest.fn(),
}));

// Import after mocks
const { SecureStorageService } = await import('../../../src/services/SecureStorageService');

describe('SecureStorageService', () => {
  let service: any; // Using any to work around singleton private constructor
  let mockSafeStorage: any;
  let mockFs: jest.Mocked<typeof fs>;
  let mockCrypto: jest.Mocked<typeof crypto>;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Get mock references
    const electron = require('electron');
    mockSafeStorage = electron.safeStorage;
    mockFs = fs as jest.Mocked<typeof fs>;
    mockCrypto = crypto as jest.Mocked<typeof crypto>;

    // Setup default mocks  
    mockSafeStorage.isEncryptionAvailable.mockReturnValue(true);
    mockFs.existsSync.mockReturnValue(false);
    mockFs.mkdirSync.mockReturnValue(undefined);
    mockFs.writeFileSync.mockReturnValue(undefined);
    mockFs.readFileSync.mockReturnValue('mock-encrypted-data');
    mockFs.unlinkSync.mockReturnValue(undefined);
    mockFs.copyFileSync.mockReturnValue(undefined);
    mockFs.readdirSync.mockReturnValue([]);

    // Setup crypto mocks - properly mock the randomBytes function
    const mockRandomBytes = Buffer.from('mock-random-32-byte-key-for-testing', 'utf8');
    (mockCrypto.randomBytes as jest.MockedFunction<typeof crypto.randomBytes>)
      .mockReturnValue(mockRandomBytes);

    // Get fresh instance
    service = SecureStorageService.getInstance();
  });

  afterEach(() => {
    // Reset singleton instance for clean tests
    (SecureStorageService as any).instance = null;
  });

  describe('Singleton Pattern', () => {
    test('should return the same instance', () => {
      const instance1 = SecureStorageService.getInstance();
      const instance2 = SecureStorageService.getInstance();
      expect(instance1).toBe(instance2);
    });
  });

  describe('isAvailable', () => {
    test('should return true when safeStorage is available', () => {
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(true);
      expect(service.isAvailable()).toBe(true);
    });

    test('should return false when safeStorage is not available', () => {
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(false);
      expect(service.isAvailable()).toBe(false);
    });
  });

  describe('generateEncryptionKey', () => {
    test('should generate and store a new encryption key', async () => {
      const keyId = 'test-key';
      const mockKey = Buffer.from('mock-random-key', 'utf8');
      (mockCrypto.randomBytes as jest.MockedFunction<typeof crypto.randomBytes>)
        .mockReturnValue(mockKey);
      
      const result = await service.generateEncryptionKey(keyId);
      
      expect(mockCrypto.randomBytes).toHaveBeenCalledWith(32);
      expect(result).toEqual(mockKey);
      expect(mockFs.writeFileSync).toHaveBeenCalled();
    });

    test('should throw error if generation fails', async () => {
      (mockCrypto.randomBytes as jest.MockedFunction<typeof crypto.randomBytes>)
        .mockImplementation(() => {
          throw new Error('Crypto error');
        });

      await expect(service.generateEncryptionKey('test-key'))
        .rejects.toThrow('Failed to generate encryption key: Crypto error');
    });
  });

  describe('setEncryptionKey', () => {
    test('should store key using safeStorage when available', async () => {
      const keyId = 'test-key';
      const key = Buffer.from('test-key-data', 'utf8');
      const mockEncrypted = Buffer.from('encrypted-data', 'utf8');
      
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(true);
      mockSafeStorage.encryptString.mockReturnValue(mockEncrypted);

      await service.setEncryptionKey(keyId, key);

      expect(mockSafeStorage.encryptString).toHaveBeenCalledWith(key.toString('base64'));
      expect(mockFs.writeFileSync).toHaveBeenCalledWith(
        expect.any(String),
        mockEncrypted.toString('base64'),
        { mode: 0o600 }
      );
    });

    test('should use fallback storage when safeStorage unavailable', async () => {
      const keyId = 'test-key';
      const key = Buffer.from('test-key-data', 'utf8');
      
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(false);

      await service.setEncryptionKey(keyId, key);

      expect(mockFs.writeFileSync).toHaveBeenCalledWith(
        expect.any(String),
        expect.stringContaining('"fallback":true'),
        { mode: 0o600 }
      );
    });

    test('should throw error if storage fails', async () => {
      mockFs.writeFileSync.mockImplementation(() => {
        throw new Error('File system error');
      });

      const key = Buffer.from('test-key', 'utf8');
      await expect(service.setEncryptionKey('test-key', key))
        .rejects.toThrow('Failed to store encryption key: File system error');
    });
  });

  describe('getEncryptionKey', () => {
    test('should return null if key file does not exist', async () => {
      mockFs.existsSync.mockReturnValue(false);
      
      const result = await service.getEncryptionKey('non-existent-key');
      expect(result).toBeNull();
    });

    test('should retrieve key using safeStorage when available', async () => {
      const keyId = 'test-key';
      const originalKey = 'test-key-data';
      
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readFileSync.mockReturnValue('encrypted-data-base64');
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(true);
      mockSafeStorage.decryptString.mockReturnValue(Buffer.from(originalKey, 'utf8').toString('base64'));

      const result = await service.getEncryptionKey(keyId);

      expect(mockSafeStorage.decryptString).toHaveBeenCalled();
      expect(result).toEqual(Buffer.from(originalKey, 'utf8'));
    });

    test('should handle decryption errors and try fallback', async () => {
      const keyId = 'test-key';
      const fallbackData = {
        key: Buffer.from('fallback-key', 'utf8').toString('base64'),
        fallback: true
      };
      
      mockFs.existsSync.mockReturnValue(true);
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(true);
      mockSafeStorage.decryptString.mockImplementation(() => {
        throw new Error('Decryption failed');
      });
      mockFs.readFileSync.mockReturnValue(JSON.stringify(fallbackData));

      const result = await service.getEncryptionKey(keyId);

      expect(result).toEqual(Buffer.from('fallback-key', 'utf8'));
    });

    test('should use fallback storage when safeStorage unavailable', async () => {
      const keyId = 'test-key';
      const fallbackData = {
        key: Buffer.from('fallback-key', 'utf8').toString('base64')
      };
      
      mockFs.existsSync.mockReturnValue(true);
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(false);
      mockFs.readFileSync.mockReturnValue(JSON.stringify(fallbackData));

      const result = await service.getEncryptionKey(keyId);

      expect(result).toEqual(Buffer.from('fallback-key', 'utf8'));
    });

    test('should return null on parsing errors', async () => {
      mockFs.existsSync.mockReturnValue(true);
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(false);
      mockFs.readFileSync.mockReturnValue('invalid-json');

      const result = await service.getEncryptionKey('test-key');

      expect(result).toBeNull();
    });
  });

  describe('deleteEncryptionKey', () => {
    test('should delete existing key file', async () => {
      mockFs.existsSync.mockReturnValue(true);
      
      const result = await service.deleteEncryptionKey('test-key');
      
      expect(mockFs.unlinkSync).toHaveBeenCalled();
      expect(result).toBe(true);
    });

    test('should return false if key file does not exist', async () => {
      mockFs.existsSync.mockReturnValue(false);
      
      const result = await service.deleteEncryptionKey('test-key');
      
      expect(mockFs.unlinkSync).not.toHaveBeenCalled();
      expect(result).toBe(false);
    });

    test('should handle deletion errors gracefully', async () => {
      mockFs.existsSync.mockReturnValue(true);
      mockFs.unlinkSync.mockImplementation(() => {
        throw new Error('Permission denied');
      });
      
      const result = await service.deleteEncryptionKey('test-key');
      expect(result).toBe(false);
    });
  });

  describe('migrateKeyToSecureStorage', () => {
    test('should migrate old key to secure storage', async () => {
      const keyId = 'test-key';
      const oldKeyPath = '/old/key/path';
      const oldKeyData = Buffer.from('old-key-data', 'utf8');
      
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readFileSync.mockReturnValue(oldKeyData);

      const result = await service.migrateKeyToSecureStorage(keyId, oldKeyPath);

      expect(mockFs.copyFileSync).toHaveBeenCalled(); // backup
      expect(mockFs.unlinkSync).toHaveBeenCalledWith(oldKeyPath); // delete old
      expect(result).toEqual(oldKeyData);
    });

    test('should return null if old key file does not exist', async () => {
      mockFs.existsSync.mockReturnValue(false);
      
      const result = await service.migrateKeyToSecureStorage('test-key', '/non-existent');
      expect(result).toBeNull();
    });

    test('should throw error if migration fails', async () => {
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readFileSync.mockImplementation(() => {
        throw new Error('Read error');
      });

      await expect(service.migrateKeyToSecureStorage('test-key', '/old/path'))
        .rejects.toThrow('Failed to migrate encryption key: Read error');
    });
  });

  describe('listStoredKeys', () => {
    test('should return empty array if storage directory does not exist', async () => {
      mockFs.existsSync.mockReturnValue(false);
      
      const result = await service.listStoredKeys();
      expect(result).toEqual([]);
    });

    test('should list and decode stored keys', async () => {
      const mockFiles = ['dGVzdC1rZXk.dat', 'YW5vdGhlci1rZXk.dat'];
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readdirSync.mockReturnValue(mockFiles as any);
      
      const result = await service.listStoredKeys();
      
      expect(result).toHaveLength(2);
      expect(result[0]).toBe('test-key'); // base64 decoded
    });

    test('should handle decode errors gracefully', async () => {
      const mockFiles = ['invalid-base64.dat'];
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readdirSync.mockReturnValue(mockFiles as any);
      
      const result = await service.listStoredKeys();
      
      expect(result).toEqual(['invalid-base64']); // returns as-is if decode fails
    });
  });

  describe('getStorageStatus', () => {
    test('should return correct status when safeStorage is available', async () => {
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(true);
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readdirSync.mockReturnValue(['key1.dat', 'key2.dat'] as any);
      
      const status = await service.getStorageStatus();
      
      expect(status).toEqual({
        available: true,
        method: 'safeStorage',
        storageDir: expect.any(String),
        keysCount: 2
      });
    });

    test('should return correct status when safeStorage is unavailable', async () => {
      mockSafeStorage.isEncryptionAvailable.mockReturnValue(false);
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readdirSync.mockReturnValue([]);
      
      const status = await service.getStorageStatus();
      
      expect(status).toEqual({
        available: false,
        method: 'fallback',
        storageDir: expect.any(String),
        keysCount: 0
      });
    });
  });

  describe('Error Handling', () => {
    test('should handle file system errors gracefully', async () => {
      mockFs.mkdirSync.mockImplementation(() => {
        throw new Error('Permission denied');
      });

      // Should not throw during construction
      expect(() => SecureStorageService.getInstance()).not.toThrow();
    });

    test('should log errors appropriately', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      
      mockFs.writeFileSync.mockImplementation(() => {
        throw new Error('Write error');
      });

      await expect(service.setEncryptionKey('test', Buffer.from('test')))
        .rejects.toThrow();

      consoleSpy.mockRestore();
    });
  });
}); 