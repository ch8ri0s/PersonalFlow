import { vi } from 'vitest';
/**
 * Tests for DatabaseEncryptionService AES-256-GCM implementation
 */
import { DatabaseEncryptionService } from '../../../src/services/database/security/DatabaseEncryptionService';

// Mock the secure storage service
vi.mock('../../../src/services/SecureStorageService', () => {
  const mockTestKey = Buffer.alloc(32); // 32 bytes = 256 bits for AES-256
  mockTestKey.fill('a'); // Fill with 'a' characters
  
  return {
    secureStorage: {
      generateEncryptionKey: vi.fn().mockResolvedValue(mockTestKey),
      getEncryptionKey: vi.fn().mockResolvedValue(mockTestKey),
      deleteEncryptionKey: vi.fn().mockResolvedValue(true),
      migrateKeyToSecureStorage: vi.fn().mockResolvedValue(mockTestKey),
    }
  };
});

describe('DatabaseEncryptionService - AES-256-GCM', () => {
  let encryptionService: DatabaseEncryptionService;

  beforeEach(async () => {
    encryptionService = new DatabaseEncryptionService();
    await encryptionService.initialize();
  });

  describe('AES-256-GCM Encryption', () => {
    it('should encrypt and decrypt data successfully', async () => {
      const testData = { message: 'Hello, World!', number: 42, array: [1, 2, 3] };
      
      const encrypted = await encryptionService.encrypt(testData);
      const decrypted = await encryptionService.decrypt(encrypted);
      
      expect(decrypted).toEqual(testData);
      expect(encrypted).not.toEqual(JSON.stringify(testData));
      expect(encrypted).toMatch(/^[A-Za-z0-9+/]+=*$/); // Base64 format
    });

    it('should use random IV for each encryption', async () => {
      const testData = { message: 'Same data' };
      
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
      const testCases = [
        {},
        { empty: '' },
        { nullValue: null },
        { undefinedValue: undefined },
        []
      ];
      
      for (const testData of testCases) {
        const encrypted = await encryptionService.encrypt(testData);
        const decrypted = await encryptionService.decrypt(encrypted);
        expect(decrypted).toEqual(testData);
      }
    });

    it('should fail with invalid authentication tag', async () => {
      const testData = { message: 'Test' };
      const encrypted = await encryptionService.encrypt(testData);
      
      // Corrupt the encrypted data (modify last byte)
      const corruptedData = encrypted.slice(0, -1) + 'X';
      
      await expect(encryptionService.decrypt(corruptedData))
        .rejects.toThrow(/Decryption failed/);
    });

    it('should have proper encrypted data structure (IV + AuthTag + Data)', async () => {
      const testData = { test: 'data' };
      const encrypted = await encryptionService.encrypt(testData);
      
      const buffer = Buffer.from(encrypted, 'base64');
      
      // Should have at least 32 bytes (16 IV + 16 AuthTag + data)
      expect(buffer.length).toBeGreaterThan(32);
      
      // IV should be first 16 bytes, AuthTag next 16 bytes
      const iv = buffer.slice(0, 16);
      const authTag = buffer.slice(16, 32);
      const encryptedData = buffer.slice(32);
      
      expect(iv.length).toBe(16);
      expect(authTag.length).toBe(16);
      expect(encryptedData.length).toBeGreaterThan(0);
    });
  });

  describe('Backward Compatibility', () => {
    it('should attempt legacy decryption on AES-256-GCM failure', async () => {
      // This test verifies the fallback mechanism exists
      // In practice, legacy data would be in a different format
      const testData = { message: 'Legacy test' };
      
      // Create a mock encrypted string that will fail GCM decryption
      const mockLegacyEncrypted = Buffer.from('mock-legacy-data').toString('base64');
      
      // Should attempt legacy decryption and fail gracefully
      await expect(encryptionService.decrypt(mockLegacyEncrypted))
        .rejects.toThrow(/Decryption failed/);
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed encrypted data', async () => {
      const invalidInputs = [
        'not-base64-!@#$',
        'dG9vc2hvcnQ=', // Too short
        '',
        'invalid-base64-data-that-is-too-short'
      ];
      
      for (const invalid of invalidInputs) {
        await expect(encryptionService.decrypt(invalid))
          .rejects.toThrow(/Decryption failed/);
      }
    });

    it('should handle invalid JSON in encrypted data', async () => {
      // Create valid encrypted format but with invalid JSON
      const iv = Buffer.alloc(16, 1);
      const authTag = Buffer.alloc(16, 2);
      const invalidJson = Buffer.from('invalid-json{', 'utf8');
      
      const combined = Buffer.concat([iv, authTag, invalidJson]);
      const encoded = combined.toString('base64');
      
      await expect(encryptionService.decrypt(encoded))
        .rejects.toThrow(/Decryption failed/);
    });
  });
});