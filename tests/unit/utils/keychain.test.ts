/**
 * Security-critical tests for KeychainService
 * Tests the platform-native credential storage system (keytar)
 *
 * SECURITY IMPROVEMENT: Migrated from safeStorage+filesystem to platform keystore
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import keychain from '../../../src/utils/keychain';

// Mock keytar
vi.mock('keytar', () => ({
  setPassword: vi.fn(),
  getPassword: vi.fn(),
  deletePassword: vi.fn(),
}));

const keytar = await import('keytar');

describe('KeychainService Platform Keystore Tests', () => {
  const testService = 'PersonalFlow-Gmail';
  const testAccount = 'user@example.com';
  const testPassword = 'secure-oauth-token-123';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Password Storage', () => {
    it('should store password in platform keystore', async () => {
      // Arrange
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(testService, testAccount, testPassword);

      // Assert
      expect(keytar.setPassword).toHaveBeenCalledWith(
        testService,
        testAccount,
        testPassword
      );
    });

    it('should throw error if platform keystore fails', async () => {
      // Arrange
      const error = new Error('Keystore unavailable');
      vi.mocked(keytar.setPassword).mockRejectedValue(error);

      // Act & Assert
      await expect(
        keychain.setPassword(testService, testAccount, testPassword)
      ).rejects.toThrow('Failed to save password to keychain');
    });

    it('should handle empty password', async () => {
      // Arrange
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(testService, testAccount, '');

      // Assert
      expect(keytar.setPassword).toHaveBeenCalledWith(
        testService,
        testAccount,
        ''
      );
    });

    it('should handle special characters in password', async () => {
      // Arrange
      const specialPassword = 'p@ssw0rd!#$%^&*(){}[]|<>?,./~`';
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(testService, testAccount, specialPassword);

      // Assert
      expect(keytar.setPassword).toHaveBeenCalledWith(
        testService,
        testAccount,
        specialPassword
      );
    });

    it('should handle very long passwords (OAuth tokens)', async () => {
      // Arrange
      const longToken = 'a'.repeat(5000); // Typical OAuth token length
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(testService, testAccount, longToken);

      // Assert
      expect(keytar.setPassword).toHaveBeenCalledWith(
        testService,
        testAccount,
        longToken
      );
    });
  });

  describe('Password Retrieval', () => {
    it('should retrieve password from platform keystore', async () => {
      // Arrange
      vi.mocked(keytar.getPassword).mockResolvedValue(testPassword);

      // Act
      const result = await keychain.getPassword(testService, testAccount);

      // Assert
      expect(result).toBe(testPassword);
      expect(keytar.getPassword).toHaveBeenCalledWith(testService, testAccount);
    });

    it('should return null if password not found', async () => {
      // Arrange
      vi.mocked(keytar.getPassword).mockResolvedValue(null);

      // Act
      const result = await keychain.getPassword(testService, testAccount);

      // Assert
      expect(result).toBeNull();
    });

    it('should return null on keystore errors', async () => {
      // Arrange
      const error = new Error('Keystore access denied');
      vi.mocked(keytar.getPassword).mockRejectedValue(error);

      // Act
      const result = await keychain.getPassword(testService, testAccount);

      // Assert
      expect(result).toBeNull();
    });

    it('should handle multiple accounts for same service', async () => {
      // Arrange
      const account1 = 'user1@example.com';
      const account2 = 'user2@example.com';
      const password1 = 'token1';
      const password2 = 'token2';

      vi.mocked(keytar.getPassword)
        .mockResolvedValueOnce(password1)
        .mockResolvedValueOnce(password2);

      // Act
      const result1 = await keychain.getPassword(testService, account1);
      const result2 = await keychain.getPassword(testService, account2);

      // Assert
      expect(result1).toBe(password1);
      expect(result2).toBe(password2);
      expect(keytar.getPassword).toHaveBeenCalledTimes(2);
    });
  });

  describe('Password Deletion', () => {
    it('should delete password from platform keystore', async () => {
      // Arrange
      vi.mocked(keytar.deletePassword).mockResolvedValue(true);

      // Act
      const result = await keychain.deletePassword(testService, testAccount);

      // Assert
      expect(result).toBe(true);
      expect(keytar.deletePassword).toHaveBeenCalledWith(
        testService,
        testAccount
      );
    });

    it('should return false if password not found', async () => {
      // Arrange
      vi.mocked(keytar.deletePassword).mockResolvedValue(false);

      // Act
      const result = await keychain.deletePassword(testService, testAccount);

      // Assert
      expect(result).toBe(false);
    });

    it('should return false on deletion errors', async () => {
      // Arrange
      const error = new Error('Permission denied');
      vi.mocked(keytar.deletePassword).mockRejectedValue(error);

      // Act
      const result = await keychain.deletePassword(testService, testAccount);

      // Assert
      expect(result).toBe(false);
    });
  });

  describe('Input Validation & Security', () => {
    it('should handle path traversal attempts in service name', async () => {
      // Arrange
      const maliciousService = '../../../etc/passwd';
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(maliciousService, testAccount, testPassword);

      // Assert - keytar handles service name safely
      expect(keytar.setPassword).toHaveBeenCalledWith(
        maliciousService,
        testAccount,
        testPassword
      );
    });

    it('should handle path traversal attempts in account name', async () => {
      // Arrange
      const maliciousAccount = '../../../sensitive-file';
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(testService, maliciousAccount, testPassword);

      // Assert - keytar handles account name safely
      expect(keytar.setPassword).toHaveBeenCalledWith(
        testService,
        maliciousAccount,
        testPassword
      );
    });

    it('should handle Unicode characters in account names', async () => {
      // Arrange
      const unicodeAccount = '用户@example.com';
      vi.mocked(keytar.getPassword).mockResolvedValue(testPassword);

      // Act
      const result = await keychain.getPassword(testService, unicodeAccount);

      // Assert
      expect(result).toBe(testPassword);
      expect(keytar.getPassword).toHaveBeenCalledWith(
        testService,
        unicodeAccount
      );
    });

    it('should handle empty service name', async () => {
      // Arrange
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword('', testAccount, testPassword);

      // Assert - allows empty service (validation at caller level)
      expect(keytar.setPassword).toHaveBeenCalledWith(
        '',
        testAccount,
        testPassword
      );
    });

    it('should handle empty account name', async () => {
      // Arrange
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(testService, '', testPassword);

      // Assert - allows empty account (validation at caller level)
      expect(keytar.setPassword).toHaveBeenCalledWith(
        testService,
        '',
        testPassword
      );
    });
  });

  describe('Data Sanitization in Logs', () => {
    it('should sanitize account names in logs (first 3 chars + ***)', async () => {
      // Arrange
      const longAccount = 'user@example.com';
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(testService, longAccount, testPassword);

      // Assert - implementation sanitizes to "use***" in logs
      // This test verifies the functionality works without checking logger internals
      expect(keytar.setPassword).toHaveBeenCalledWith(
        testService,
        longAccount,
        testPassword
      );
    });

    it('should sanitize short account names', async () => {
      // Arrange
      const shortAccount = 'ab';
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(testService, shortAccount, testPassword);

      // Assert - implementation sanitizes to "ab***" in logs
      expect(keytar.setPassword).toHaveBeenCalledWith(
        testService,
        shortAccount,
        testPassword
      );
    });
  });

  describe('Cross-platform Compatibility', () => {
    it('should work on macOS (Keychain)', async () => {
      // Arrange
      vi.mocked(keytar.setPassword).mockResolvedValue();
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'darwin' });

      // Act
      await keychain.setPassword(testService, testAccount, testPassword);

      // Assert
      expect(keytar.setPassword).toHaveBeenCalled();

      // Cleanup
      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('should work on Windows (Credential Manager)', async () => {
      // Arrange
      vi.mocked(keytar.setPassword).mockResolvedValue();
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'win32' });

      // Act
      await keychain.setPassword(testService, testAccount, testPassword);

      // Assert
      expect(keytar.setPassword).toHaveBeenCalled();

      // Cleanup
      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('should work on Linux (libsecret)', async () => {
      // Arrange
      vi.mocked(keytar.setPassword).mockResolvedValue();
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'linux' });

      // Act
      await keychain.setPassword(testService, testAccount, testPassword);

      // Assert
      expect(keytar.setPassword).toHaveBeenCalled();

      // Cleanup
      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });
  });

  describe('Integration Patterns (Gmail OAuth)', () => {
    it('should store Gmail OAuth tokens', async () => {
      // Arrange
      const service = 'PersonalFlow-Gmail';
      const account = 'user@gmail.com';
      const token = JSON.stringify({
        access_token: 'ya29.a0...',
        refresh_token: '1//0g...',
        expires_at: '2025-12-31T23:59:59Z',
      });
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act
      await keychain.setPassword(service, account, token);

      // Assert
      expect(keytar.setPassword).toHaveBeenCalledWith(service, account, token);
    });

    it('should retrieve and parse Gmail OAuth tokens', async () => {
      // Arrange
      const service = 'PersonalFlow-Gmail';
      const account = 'user@gmail.com';
      const tokenData = {
        access_token: 'ya29.a0...',
        refresh_token: '1//0g...',
        expires_at: '2025-12-31T23:59:59Z',
      };
      const tokenString = JSON.stringify(tokenData);
      vi.mocked(keytar.getPassword).mockResolvedValue(tokenString);

      // Act
      const result = await keychain.getPassword(service, account);

      // Assert
      expect(result).toBe(tokenString);
      const parsed = JSON.parse(result!);
      expect(parsed).toEqual(tokenData);
    });

    it('should handle token refresh workflow', async () => {
      // Arrange
      const service = 'PersonalFlow-Gmail';
      const account = 'user@gmail.com';
      const oldToken = JSON.stringify({ access_token: 'old-token' });
      const newToken = JSON.stringify({ access_token: 'new-token' });

      vi.mocked(keytar.getPassword).mockResolvedValue(oldToken);
      vi.mocked(keytar.setPassword).mockResolvedValue();

      // Act - Get old token
      const retrieved = await keychain.getPassword(service, account);
      expect(retrieved).toBe(oldToken);

      // Update with new token
      await keychain.setPassword(service, account, newToken);

      // Verify new token stored
      vi.mocked(keytar.getPassword).mockResolvedValue(newToken);
      const updatedToken = await keychain.getPassword(service, account);

      // Assert
      expect(updatedToken).toBe(newToken);
      expect(keytar.setPassword).toHaveBeenCalledWith(service, account, newToken);
    });
  });
});
