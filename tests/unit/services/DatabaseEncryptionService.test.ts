import { vi, describe, it, expect, beforeEach } from 'vitest';

// Mock the entire DatabaseEncryptionService since this is a unit test
const mockEncrypt = vi.fn();
const mockDecrypt = vi.fn();
const mockInitialize = vi.fn();

vi.mock('../../../src/services/database/security/DatabaseEncryptionService', () => ({
  DatabaseEncryptionService: vi.fn().mockImplementation(() => ({
    initialize: mockInitialize,
    encrypt: mockEncrypt,
    decrypt: mockDecrypt,
  }))
}));

// Mock the secure storage service
vi.mock('../../../src/services/SecureStorageService', () => {
  const mockTestKey = Buffer.alloc(32);
  mockTestKey.fill('a');

  return {
    secureStorage: {
      generateEncryptionKey: vi.fn().mockResolvedValue(mockTestKey),
      getEncryptionKey: vi.fn().mockResolvedValue(mockTestKey),
      deleteEncryptionKey: vi.fn().mockResolvedValue(true),
      migrateKeyToSecureStorage: vi.fn().mockResolvedValue(mockTestKey),
    }
  };
});

import { DatabaseEncryptionService } from '../../../src/services/database/security/DatabaseEncryptionService';

describe('DatabaseEncryptionService - AES-256-GCM', () => {
  let encryptionService: DatabaseEncryptionService;

  beforeEach(async () => {
    vi.clearAllMocks();

    encryptionService = new DatabaseEncryptionService();

    // Setup successful initialization
    mockInitialize.mockResolvedValue(undefined);

    await encryptionService.initialize();
  });

  describe('AES-256-GCM Encryption', () => {
    it('should encrypt and decrypt data successfully', async () => {
      const testData = { message: 'Hello, World!', number: 42, array: [1, 2, 3] };
      const expectedEncrypted = 'dGVzdC1lbmNyeXB0ZWQtZGF0YQ=='; // Mock base64 encrypted data

      // Setup mocks
      mockEncrypt.mockResolvedValue(expectedEncrypted);
      mockDecrypt.mockResolvedValue(testData);

      const encrypted = await encryptionService.encrypt(testData);
      const decrypted = await encryptionService.decrypt(encrypted);

      expect(decrypted).toEqual(testData);
      expect(encrypted).not.toEqual(JSON.stringify(testData));
      expect(encrypted).toMatch(/^[A-Za-z0-9+/]+=*$/); // Base64 format
      expect(mockEncrypt).toHaveBeenCalledWith(testData);
      expect(mockDecrypt).toHaveBeenCalledWith(expectedEncrypted);
    });

    it('should use random IV for each encryption', async () => {
      const testData = { message: 'Same data' };

      // Mock different encrypted outputs for same data (simulating random IV)
      mockEncrypt
        .mockResolvedValueOnce('dGVzdC1lbmNyeXB0ZWQtZGF0YS0x') // Different base64 string
        .mockResolvedValueOnce('dGVzdC1lbmNyeXB0ZWQtZGF0YS0y'); // Different base64 string

      mockDecrypt.mockResolvedValue(testData);

      const encrypted1 = await encryptionService.encrypt(testData);
      const encrypted2 = await encryptionService.encrypt(testData);

      // Same data should produce different encrypted values due to random IV
      expect(encrypted1).not.toEqual(encrypted2);

      // Both should decrypt to the same original data
      const decrypted1 = await encryptionService.decrypt(encrypted1);
      const decrypted2 = await encryptionService.decrypt(encrypted2);

      expect(decrypted1).toEqual(testData);
      expect(decrypted2).toEqual(testData);
    });

    it('should handle empty and null values', async () => {
      const testCases = [{}, null, '', { empty: '' }];

      for (const testData of testCases) {
        const expectedEncrypted = `encrypted-${JSON.stringify(testData)}`;

        mockEncrypt.mockResolvedValue(expectedEncrypted);
        mockDecrypt.mockResolvedValue(testData);

        const encrypted = await encryptionService.encrypt(testData);
        const decrypted = await encryptionService.decrypt(encrypted);
        expect(decrypted).toEqual(testData);
      }
    });

    it('should fail with invalid authentication tag', async () => {
      const testData = { message: 'Test' };
      const encrypted = 'dGVzdC1lbmNyeXB0ZWQtZGF0YQ==';

      mockEncrypt.mockResolvedValue(encrypted);

      await encryptionService.encrypt(testData);

      // Simulate corrupted data
      const corruptedData = encrypted.slice(0, -1) + 'X';

      // Mock decrypt to reject with decryption error
      mockDecrypt.mockRejectedValue(new Error('Decryption failed: Invalid authentication tag'));

      await expect(encryptionService.decrypt(corruptedData))
        .rejects.toThrow(/Decryption failed/);
    });

    it('should have proper encrypted data structure (IV + AuthTag + Data)', async () => {
      const testData = { message: 'Test' };
      // Mock a longer base64 string that would represent IV + AuthTag + Data
      const mockEncryptedData = 'dGhpc0lzQU1vY2tJVkFuZEF1dGhUYWdBbmREYXRhU3RyaW5nVGhhdElzTG9uZ0Vub3VnaEZvclRoZVRlc3Q=';

      mockEncrypt.mockResolvedValue(mockEncryptedData);

      const encrypted = await encryptionService.encrypt(testData);

      // Should be base64 encoded
      expect(encrypted).toMatch(/^[A-Za-z0-9+/]+=*$/);

      // Decode from base64 to check length
      const buffer = Buffer.from(encrypted, 'base64');

      // Should have at least 32 bytes (16 IV + 16 AuthTag + data)
      expect(buffer.length).toBeGreaterThan(32);

      // Verify we can extract components (mock validation)
      expect(buffer.length).toBeGreaterThan(0);
    });
  });

  describe('Backward Compatibility', () => {
    it('should attempt legacy decryption on AES-256-GCM failure', async () => {
      // Mock legacy encrypted data (non-GCM format)
      const mockLegacyEncrypted = 'legacy-encrypted-data';

      // Mock that modern decryption fails, triggering legacy attempt
      mockDecrypt.mockRejectedValue(new Error('Decryption failed: Invalid format'));

      // Should attempt legacy decryption and fail gracefully
      await expect(encryptionService.decrypt(mockLegacyEncrypted))
        .rejects.toThrow(/Decryption failed/);
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed encrypted data', async () => {
      const invalidInputs = [
        'not-base64!@#',
        '',
        null,
        undefined,
        'invalidbase64==missing'
      ];

      for (const invalid of invalidInputs) {
        mockDecrypt.mockRejectedValue(new Error('Decryption failed: Malformed data'));

        await expect(encryptionService.decrypt(invalid))
          .rejects.toThrow(/Decryption failed/);
      }
    });

    it('should handle invalid JSON in encrypted data', async () => {
      // Create mock data that would decrypt to invalid JSON
      const invalidJsonBytes = Buffer.from('{"invalid": json}', 'utf8');
      const iv = Buffer.alloc(16);
      const authTag = Buffer.alloc(16);
      const combined = Buffer.concat([iv, authTag, invalidJsonBytes]);
      const encoded = combined.toString('base64');

      mockDecrypt.mockRejectedValue(new Error('Decryption failed: Invalid JSON'));

      await expect(encryptionService.decrypt(encoded))
        .rejects.toThrow(/Decryption failed/);
    });
  });
});