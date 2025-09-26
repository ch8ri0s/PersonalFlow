import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import * as crypto from 'crypto';
import { SecurityService } from '../../../src/services/SecurityService';
import { ServiceResultBuilder } from '../../../src/types/services';

// Mock crypto module for controlled testing
vi.mock('crypto', async () => {
  const actual = await vi.importActual<typeof crypto>('crypto');
  return {
    ...actual,
    randomBytes: vi.fn((size: number) => Buffer.alloc(size, 0x01)),
    createCipheriv: vi.fn(),
    createDecipheriv: vi.fn(),
  };
});

describe('SecurityService', () => {
  let securityService: SecurityService;
  let mockDatabase: any;

  beforeEach(() => {
    mockDatabase = {
      prepare: vi.fn().mockReturnValue({
        get: vi.fn(),
        run: vi.fn(),
        all: vi.fn().mockReturnValue([]),
      }),
      run: vi.fn(),
    };
    securityService = new SecurityService(mockDatabase);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Encryption Operations', () => {
    it('should encrypt and decrypt data with AES-256-GCM', async () => {
      const testData = 'sensitive-information';
      const testKey = await securityService['getMasterKey']();

      const encryptResult = await securityService.encrypt(testData);
      expect(encryptResult.success).toBe(true);
      expect(encryptResult.data).toHaveProperty('ciphertext');
      expect(encryptResult.data).toHaveProperty('iv');
      expect(encryptResult.data).toHaveProperty('authTag');

      if (encryptResult.data) {
        const decryptResult = await securityService.decrypt(encryptResult.data);
        expect(decryptResult.success).toBe(true);
        expect(decryptResult.data).toBe(testData);
      }
    });

    it('should handle encryption key rotation', async () => {
      const testData = 'data-to-rotate';

      // Encrypt with current key
      const encryptResult = await securityService.encrypt(testData);
      expect(encryptResult.success).toBe(true);

      // Rotate keys
      const rotateResult = await securityService.rotateEncryptionKeys();
      expect(rotateResult.success).toBe(true);

      // Should still decrypt old data
      if (encryptResult.data) {
        const decryptResult = await securityService.decrypt(encryptResult.data);
        expect(decryptResult.success).toBe(true);
        expect(decryptResult.data).toBe(testData);
      }
    });

    it('should reject tampered ciphertext via auth tags', async () => {
      const testData = 'secure-data';
      const encryptResult = await securityService.encrypt(testData);

      expect(encryptResult.success).toBe(true);

      if (encryptResult.data) {
        // Tamper with the ciphertext
        const tamperedData = {
          ...encryptResult.data,
          ciphertext: Buffer.from('tampered').toString('hex'),
        };

        const decryptResult = await securityService.decrypt(tamperedData);
        expect(decryptResult.success).toBe(false);
        expect(decryptResult.error).toContain('Authentication failed');
      }
    });

    it('should generate cryptographically secure IVs', async () => {
      const iv1 = await securityService['generateIV']();
      const iv2 = await securityService['generateIV']();

      expect(iv1).toBeInstanceOf(Buffer);
      expect(iv2).toBeInstanceOf(Buffer);
      expect(iv1.length).toBe(16); // AES block size
      expect(iv2.length).toBe(16);
      expect(iv1.equals(iv2)).toBe(false); // Should be unique
    });
  });

  describe('Password Security', () => {
    it('should hash passwords with Argon2id parameters', async () => {
      const password = 'SecurePassword123!';

      const hashResult = await securityService.hashPassword(password);
      expect(hashResult.success).toBe(true);
      expect(hashResult.data).toBeDefined();
      expect(hashResult.data).toContain('argon2id');
      expect(hashResult.data).not.toContain(password);
    });

    it('should verify passwords with timing-safe comparison', async () => {
      const password = 'MySecurePassword456!';
      const hashResult = await securityService.hashPassword(password);

      expect(hashResult.success).toBe(true);

      if (hashResult.data) {
        const verifyResult = await securityService.verifyPassword(
          password,
          hashResult.data
        );
        expect(verifyResult.success).toBe(true);
        expect(verifyResult.data).toBe(true);

        // Wrong password should fail
        const wrongResult = await securityService.verifyPassword(
          'WrongPassword',
          hashResult.data
        );
        expect(wrongResult.success).toBe(true);
        expect(wrongResult.data).toBe(false);
      }
    });

    it('should reject weak passwords based on complexity rules', async () => {
      const weakPasswords = [
        'password',
        '12345678',
        'qwerty',
        'abc123',
        'short',
      ];

      for (const weak of weakPasswords) {
        const result = await securityService.validatePasswordStrength(weak);
        expect(result.success).toBe(true);
        expect(result.data?.isValid).toBe(false);
        expect(result.data?.errors).toBeDefined();
        expect(result.data?.errors.length).toBeGreaterThan(0);
      }
    });

    it('should handle hash algorithm migration', async () => {
      // Simulate an old bcrypt hash
      const oldHash = '$2b$10$N9qo8uLOickgx2ZMRZoMye';
      const password = 'TestPassword789!';

      const needsMigration = await securityService.needsHashMigration(oldHash);
      expect(needsMigration.success).toBe(true);
      expect(needsMigration.data).toBe(true);

      // New Argon2id hash should not need migration
      const newHashResult = await securityService.hashPassword(password);
      if (newHashResult.data) {
        const migrationCheck = await securityService.needsHashMigration(
          newHashResult.data
        );
        expect(migrationCheck.success).toBe(true);
        expect(migrationCheck.data).toBe(false);
      }
    });
  });

  describe('Session Management', () => {
    it('should create cryptographically secure session tokens', async () => {
      const userId = 'user-123';

      const tokenResult = await securityService.createSessionToken(userId);
      expect(tokenResult.success).toBe(true);
      expect(tokenResult.data).toBeDefined();
      expect(tokenResult.data?.token).toBeDefined();
      expect(tokenResult.data?.token.length).toBeGreaterThanOrEqual(32);
      expect(tokenResult.data?.expiresAt).toBeDefined();
    });

    it('should validate session tokens with SHA-256 hashing', async () => {
      const userId = 'user-456';
      const createResult = await securityService.createSessionToken(userId);

      expect(createResult.success).toBe(true);

      if (createResult.data) {
        const validateResult = await securityService.validateSessionToken(
          createResult.data.token
        );
        expect(validateResult.success).toBe(true);
        expect(validateResult.data?.valid).toBe(true);
        expect(validateResult.data?.userId).toBe(userId);
      }
    });

    it('should handle session expiration and cleanup', async () => {
      const userId = 'user-789';
      // Create expired session
      const expiredSession = await securityService.createSessionToken(
        userId,
        -1
      ); // Expired 1 hour ago

      if (expiredSession.data) {
        const validateResult = await securityService.validateSessionToken(
          expiredSession.data.token
        );
        expect(validateResult.success).toBe(true);
        expect(validateResult.data?.valid).toBe(false);
        expect(validateResult.data?.reason).toContain('expired');
      }

      // Cleanup expired sessions
      const cleanupResult = await securityService.cleanupExpiredSessions();
      expect(cleanupResult.success).toBe(true);
    });

    it('should prevent session fixation attacks', async () => {
      const userId = 'user-fix';
      const sessionResult = await securityService.createSessionToken(userId);

      expect(sessionResult.success).toBe(true);

      if (sessionResult.data) {
        // Attempt to reuse token for different user
        const hijackAttempt = await securityService.assignSessionToUser(
          sessionResult.data.token,
          'attacker-id'
        );
        expect(hijackAttempt.success).toBe(false);
        expect(hijackAttempt.error).toContain('Session already assigned');

        // Regenerate session for same user should work
        const regenerateResult = await securityService.regenerateSessionToken(
          sessionResult.data.token
        );
        expect(regenerateResult.success).toBe(true);
        expect(regenerateResult.data?.token).not.toBe(sessionResult.data.token);
      }
    });
  });

  describe('Attack Prevention', () => {
    it('should sanitize input to prevent XSS', async () => {
      const maliciousInputs = [
        '<script>alert("XSS")</script>',
        'javascript:alert(1)',
        '<img src=x onerror=alert(1)>',
        '<svg onload=alert(1)>',
        '"><script>alert(String.fromCharCode(88,83,83))</script>',
      ];

      for (const input of maliciousInputs) {
        const sanitized = await securityService.sanitizeInput(input);
        expect(sanitized.success).toBe(true);
        expect(sanitized.data).not.toContain('<script>');
        expect(sanitized.data).not.toContain('javascript:');
        expect(sanitized.data).not.toContain('onerror=');
        expect(sanitized.data).not.toContain('onload=');
      }
    });

    it('should prevent SQL injection in dynamic queries', async () => {
      const injectionAttempts = [
        "'; DROP TABLE users; --",
        "1' OR '1'='1",
        "admin'--",
        "1' UNION SELECT * FROM users--",
      ];

      for (const attempt of injectionAttempts) {
        const validated = await securityService.validateSQLInput(attempt);
        expect(validated.success).toBe(true);
        expect(validated.data?.isSafe).toBe(false);
        expect(validated.data?.sanitized).not.toContain('DROP');
        expect(validated.data?.sanitized).not.toContain('UNION');
        expect(validated.data?.sanitized).not.toContain('--');
      }
    });

    it('should enforce rate limiting on failed login attempts', async () => {
      const ipAddress = '192.168.1.100';
      const maxAttempts = 5;

      // Simulate failed attempts
      for (let i = 0; i < maxAttempts; i++) {
        const result = await securityService.recordFailedLogin(ipAddress);
        expect(result.success).toBe(true);
        expect(result.data?.attempts).toBe(i + 1);
      }

      // Next attempt should be blocked
      const blockedResult = await securityService.checkRateLimit(ipAddress);
      expect(blockedResult.success).toBe(true);
      expect(blockedResult.data?.blocked).toBe(true);
      expect(blockedResult.data?.retryAfter).toBeDefined();
    });

    it('should implement account lockout after max failures', async () => {
      const accountId = 'account-123';
      const maxFailures = 3;

      // Record failures
      for (let i = 0; i < maxFailures; i++) {
        await securityService.recordAccountFailure(accountId);
      }

      // Check lockout status
      const lockoutResult =
        await securityService.checkAccountLockout(accountId);
      expect(lockoutResult.success).toBe(true);
      expect(lockoutResult.data?.locked).toBe(true);
      expect(lockoutResult.data?.unlockAt).toBeDefined();

      // Unlock account
      const unlockResult = await securityService.unlockAccount(accountId);
      expect(unlockResult.success).toBe(true);

      // Should be unlocked now
      const checkAgain = await securityService.checkAccountLockout(accountId);
      expect(checkAgain.success).toBe(true);
      expect(checkAgain.data?.locked).toBe(false);
    });
  });

  describe('Key Management', () => {
    it('should securely store and retrieve encryption keys', async () => {
      const keyName = 'test-key';
      const keyData = Buffer.from('secret-key-material');

      const storeResult = await securityService.storeKey(keyName, keyData);
      expect(storeResult.success).toBe(true);

      const retrieveResult = await securityService.retrieveKey(keyName);
      expect(retrieveResult.success).toBe(true);
      expect(retrieveResult.data).toEqual(keyData);
    });

    it('should handle key derivation with PBKDF2', async () => {
      const password = 'MasterPassword';
      const salt = await securityService['generateSalt']();

      const key1 = await securityService.deriveKey(password, salt);
      const key2 = await securityService.deriveKey(password, salt);

      expect(key1.success).toBe(true);
      expect(key2.success).toBe(true);
      expect(key1.data).toEqual(key2.data); // Same input = same output

      // Different salt should produce different key
      const salt2 = await securityService['generateSalt']();
      const key3 = await securityService.deriveKey(password, salt2);
      expect(key3.data).not.toEqual(key1.data);
    });
  });

  describe('Audit Logging', () => {
    it('should log security events without exposing sensitive data', async () => {
      const sensitiveData = {
        password: 'SecretPassword123',
        ssn: '123-45-6789',
        creditCard: '4111-1111-1111-1111',
      };

      const logResult = await securityService.logSecurityEvent(
        'login_attempt',
        sensitiveData
      );
      expect(logResult.success).toBe(true);

      // Verify logged data doesn't contain sensitive info
      const logEntry = logResult.data;
      expect(JSON.stringify(logEntry)).not.toContain('SecretPassword123');
      expect(JSON.stringify(logEntry)).not.toContain('123-45-6789');
      expect(JSON.stringify(logEntry)).not.toContain('4111-1111-1111-1111');
    });
  });

  describe('HMAC Operations', () => {
    it('should generate and verify HMAC signatures', async () => {
      const message = 'Important message';
      const key = Buffer.from('hmac-secret-key');

      const signResult = await securityService.generateHMAC(message, key);
      expect(signResult.success).toBe(true);

      if (signResult.data) {
        const verifyResult = await securityService.verifyHMAC(
          message,
          signResult.data,
          key
        );
        expect(verifyResult.success).toBe(true);
        expect(verifyResult.data).toBe(true);

        // Modified message should fail
        const tamperedResult = await securityService.verifyHMAC(
          'Tampered message',
          signResult.data,
          key
        );
        expect(tamperedResult.success).toBe(true);
        expect(tamperedResult.data).toBe(false);
      }
    });
  });
});
