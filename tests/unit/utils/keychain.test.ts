/**
 * Security-critical tests for KeychainService
 * Tests the Electron safeStorage-based credential storage system
 *
 * Architecture: safeStorage encrypts the entire credential store file.
 * Individual credentials are base64-encoded within the encrypted store.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock electron modules before importing keychain
vi.mock('electron', () => {
  let encryptionAvailable = true;
  return {
    safeStorage: {
      isEncryptionAvailable: vi.fn(() => encryptionAvailable),
      encryptString: vi.fn((plaintext: string) =>
        Buffer.from(`enc:${plaintext}`)
      ),
      decryptString: vi.fn((buffer: Buffer) => {
        const str = buffer.toString('utf-8');
        if (str.startsWith('enc:')) return str.slice(4);
        return str;
      }),
      getSelectedStorageBackend: vi.fn(() => 'mock-backend'),
      // Helper for tests to toggle encryption availability
      __setEncryptionAvailable: (val: boolean) => {
        encryptionAvailable = val;
      },
    },
    app: {
      getPath: vi.fn(() => '/tmp/test-personalflow'),
    },
  };
});

// Mock fs/promises
const mockFs: Record<string, string> = {};
vi.mock('fs/promises', () => ({
  access: vi.fn(async (path: string) => {
    if (mockFs[path] !== undefined) return;
    throw new Error('ENOENT');
  }),
  readFile: vi.fn(async (path: string) => {
    if (mockFs[path] !== undefined) return mockFs[path];
    throw new Error('ENOENT');
  }),
  writeFile: vi.fn(async (path: string, content: string) => {
    mockFs[path] = content;
  }),
}));

import keychain from '../../../src/utils/keychain';
import { safeStorage } from 'electron';

describe('KeychainService safeStorage Tests', () => {
  const testService = 'PersonalFlow-Gmail';
  const testAccount = 'user@example.com';
  const testPassword = 'secure-oauth-token-123';

  beforeEach(() => {
    vi.clearAllMocks();
    // Clear the mock filesystem
    for (const key of Object.keys(mockFs)) {
      delete mockFs[key];
    }
    // Reset storeCache by accessing private member
    (keychain as any).storeCache = null;
  });

  describe('Password Storage', () => {
    it('should store password in encrypted store', async () => {
      await keychain.setPassword(testService, testAccount, testPassword);

      // safeStorage encrypts the whole store JSON, which contains the password
      // base64-encoded under the `{service}:{account}` key.
      expect(safeStorage.encryptString).toHaveBeenCalledTimes(1);
      const encryptArg = (safeStorage.encryptString as ReturnType<typeof vi.fn>)
        .mock.calls[0][0] as string;
      expect(typeof encryptArg).toBe('string');
      const parsed = JSON.parse(encryptArg);
      const entry = parsed[`${testService}:${testAccount}`];
      expect(entry).toBeDefined();
      expect(Buffer.from(entry.data, 'base64').toString('utf-8')).toBe(
        testPassword
      );

      // Verify the store file was written
      const storeFile = Object.values(mockFs)[0];
      expect(storeFile).toBeDefined();
    });

    it('should throw error if safeStorage encryption fails', async () => {
      vi.mocked(safeStorage.encryptString).mockImplementationOnce(() => {
        throw new Error('Encryption failed');
      });

      await expect(
        keychain.setPassword(testService, testAccount, testPassword)
      ).rejects.toThrow('Failed to save password to keychain');
    });

    it('should handle empty password', async () => {
      await keychain.setPassword(testService, testAccount, '');

      // Should still write the store, and the written blob must include the
      // account name key even though the password value is empty.
      expect(safeStorage.encryptString).toHaveBeenCalledTimes(1);
      const encryptArg = (safeStorage.encryptString as ReturnType<typeof vi.fn>)
        .mock.calls[0][0] as string;
      expect(encryptArg).toContain(testAccount);
    });

    it('should handle special characters in password', async () => {
      const specialPassword = 'p@ssw0rd!#$%^&*(){}[]|<>?,./~`';

      await keychain.setPassword(testService, testAccount, specialPassword);
      const result = await keychain.getPassword(testService, testAccount);

      expect(result).toBe(specialPassword);
    });

    it('should handle very long passwords (OAuth tokens)', async () => {
      const longToken = 'a'.repeat(5000);

      await keychain.setPassword(testService, testAccount, longToken);
      const result = await keychain.getPassword(testService, testAccount);

      expect(result).toBe(longToken);
    });
  });

  describe('Password Retrieval', () => {
    it('should retrieve password from encrypted store', async () => {
      await keychain.setPassword(testService, testAccount, testPassword);
      const result = await keychain.getPassword(testService, testAccount);

      expect(result).toBe(testPassword);
    });

    it('should return null if password not found', async () => {
      const result = await keychain.getPassword(testService, 'nonexistent');

      expect(result).toBeNull();
    });

    it('should return null on store load errors', async () => {
      vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValueOnce(false);
      (keychain as any).storeCache = null;

      const result = await keychain.getPassword(testService, testAccount);

      expect(result).toBeNull();
    });

    it('should handle multiple accounts for same service', async () => {
      const account1 = 'user1@example.com';
      const account2 = 'user2@example.com';
      const password1 = 'token1';
      const password2 = 'token2';

      await keychain.setPassword(testService, account1, password1);
      await keychain.setPassword(testService, account2, password2);

      const result1 = await keychain.getPassword(testService, account1);
      const result2 = await keychain.getPassword(testService, account2);

      expect(result1).toBe(password1);
      expect(result2).toBe(password2);
    });
  });

  describe('Password Deletion', () => {
    it('should delete password from store', async () => {
      await keychain.setPassword(testService, testAccount, testPassword);
      const result = await keychain.deletePassword(testService, testAccount);

      expect(result).toBe(true);

      const afterDelete = await keychain.getPassword(testService, testAccount);
      expect(afterDelete).toBeNull();
    });

    it('should return false if password not found', async () => {
      const result = await keychain.deletePassword(testService, 'nonexistent');
      expect(result).toBe(false);
    });

    it('should return false on deletion errors', async () => {
      vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValueOnce(false);
      (keychain as any).storeCache = null;

      const result = await keychain.deletePassword(testService, testAccount);
      expect(result).toBe(false);
    });
  });

  describe('Input Validation & Security', () => {
    it('should handle path traversal attempts in service name', async () => {
      const maliciousService = '../../../etc/passwd';

      await keychain.setPassword(maliciousService, testAccount, testPassword);
      const result = await keychain.getPassword(maliciousService, testAccount);

      // Store uses composite key "service:account", no filesystem path injection
      expect(result).toBe(testPassword);
    });

    it('should handle Unicode characters in account names', async () => {
      const unicodeAccount = '用户@example.com';

      await keychain.setPassword(testService, unicodeAccount, testPassword);
      const result = await keychain.getPassword(testService, unicodeAccount);

      expect(result).toBe(testPassword);
    });

    it('should handle empty service name', async () => {
      await keychain.setPassword('', testAccount, testPassword);
      const result = await keychain.getPassword('', testAccount);

      expect(result).toBe(testPassword);
    });

    it('should handle empty account name', async () => {
      await keychain.setPassword(testService, '', testPassword);
      const result = await keychain.getPassword(testService, '');

      expect(result).toBe(testPassword);
    });
  });

  describe('Data Sanitization in Logs', () => {
    it('should not expose full account names (first 3 chars + ***)', async () => {
      const longAccount = 'user@example.com';
      // Spy on logger.info calls made during getPassword/setPassword.
      const { logger } = await import('../../../src/utils/logger');
      const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {});
      const debugSpy = vi.spyOn(logger, 'debug').mockImplementation(() => {});

      await keychain.setPassword(testService, longAccount, testPassword);
      await keychain.getPassword(testService, longAccount);

      // Collect every logged `account` value from both spies. The sanitizer
      // produces `use***` (first 3 chars + '***') and must never log the raw
      // account. '[REDACTED]' is also acceptable for not-found paths.
      const calls = [...infoSpy.mock.calls, ...debugSpy.mock.calls];
      const accountValues = calls
        .map((args) => args[1])
        .filter(
          (ctx): ctx is { account?: string } =>
            ctx != null && typeof ctx === 'object'
        )
        .map((ctx) => ctx.account)
        .filter((v): v is string => typeof v === 'string');

      expect(accountValues.length).toBeGreaterThan(0);
      for (const value of accountValues) {
        expect(value).not.toBe(longAccount);
        expect(value).not.toContain('@example.com');
        // Either the standard sanitized form, or explicit REDACTED token.
        expect(value === '[REDACTED]' || value === 'use***').toBe(true);
      }

      infoSpy.mockRestore();
      debugSpy.mockRestore();
    });
  });

  describe('Cross-platform Compatibility', () => {
    it('should work on macOS (Keychain)', async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'darwin' });

      await keychain.setPassword(testService, testAccount, testPassword);
      expect(safeStorage.encryptString).toHaveBeenCalledTimes(1);

      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('should work on Windows (DPAPI)', async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'win32' });

      await keychain.setPassword(testService, testAccount, testPassword);
      expect(safeStorage.encryptString).toHaveBeenCalledTimes(1);

      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('should work on Linux (Secret Service)', async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'linux' });

      await keychain.setPassword(testService, testAccount, testPassword);
      expect(safeStorage.encryptString).toHaveBeenCalledTimes(1);

      Object.defineProperty(process, 'platform', { value: originalPlatform });
    });
  });

  describe('Integration Patterns (Gmail OAuth)', () => {
    it('should store Gmail OAuth tokens', async () => {
      const service = 'PersonalFlow-Gmail';
      const account = 'user@gmail.com';
      const token = JSON.stringify({
        access_token: 'ya29.a0...',
        refresh_token: '1//0g...',
        expires_at: '2025-12-31T23:59:59Z',
      });

      await keychain.setPassword(service, account, token);
      const result = await keychain.getPassword(service, account);

      expect(result).toBe(token);
    });

    it('should retrieve and parse Gmail OAuth tokens', async () => {
      const service = 'PersonalFlow-Gmail';
      const account = 'user@gmail.com';
      const tokenData = {
        access_token: 'ya29.a0...',
        refresh_token: '1//0g...',
        expires_at: '2025-12-31T23:59:59Z',
      };
      const tokenString = JSON.stringify(tokenData);

      await keychain.setPassword(service, account, tokenString);
      const result = await keychain.getPassword(service, account);

      expect(result).toBe(tokenString);
      const parsed = JSON.parse(result!);
      expect(parsed).toEqual(tokenData);
    });

    it('should handle token refresh workflow', async () => {
      const service = 'PersonalFlow-Gmail';
      const account = 'user@gmail.com';
      const oldToken = JSON.stringify({ access_token: 'old-token' });
      const newToken = JSON.stringify({ access_token: 'new-token' });

      // Store old token
      await keychain.setPassword(service, account, oldToken);
      const retrieved = await keychain.getPassword(service, account);
      expect(retrieved).toBe(oldToken);

      // Update with new token
      await keychain.setPassword(service, account, newToken);
      const updatedToken = await keychain.getPassword(service, account);

      expect(updatedToken).toBe(newToken);
    });
  });

  describe('Store Caching', () => {
    it('should cache store in memory after first load', async () => {
      await keychain.setPassword(testService, testAccount, testPassword);

      // Second read should use cache (no additional decrypt call)
      const decryptCallsBefore = vi.mocked(safeStorage.decryptString).mock.calls
        .length;
      await keychain.getPassword(testService, testAccount);
      const decryptCallsAfter = vi.mocked(safeStorage.decryptString).mock.calls
        .length;

      expect(decryptCallsAfter).toBe(decryptCallsBefore);
    });
  });

  describe('Failed load does not overwrite the store', () => {
    const storePath = '/tmp/test-personalflow/credentials.enc';
    const otherAccount = 'other@example.com';

    it('refuses to save when the existing store cannot be decrypted', async () => {
      await keychain.setPassword(testService, testAccount, testPassword);
      const storeBefore = mockFs[storePath];
      vi.mocked(safeStorage.decryptString).mockImplementationOnce(() => {
        throw new Error('decrypt failed');
      });

      await expect(
        keychain.setPassword(testService, otherAccount, 'new-secret')
      ).rejects.toThrow('Failed to save password to keychain');

      expect(mockFs[storePath]).toBe(storeBefore);
      // The next load succeeds again: the first credential is still there.
      expect(await keychain.getPassword(testService, testAccount)).toBe(
        testPassword
      );
      expect(await keychain.getPassword(testService, otherAccount)).toBeNull();
    });

    it('refuses to save when encryption is unavailable', async () => {
      await keychain.setPassword(testService, testAccount, testPassword);
      const storeBefore = mockFs[storePath];
      vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValueOnce(false);

      await expect(
        keychain.setPassword(testService, otherAccount, 'new-secret')
      ).rejects.toThrow('Failed to save password to keychain');

      expect(mockFs[storePath]).toBe(storeBefore);
    });

    it('does not rewrite the store when a delete cannot load it', async () => {
      await keychain.setPassword(testService, testAccount, testPassword);
      const storeBefore = mockFs[storePath];
      vi.mocked(safeStorage.decryptString).mockImplementationOnce(() => {
        throw new Error('decrypt failed');
      });

      expect(await keychain.deletePassword(testService, testAccount)).toBe(
        false
      );

      expect(mockFs[storePath]).toBe(storeBefore);
      expect(await keychain.getPassword(testService, testAccount)).toBe(
        testPassword
      );
    });

    it('still saves when no store file exists yet', async () => {
      await keychain.setPassword(testService, testAccount, testPassword);

      expect(await keychain.getPassword(testService, testAccount)).toBe(
        testPassword
      );
    });
  });
});
