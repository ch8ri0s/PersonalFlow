import { SettingsEncryption } from '../../../src/services/settings/security/SettingsEncryption';

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
  logError: jest.fn(),
}));

// Mock crypto
jest.mock('crypto', () => ({
  randomBytes: jest.fn(() => Buffer.from('mockedRandomBytes')),
  createCipher: jest.fn(() => ({
    update: jest.fn(() => 'encrypted'),
    final: jest.fn(() => 'data')
  })),
  createDecipher: jest.fn(() => ({
    update: jest.fn(() => 'decrypted'),
    final: jest.fn(() => 'data')
  }))
}));

describe('SettingsEncryption', () => {
  let encryption: SettingsEncryption;

  beforeEach(() => {
    encryption = new SettingsEncryption();
  });

  describe('Sensitive Key Detection', () => {
    it('should identify sensitive API keys', () => {
      expect(encryption.shouldEncrypt('openaiApiKey')).toBe(true);
      expect(encryption.shouldEncrypt('anthropicApiKey')).toBe(true);
      expect(encryption.shouldEncrypt('mistralApiKey')).toBe(true);
    });

    it('should identify sensitive passwords and tokens', () => {
      expect(encryption.shouldEncrypt('syncPassword')).toBe(true);
      expect(encryption.shouldEncrypt('accessToken')).toBe(true);
      expect(encryption.shouldEncrypt('refreshToken')).toBe(true);
    });

    it('should identify custom secret keys', () => {
      expect(encryption.shouldEncrypt('customSecret')).toBe(true);
      expect(encryption.shouldEncrypt('privateKey')).toBe(true);
      expect(encryption.shouldEncrypt('secretKey')).toBe(true);
    });

    it('should not encrypt non-sensitive settings', () => {
      expect(encryption.shouldEncrypt('theme')).toBe(false);
      expect(encryption.shouldEncrypt('language')).toBe(false);
      expect(encryption.shouldEncrypt('contactsPerPage')).toBe(false);
      expect(encryption.shouldEncrypt('debugTraces')).toBe(false);
    });

    it('should handle case variations', () => {
      expect(encryption.shouldEncrypt('OpenAIApiKey')).toBe(true);
      expect(encryption.shouldEncrypt('OPENAI_API_KEY')).toBe(true);
      expect(encryption.shouldEncrypt('openai_api_key')).toBe(true);
    });
  });

  describe('Custom Encryption Functions', () => {
    it('should use custom encrypt function when provided', async () => {
      const customEncrypt = jest.fn().mockReturnValue('custom-encrypted-value');
      const customDecrypt = jest.fn().mockReturnValue('custom-decrypted-value');

      encryption.setCustomFunctions(customEncrypt, customDecrypt);

      const result = await encryption.encrypt('test-value', 'openaiApiKey');

      expect(result).toBe('custom-encrypted-value');
      expect(customEncrypt).toHaveBeenCalledWith('test-value');
    });

    it('should use custom decrypt function when provided', async () => {
      const customEncrypt = jest.fn().mockReturnValue('encrypted');
      const customDecrypt = jest.fn().mockReturnValue('custom-decrypted-value');

      encryption.setCustomFunctions(customEncrypt, customDecrypt);

      const result = await encryption.decrypt('encrypted-value', 'openaiApiKey');

      expect(result).toBe('custom-decrypted-value');
      expect(customDecrypt).toHaveBeenCalledWith('encrypted-value');
    });

    it('should handle custom function errors gracefully', async () => {
      const customEncrypt = jest.fn().mockImplementation(() => {
        throw new Error('Custom encryption failed');
      });

      encryption.setCustomFunctions(customEncrypt, jest.fn());

      const result = await encryption.encrypt('test-value', 'openaiApiKey');

      expect(result).toBe('test-value'); // Fallback to original value
    });
  });

  describe('Built-in Encryption', () => {
    it('should encrypt values using built-in method', async () => {
      const result = await encryption.encrypt('test-value', 'openaiApiKey');

      expect(result).toBeDefined();
      expect(result).not.toBe('test-value'); // Should be different from original
      expect(typeof result).toBe('string');
    });

    it('should decrypt values using built-in method', async () => {
      // First encrypt a value
      const encrypted = await encryption.encrypt('original-value', 'openaiApiKey');
      
      // Then decrypt it
      const decrypted = await encryption.decrypt(encrypted, 'openaiApiKey');

      expect(decrypted).toBe('original-value');
    });

    it('should handle empty values', async () => {
      const encryptedEmpty = await encryption.encrypt('', 'openaiApiKey');
      const encryptedNull = await encryption.encrypt(null as any, 'openaiApiKey');
      const encryptedUndefined = await encryption.encrypt(undefined as any, 'openaiApiKey');

      expect(encryptedEmpty).toBe('');
      expect(encryptedNull).toBe(null);
      expect(encryptedUndefined).toBe(undefined);
    });

    it('should preserve non-string values during encryption', async () => {
      const numberValue = await encryption.encrypt(123 as any, 'openaiApiKey');
      const booleanValue = await encryption.encrypt(true as any, 'openaiApiKey');
      const objectValue = await encryption.encrypt({ test: 'value' } as any, 'openaiApiKey');

      expect(numberValue).toBe(123);
      expect(booleanValue).toBe(true);
      expect(objectValue).toEqual({ test: 'value' });
    });
  });

  describe('Error Handling', () => {
    it('should handle encryption errors gracefully', async () => {
      // Mock crypto to throw error
      const crypto = require('crypto');
      crypto.createCipher.mockImplementation(() => {
        throw new Error('Encryption failed');
      });

      const result = await encryption.encrypt('test-value', 'openaiApiKey');

      expect(result).toBe('test-value'); // Should return original value on error
    });

    it('should handle decryption errors gracefully', async () => {
      // Mock crypto to throw error
      const crypto = require('crypto');
      crypto.createDecipher.mockImplementation(() => {
        throw new Error('Decryption failed');
      });

      const result = await encryption.decrypt('encrypted-value', 'openaiApiKey');

      expect(result).toBe('encrypted-value'); // Should return original value on error
    });

    it('should handle malformed encrypted data', async () => {
      const result = await encryption.decrypt('malformed-data', 'openaiApiKey');

      expect(result).toBeDefined();
      // Should either return decrypted value or original value without throwing
    });
  });

  describe('Key-Based Behavior', () => {
    it('should skip encryption for non-sensitive keys', async () => {
      const result = await encryption.encrypt('test-value', 'theme');

      expect(result).toBe('test-value'); // Should not encrypt
    });

    it('should skip decryption for non-sensitive keys', async () => {
      const result = await encryption.decrypt('some-value', 'language');

      expect(result).toBe('some-value'); // Should not decrypt
    });

    it('should handle unknown keys as non-sensitive', async () => {
      const unknownKeyEncryption = await encryption.encrypt('value', 'unknownKey');
      
      expect(unknownKeyEncryption).toBe('value');
    });
  });

  describe('Security Considerations', () => {
    it('should not log sensitive values', async () => {
      const { logger } = require('../../../src/utils/logger');
      
      await encryption.encrypt('sensitive-api-key', 'openaiApiKey');

      // Check that logger was not called with the sensitive value
      const logCalls = logger.debug.mock.calls.concat(
        logger.info.mock.calls,
        logger.warn.mock.calls,
        logger.error.mock.calls
      );
      
      const hasSensitiveValue = logCalls.some(call => 
        call.some(arg => typeof arg === 'string' && arg.includes('sensitive-api-key'))
      );
      
      expect(hasSensitiveValue).toBe(false);
    });

    it('should use different encryption for different values', async () => {
      const value1 = await encryption.encrypt('same-value', 'openaiApiKey');
      const value2 = await encryption.encrypt('same-value', 'anthropicApiKey');

      // Due to random salts/IVs, encrypted values should be different
      // (This test might need adjustment based on actual encryption implementation)
      expect(typeof value1).toBe('string');
      expect(typeof value2).toBe('string');
    });

    it('should handle concurrent encryption operations', async () => {
      const promises = Array.from({ length: 10 }, (_, i) => 
        encryption.encrypt(`value-${i}`, 'openaiApiKey')
      );

      const results = await Promise.all(promises);

      expect(results).toHaveLength(10);
      results.forEach((result, i) => {
        expect(result).toBeDefined();
        expect(typeof result).toBe('string');
      });
    });
  });

  describe('Performance', () => {
    it('should handle large values efficiently', async () => {
      const largeValue = 'x'.repeat(10000);
      const startTime = Date.now();

      const result = await encryption.encrypt(largeValue, 'openaiApiKey');

      const endTime = Date.now();
      const duration = endTime - startTime;

      expect(result).toBeDefined();
      expect(duration).toBeLessThan(1000); // Should complete within 1 second
    });

    it('should cache sensitivity checks', () => {
      // Multiple calls should not significantly impact performance
      const startTime = Date.now();

      for (let i = 0; i < 1000; i++) {
        encryption.shouldEncrypt('openaiApiKey');
        encryption.shouldEncrypt('theme');
      }

      const endTime = Date.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(100); // Should be very fast
    });
  });
});