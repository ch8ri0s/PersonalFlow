/**
 * Tests for SecureStorageService
 */
import { SecureStorageService } from '../SecureStorageService';
import { safeStorage, app } from 'electron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// Mock Electron modules
jest.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: jest.fn(),
    encryptString: jest.fn(),
    decryptString: jest.fn(),
  },
  app: {
    getPath: jest.fn(),
  },
}));

// Mock fs
jest.mock('fs', () => ({
  existsSync: jest.fn(),
  mkdirSync: jest.fn(),
  writeFileSync: jest.fn(),
  readFileSync: jest.fn(),
  unlinkSync: jest.fn(),
  copyFileSync: jest.fn(),
  readdirSync: jest.fn(),
}));

describe('SecureStorageService', () => {
  let secureStorage: SecureStorageService;
  const mockUserDataPath = '/mock/userdata';
  const mockStorageDir = path.join(mockUserDataPath, 'secure-keys');

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Reset singleton
    (SecureStorageService as any).instance = null;
    
    // Mock app.getPath
    (app.getPath as jest.Mock).mockReturnValue(mockUserDataPath);
    
    // Mock fs.existsSync to return false by default
    (fs.existsSync as jest.Mock).mockReturnValue(false);
    
    // Mock fs.mkdirSync
    (fs.mkdirSync as jest.Mock).mockImplementation(() => {});
    
    secureStorage = SecureStorageService.getInstance();
  });

  describe('getInstance', () => {
    it('should return singleton instance', () => {
      const instance1 = SecureStorageService.getInstance();
      const instance2 = SecureStorageService.getInstance();
      expect(instance1).toBe(instance2);
    });
  });

  describe('isAvailable', () => {
    it('should return true when safeStorage is available', () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
      expect(secureStorage.isAvailable()).toBe(true);
    });

    it('should return false when safeStorage is not available', () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(false);
      expect(secureStorage.isAvailable()).toBe(false);
    });
  });

  describe('generateEncryptionKey', () => {
    it('should generate and store a new encryption key', async () => {
      const keyId = 'test-key';
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
      (safeStorage.encryptString as jest.Mock).mockReturnValue(Buffer.from('encrypted-data'));

      const key = await secureStorage.generateEncryptionKey(keyId);

      expect(key).toBeInstanceOf(Buffer);
      expect(key.length).toBe(32); // 256-bit key
      expect(fs.writeFileSync).toHaveBeenCalled();
    });

    it('should handle errors during key generation', async () => {
      const keyId = 'test-key';
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
      (fs.writeFileSync as jest.Mock).mockImplementation(() => {
        throw new Error('Write failed');
      });

      await expect(secureStorage.generateEncryptionKey(keyId)).rejects.toThrow(
        'Failed to generate encryption key: Write failed'
      );
    });
  });

  describe('setEncryptionKey', () => {
    const testKey = crypto.randomBytes(32);
    const keyId = 'test-key';

    it('should store key using safeStorage when available', async () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
      (safeStorage.encryptString as jest.Mock).mockReturnValue(Buffer.from('encrypted-data'));

      await secureStorage.setEncryptionKey(keyId, testKey);

      expect(safeStorage.encryptString).toHaveBeenCalledWith(testKey.toString('base64'));
      expect(fs.writeFileSync).toHaveBeenCalled();
    });

    it('should use fallback storage when safeStorage is not available', async () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(false);

      await secureStorage.setEncryptionKey(keyId, testKey);

      expect(fs.writeFileSync).toHaveBeenCalledWith(
        expect.any(String),
        expect.stringContaining(testKey.toString('base64')),
        { mode: 0o600 }
      );
    });
  });

  describe('getEncryptionKey', () => {
    const testKey = crypto.randomBytes(32);
    const keyId = 'test-key';

    it('should retrieve key from safeStorage when available', async () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFileSync as jest.Mock).mockReturnValue('encrypted-data');
      (safeStorage.decryptString as jest.Mock).mockReturnValue(testKey.toString('base64'));

      const retrievedKey = await secureStorage.getEncryptionKey(keyId);

      expect(retrievedKey).toEqual(testKey);
      expect(safeStorage.decryptString).toHaveBeenCalled();
    });

    it('should return null when key file does not exist', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      const retrievedKey = await secureStorage.getEncryptionKey(keyId);

      expect(retrievedKey).toBeNull();
    });

    it('should fallback to JSON format when decryption fails', async () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFileSync as jest.Mock)
        .mockReturnValueOnce('encrypted-data') // First call fails
        .mockReturnValueOnce(JSON.stringify({ // Second call succeeds
          key: testKey.toString('base64'),
          fallback: true
        }));
      (safeStorage.decryptString as jest.Mock).mockImplementation(() => {
        throw new Error('Decryption failed');
      });

      const retrievedKey = await secureStorage.getEncryptionKey(keyId);

      expect(retrievedKey).toEqual(testKey);
    });

    it('should use fallback storage when safeStorage is not available', async () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(false);
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFileSync as jest.Mock).mockReturnValue(JSON.stringify({
        key: testKey.toString('base64'),
        fallback: true
      }));

      const retrievedKey = await secureStorage.getEncryptionKey(keyId);

      expect(retrievedKey).toEqual(testKey);
    });
  });

  describe('deleteEncryptionKey', () => {
    const keyId = 'test-key';

    it('should delete existing key file', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);

      const result = await secureStorage.deleteEncryptionKey(keyId);

      expect(result).toBe(true);
      expect(fs.unlinkSync).toHaveBeenCalled();
    });

    it('should return false when key file does not exist', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      const result = await secureStorage.deleteEncryptionKey(keyId);

      expect(result).toBe(false);
      expect(fs.unlinkSync).not.toHaveBeenCalled();
    });
  });

  describe('migrateKeyToSecureStorage', () => {
    const keyId = 'test-key';
    const oldKeyPath = '/old/key/path';
    const testKey = crypto.randomBytes(32);

    it('should migrate existing key to secure storage', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readFileSync as jest.Mock).mockReturnValue(testKey);
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
      (safeStorage.encryptString as jest.Mock).mockReturnValue(Buffer.from('encrypted-data'));

      const migratedKey = await secureStorage.migrateKeyToSecureStorage(keyId, oldKeyPath);

      expect(migratedKey).toEqual(testKey);
      expect(fs.copyFileSync).toHaveBeenCalled(); // Backup created
      expect(fs.unlinkSync).toHaveBeenCalledWith(oldKeyPath); // Old file deleted
    });

    it('should return null when old key file does not exist', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      const migratedKey = await secureStorage.migrateKeyToSecureStorage(keyId, oldKeyPath);

      expect(migratedKey).toBeNull();
    });
  });

  describe('listStoredKeys', () => {
    it('should list all stored encryption keys', async () => {
      const mockFiles = ['dGVzdC1rZXk=.dat', 'YW5vdGhlci1rZXk=.dat']; // base64 encoded filenames
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(mockFiles);

      const keys = await secureStorage.listStoredKeys();

      expect(keys).toEqual(['test-key', 'another-key']);
    });

    it('should return empty array when storage directory does not exist', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      const keys = await secureStorage.listStoredKeys();

      expect(keys).toEqual([]);
    });
  });

  describe('getStorageStatus', () => {
    it('should return storage status and diagnostics', async () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(true);
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['key1.dat', 'key2.dat']);

      const status = await secureStorage.getStorageStatus();

      expect(status).toEqual({
        available: true,
        method: 'safeStorage',
        storageDir: mockStorageDir,
        keysCount: 2
      });
    });

    it('should indicate fallback method when safeStorage is not available', async () => {
      (safeStorage.isEncryptionAvailable as jest.Mock).mockReturnValue(false);
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue([]);

      const status = await secureStorage.getStorageStatus();

      expect(status).toEqual({
        available: false,
        method: 'fallback',
        storageDir: mockStorageDir,
        keysCount: 0
      });
    });
  });
}); 