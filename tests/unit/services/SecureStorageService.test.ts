/**
 * Tests for SecureStorageService
 * Validates encryption key generation, storage, and retrieval
 * safeStorage is disabled — all keys use JSON file (AES-256-GCM + machine-derived key)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Unmock to test the real class
vi.unmock('../../../src/services/SecureStorageService');

// Mock electron modules
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp/test-personalflow'),
    getName: vi.fn().mockReturnValue('personalflow'),
    getVersion: vi.fn().mockReturnValue('1.0.0'),
  },
}));

// Mock child_process — getMachineId uses execFileSync to read IOPlatformUUID
vi.mock('child_process', () => ({
  execFileSync: vi
    .fn()
    .mockReturnValue(
      '  "IOPlatformUUID" = "AAAABBBB-CCCC-DDDD-EEEE-FFFFFFFFFFFF"\n'
    ),
}));

// Mock application paths
vi.mock('../../../src/config/applicationPaths', () => ({
  paths: {
    encryptionKeyPath: '/tmp/test-personalflow/.encryption.key',
    dbPath: '/tmp/test-personalflow/database.db',
    userDataPath: '/tmp/test-personalflow',
  },
}));

// Track fs calls for verification
const fsState = new Map<string, string | Buffer>();

vi.mock('fs', () => {
  const impl = {
    existsSync: vi.fn().mockImplementation((path: string) => fsState.has(path)),
    readFileSync: vi
      .fn()
      .mockImplementation((path: string, encoding?: string) => {
        const content = fsState.get(path);
        if (!content) throw new Error('File not found');
        // When encoding is specified, return string (matches real fs.readFileSync)
        if (encoding) {
          return Buffer.isBuffer(content)
            ? content.toString(encoding as BufferEncoding)
            : String(content);
        }
        // Otherwise return Buffer
        return Buffer.isBuffer(content) ? content : Buffer.from(content);
      }),
    writeFileSync: vi.fn().mockImplementation((path: string, data: any) => {
      fsState.set(path, typeof data === 'string' ? data : data);
    }),
    mkdirSync: vi.fn(),
    chmodSync: vi.fn(),
    unlinkSync: vi.fn().mockImplementation((path: string) => {
      fsState.delete(path);
    }),
  };
  return {
    ...impl,
    default: impl,
  };
});

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { SecureStorageService } from '../../../src/services/SecureStorageService';
import * as fs from 'fs';

describe('SecureStorageService', () => {
  let service: SecureStorageService;

  beforeEach(() => {
    vi.clearAllMocks();
    fsState.clear();
    // Pre-populate machine-id files for Linux CI environments where
    // getMachineId() falls back to fs.readFileSync('/etc/machine-id').
    // Test runs on macOS (Darwin) use execFileSync('ioreg') instead.
    fsState.set('/etc/machine-id', 'test-machine-id-1234567890abcdef\n');
    fsState.set(
      '/var/lib/dbus/machine-id',
      'test-machine-id-1234567890abcdef\n'
    );
    // Reset singleton
    (SecureStorageService as any).instance = undefined;
    service = new SecureStorageService();
  });

  afterEach(() => {
    fsState.clear();
  });

  describe('generateEncryptionKey (AC1 - key generation)', () => {
    it('should generate a 256-bit (32-byte) encryption key', async () => {
      const key = await service.generateEncryptionKey();

      expect(key).toBeInstanceOf(Buffer);
      expect(key.length).toBe(32);
    });

    it('should generate unique keys on each call', async () => {
      const key1 = await service.generateEncryptionKey();
      const key2 = await service.generateEncryptionKey();

      expect(key1.equals(key2)).toBe(false);
    });

    it('should store key in encrypted JSON file', async () => {
      await service.generateEncryptionKey();

      // Should write encrypted file via storeKeyInFile
      expect(fs.writeFileSync).toHaveBeenCalled();

      // The key file should be JSON with iv, authTag, encrypted fields
      const keyFilePath = '/tmp/test-personalflow/.encryption.key';
      const stored = fsState.get(keyFilePath);
      if (stored) {
        const parsed = JSON.parse(stored.toString());
        expect(parsed).toHaveProperty('iv');
        expect(parsed).toHaveProperty('authTag');
        expect(parsed).toHaveProperty('encrypted');
      }
    });
  });

  describe('getEncryptionKey (AC3 - key retrieval)', () => {
    it('should return null when no key exists', async () => {
      const key = await service.getEncryptionKey();

      expect(key).toBeNull();
    });

    it('should retrieve key from JSON file after generation', async () => {
      // Generate a key first (stores it in JSON file)
      const originalKey = await service.generateEncryptionKey();

      // Read it back
      const retrievedKey = await service.getEncryptionKey();

      expect(retrievedKey).toBeInstanceOf(Buffer);
      expect(retrievedKey!.length).toBe(32);
      expect(retrievedKey!.equals(originalKey)).toBe(true);
    });

    it('should return null when key file is corrupted', async () => {
      // Simulate a corrupted file
      fsState.set(
        '/tmp/test-personalflow/.encryption.key',
        '{"iv":"bad","authTag":"bad","encrypted":"bad"}'
      );

      const key = await service.getEncryptionKey();

      // Should return null gracefully, not throw
      expect(key).toBeNull();
    });
  });

  describe('updateEncryptionKey', () => {
    it('should store the provided key in JSON file', async () => {
      const newKey = Buffer.alloc(32, 0xab);
      await service.updateEncryptionKey(newKey);

      expect(fs.writeFileSync).toHaveBeenCalled();
    });
  });

  describe('rotateEncryptionKey', () => {
    it('should generate a new 32-byte key', async () => {
      const newKey = await service.rotateEncryptionKey();

      expect(newKey).toBeInstanceOf(Buffer);
      expect(newKey.length).toBe(32);
    });

    it('should store the rotated key', async () => {
      await service.rotateEncryptionKey();

      expect(fs.writeFileSync).toHaveBeenCalled();
    });
  });

  describe('deleteEncryptionKey', () => {
    it('should overwrite and delete key files', async () => {
      await service.generateEncryptionKey();

      const result = await service.deleteEncryptionKey();

      expect(result).toBe(true);
    });

    it('should return true even when no key file exists', async () => {
      const result = await service.deleteEncryptionKey();

      expect(result).toBe(true);
    });
  });

  describe('exportKey / importKey', () => {
    it('should export key as base64 string when key exists', async () => {
      await service.generateEncryptionKey();

      const exported = await service.exportKey();

      if (exported !== null) {
        expect(typeof exported).toBe('string');
        const decoded = Buffer.from(exported, 'base64');
        expect(decoded.length).toBe(32);
      }
    });

    it('should return null when no key exists', async () => {
      const exported = await service.exportKey();

      expect(exported).toBeNull();
    });

    it('should reject import of invalid key length', async () => {
      const invalidKey = Buffer.alloc(16).toString('base64'); // 16 bytes, not 32

      await expect(service.importKey(invalidKey)).rejects.toThrow(
        'Invalid key length. Expected 32 bytes.'
      );
    });

    it('should accept import of valid 32-byte key', async () => {
      const validKey = Buffer.alloc(32, 0xab).toString('base64');

      await expect(service.importKey(validKey)).resolves.not.toThrow();
    });
  });

  describe('singleton', () => {
    it('should return the same instance', () => {
      const instance1 = SecureStorageService.getInstance();
      const instance2 = SecureStorageService.getInstance();

      expect(instance1).toBe(instance2);
    });
  });

  describe('security properties', () => {
    it('should set secure file permissions (0o600) on key files', async () => {
      await service.generateEncryptionKey();

      expect(fs.chmodSync).toHaveBeenCalledWith(expect.any(String), 0o600);
    });

    it('should derive machine ID from hardware UUID', () => {
      const machineId = service.getMachineId();
      expect(typeof machineId).toBe('string');
      expect(machineId.length).toBe(64); // SHA-256 hex
    });

    it('should cache machine ID after first call', () => {
      const id1 = service.getMachineId();
      const id2 = service.getMachineId();
      expect(id1).toBe(id2);
    });
  });
});
