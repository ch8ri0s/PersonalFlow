/**
 * Tests for DatabaseEncryptionService
 * Validates encryption key generation, pragma generation, and encryption status checks
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockDb = {
  exec: vi.fn(),
  pragma: vi.fn(),
  close: vi.fn(),
};

const mockDatabaseConstructor = vi.fn(function MockDatabase() {
  return mockDb;
});

// Unmock DatabaseEncryptionService (globally mocked in vitest.setup.ts) so we test the real class
vi.unmock(
  '../../../../src/services/database/security/DatabaseEncryptionService'
);

// Mock electron (required by SecureStorageService -> appSetup)
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp/test-personalflow'),
    getName: vi.fn().mockReturnValue('PersonalFlow'),
    getVersion: vi.fn().mockReturnValue('1.0.0'),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn().mockReturnValue(Buffer.from('encrypted')),
    decryptString: vi.fn().mockReturnValue('decrypted'),
  },
}));

// Mock application paths (required by SecureStorageService constructor)
vi.mock('../../../../src/config/applicationPaths', () => ({
  paths: {
    encryptionKeyPath: '/tmp/test-personalflow/.encryption.key',
    dbPath: '/tmp/test-personalflow/database.db',
    userDataPath: '/tmp/test-personalflow',
  },
}));

vi.mock('../../../../src/database/sqliteLoader', () => ({
  getDatabaseConstructor: vi.fn(() => mockDatabaseConstructor),
}));

// Mock fs (used by SecureStorageService for key storage)
vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(false),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  mkdirSync: vi.fn(),
  chmodSync: vi.fn(),
  default: {
    existsSync: vi.fn().mockReturnValue(false),
    readFileSync: vi.fn(),
    writeFileSync: vi.fn(),
    mkdirSync: vi.fn(),
    chmodSync: vi.fn(),
  },
}));

// Mock SecureStorageService — must match real API: getEncryptionKey returns Buffer|null
vi.mock('../../../../src/services/SecureStorageService', () => {
  const key = Buffer.alloc(32, 0xab);
  class MockSecureStorageService {
    getEncryptionKey = vi.fn().mockResolvedValue(key);
    generateEncryptionKey = vi.fn().mockResolvedValue(key);
    updateEncryptionKey = vi.fn().mockResolvedValue(undefined);
    rotateEncryptionKey = vi.fn().mockResolvedValue(Buffer.alloc(32, 0xcd));
    static getInstance() {
      return new MockSecureStorageService();
    }
  }
  return {
    SecureStorageService: MockSecureStorageService,
    secureStorage: new MockSecureStorageService(),
  };
});

// Mock DatabaseMigrationHelper
vi.mock(
  '../../../../src/services/database/security/helpers/DatabaseMigrationHelper',
  () => ({
    getAllTables: vi.fn().mockReturnValue([]),
    copyTables: vi.fn(),
    copyIndexes: vi.fn(),
    copyTriggers: vi.fn(),
    verifyDatabaseIntegrity: vi.fn(),
  })
);

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { DatabaseEncryptionService } from '../../../../src/services/database/security/DatabaseEncryptionService';
import { secureStorage as mockSecureStorage } from '../../../../src/services/SecureStorageService';

describe('DatabaseEncryptionService', () => {
  let service: DatabaseEncryptionService;

  beforeEach(() => {
    // Reset singleton for clean tests
    (DatabaseEncryptionService as any).instance = undefined;
    service = new DatabaseEncryptionService();
    mockDatabaseConstructor.mockClear();
    mockDb.exec.mockReset();
    mockDb.pragma.mockReset();
    mockDb.close.mockReset();
  });

  afterEach(async () => {
    if (service) {
      await service.cleanup();
    }
    vi.clearAllMocks();
  });

  describe('isEncryptionEnabled', () => {
    const originalEnv = process.env.DATABASE_ENCRYPTION;

    afterEach(() => {
      if (originalEnv === undefined) {
        delete process.env.DATABASE_ENCRYPTION;
      } else {
        process.env.DATABASE_ENCRYPTION = originalEnv;
      }
    });

    it('should return true by default (encryption on by default)', () => {
      delete process.env.DATABASE_ENCRYPTION;
      expect(DatabaseEncryptionService.isEncryptionEnabled()).toBe(true);
    });

    it('should return true when DATABASE_ENCRYPTION is "true"', () => {
      process.env.DATABASE_ENCRYPTION = 'true';
      expect(DatabaseEncryptionService.isEncryptionEnabled()).toBe(true);
    });

    it('should return false when DATABASE_ENCRYPTION is "false"', () => {
      process.env.DATABASE_ENCRYPTION = 'false';
      expect(DatabaseEncryptionService.isEncryptionEnabled()).toBe(false);
    });

    it('should return true for any other value', () => {
      process.env.DATABASE_ENCRYPTION = 'yes';
      expect(DatabaseEncryptionService.isEncryptionEnabled()).toBe(true);
    });
  });

  describe('generateRandomKey', () => {
    it('should generate a 256-bit (32 byte) random key', () => {
      const key = DatabaseEncryptionService.generateRandomKey();
      expect(key).toBeInstanceOf(Buffer);
      expect(key.length).toBe(32);
    });

    it('should generate unique keys on each call', () => {
      const key1 = DatabaseEncryptionService.generateRandomKey();
      const key2 = DatabaseEncryptionService.generateRandomKey();
      expect(key1.equals(key2)).toBe(false);
    });
  });

  describe('initialize', () => {
    it('should initialize and retrieve encryption key', async () => {
      await service.initialize();
      const pragmas = service.getEncryptionPragmas();
      expect(pragmas.length).toBeGreaterThan(0);
    });

    it('should not re-initialize if already initialized', async () => {
      const keySpy = vi.mocked(mockSecureStorage).getEncryptionKey;
      await service.initialize();
      const callsAfterFirst = keySpy.mock.calls.length;

      await service.initialize();

      // Second initialize() must not fetch the key again — that's the no-op
      // contract. Without this assertion, a regression that re-fetched the
      // key on every call would pass silently.
      expect(keySpy.mock.calls.length).toBe(callsAfterFirst);
    });
  });

  describe('initialize - key regeneration safety', () => {
    it('should throw when key retrieval fails and encrypted database exists', async () => {
      // Simulate key retrieval failure
      const secureStorage = vi.mocked(mockSecureStorage);
      secureStorage.getEncryptionKey.mockResolvedValue(null);

      // Simulate encrypted database file exists
      const fs = await import('fs');
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.spyOn(service, 'isDatabaseEncrypted').mockResolvedValue(true);

      await expect(service.initialize()).rejects.toThrow(
        'Encryption key could not be retrieved but an encrypted database already exists'
      );
    });

    it('should generate new key when no database file exists', async () => {
      const secureStorage = vi.mocked(mockSecureStorage);
      secureStorage.getEncryptionKey.mockResolvedValue(null);

      const fs = await import('fs');
      vi.mocked(fs.existsSync).mockReturnValue(false);

      await service.initialize();

      expect(secureStorage.generateEncryptionKey).toHaveBeenCalled();
    });

    it('should generate new key when database exists but is unencrypted', async () => {
      const secureStorage = vi.mocked(mockSecureStorage);
      secureStorage.getEncryptionKey.mockResolvedValue(null);

      const fs = await import('fs');
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.spyOn(service, 'isDatabaseEncrypted').mockResolvedValue(false);

      await service.initialize();

      expect(secureStorage.generateEncryptionKey).toHaveBeenCalled();
    });
  });

  describe('getEncryptionPragmas', () => {
    it('should throw if not initialized', () => {
      expect(() => service.getEncryptionPragmas()).toThrow(
        'Encryption service not initialized'
      );
    });

    it('should return pragma statements after initialization', async () => {
      await service.initialize();
      const pragmas = service.getEncryptionPragmas();

      expect(pragmas.length).toBeGreaterThan(0);
      expect(pragmas.some((p) => p.includes('PRAGMA key'))).toBe(true);
      expect(pragmas.some((p) => p.includes("cipher = 'aes256cbc'"))).toBe(
        true
      );
    });

    it('should set cipher before key', async () => {
      await service.initialize();
      const pragmas = service.getEncryptionPragmas();
      const cipherIdx = pragmas.findIndex((p) => p.includes('cipher'));
      const keyIdx = pragmas.findIndex((p) => p.includes('PRAGMA key'));
      expect(cipherIdx).toBeLessThan(keyIdx);
    });

    it('should use hex key format', async () => {
      await service.initialize();
      const pragmas = service.getEncryptionPragmas();
      const keyPragma = pragmas.find((p) => p.includes('PRAGMA key'));
      expect(keyPragma).toContain("x'");
    });
  });

  describe('getMigrationPragmas', () => {
    it('should throw if not initialized', () => {
      expect(() => service.getMigrationPragmas()).toThrow(
        'Encryption service not initialized'
      );
    });

    it('should return pragmas for attached database alias', async () => {
      await service.initialize();
      const pragmas = service.getMigrationPragmas('encrypted');

      expect(pragmas.length).toBeGreaterThan(0);
      expect(pragmas.every((p) => p.includes('encrypted.'))).toBe(true);
    });

    it('should use custom alias', async () => {
      await service.initialize();
      const pragmas = service.getMigrationPragmas('mydb');
      expect(pragmas.every((p) => p.includes('mydb.'))).toBe(true);
    });
  });

  describe('isDatabaseEncrypted', () => {
    it('should return false when header is SQLite format', async () => {
      const sqliteHeader = Buffer.from('SQLite format 3\x00');
      vi.spyOn(service as any, 'readDatabaseHeader').mockResolvedValue(
        sqliteHeader
      );

      const result = await service.isDatabaseEncrypted('/tmp/test.db');
      expect(result).toBe(false);
    });

    it('should return true when header is not SQLite format', async () => {
      const encryptedHeader = Buffer.alloc(16, 0xff);
      vi.spyOn(service as any, 'readDatabaseHeader').mockResolvedValue(
        encryptedHeader
      );

      const result = await service.isDatabaseEncrypted('/tmp/test.db');
      expect(result).toBe(true);
    });

    it('should return false on error', async () => {
      vi.spyOn(service as any, 'readDatabaseHeader').mockRejectedValue(
        new Error('File not found')
      );

      const result = await service.isDatabaseEncrypted('/tmp/nonexistent.db');
      expect(result).toBe(false);
    });
  });

  describe('deriveKeyFromPassword', () => {
    it('should derive a 32-byte key from password', () => {
      const key =
        DatabaseEncryptionService.deriveKeyFromPassword('test-password');
      expect(key).toBeInstanceOf(Buffer);
      expect(key.length).toBe(32);
    });

    it('should produce deterministic output with same salt', () => {
      const salt = Buffer.from('test-salt-16byte');
      const key1 = DatabaseEncryptionService.deriveKeyFromPassword(
        'test-password',
        salt
      );
      const key2 = DatabaseEncryptionService.deriveKeyFromPassword(
        'test-password',
        salt
      );
      expect(key1.equals(key2)).toBe(true);
    });

    it('should produce different output with different passwords', () => {
      const salt = Buffer.from('test-salt-16byte');
      const key1 = DatabaseEncryptionService.deriveKeyFromPassword(
        'password1',
        salt
      );
      const key2 = DatabaseEncryptionService.deriveKeyFromPassword(
        'password2',
        salt
      );
      expect(key1.equals(key2)).toBe(false);
    });
  });

  describe('cleanup', () => {
    it('should zero out encryption key on cleanup', async () => {
      await service.initialize();
      expect(() => service.getEncryptionPragmas()).not.toThrow();

      await service.cleanup();
      expect(() => service.getEncryptionPragmas()).toThrow(
        'Encryption service not initialized'
      );
    });
  });

  describe('rekeyDatabase', () => {
    it('should persist the new key only after a successful rekey', async () => {
      await service.initialize();
      mockDb.pragma.mockReturnValue([{ integrity_check: 'ok' }]);

      const nextKey = Buffer.alloc(32, 0xcd);
      await service.rekeyDatabase(
        '/tmp/test-personalflow/database.db',
        nextKey
      );

      expect(mockDatabaseConstructor).toHaveBeenCalledWith(
        '/tmp/test-personalflow/database.db'
      );
      expect(mockDb.exec).toHaveBeenCalledWith("PRAGMA cipher = 'aes256cbc'");
      expect(mockDb.pragma).toHaveBeenCalledWith(
        `rekey = "x'${nextKey.toString('hex')}'"`
      );
      expect(mockSecureStorage.updateEncryptionKey).toHaveBeenCalledWith(
        nextKey
      );
      expect(mockDb.close).toHaveBeenCalledTimes(1);
    });

    it('should not update secure storage when rekey fails', async () => {
      await service.initialize();
      mockDb.pragma.mockImplementation((statement: string) => {
        if (statement.startsWith('rekey = ')) {
          throw new Error('rekey failed');
        }
        return [{ integrity_check: 'ok' }];
      });

      await expect(
        service.rekeyDatabase('/tmp/test-personalflow/database.db')
      ).rejects.toThrow('rekey failed');

      expect(mockSecureStorage.rotateEncryptionKey).not.toHaveBeenCalled();
      expect(mockSecureStorage.updateEncryptionKey).not.toHaveBeenCalled();
      expect(mockDb.close).toHaveBeenCalledTimes(1);
    });
  });

  describe('singleton', () => {
    it('should return the same instance', () => {
      const instance1 = DatabaseEncryptionService.getInstance();
      const instance2 = DatabaseEncryptionService.getInstance();
      expect(instance1).toBe(instance2);
    });
  });
});
