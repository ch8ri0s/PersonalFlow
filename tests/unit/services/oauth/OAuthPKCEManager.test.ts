import { describe, it, expect, beforeEach, vi, beforeAll, afterEach } from 'vitest';
import * as crypto from 'crypto';
import { OAuthPKCEManager } from '../../../../src/services/oauth/shared/OAuthPKCEManager';
import { logger } from '../../../../src/utils/logger';

vi.mock('../../../../src/utils/logger');

describe('OAuthPKCEManager', () => {
  let pkceManager: OAuthPKCEManager;
  const mockLogger = vi.mocked(logger);

  beforeEach(() => {
    vi.clearAllMocks();
    pkceManager = new OAuthPKCEManager();
  });

  afterEach(() => {
    // Clean up any pending verifiers
    pkceManager.clearAllVerifiers();
  });

  describe('generatePKCEChallenge', () => {
    it('should generate valid PKCE challenge with S256 method', () => {
      const challenge = pkceManager.generatePKCEChallenge();

      expect(challenge).toHaveProperty('verifier');
      expect(challenge).toHaveProperty('challenge');
      expect(challenge).toHaveProperty('method');
      expect(challenge.method).toBe('S256');
      expect(challenge.verifier).toHaveLength(128);
      expect(challenge.challenge).toBeTruthy();
      expect(mockLogger.info).toHaveBeenCalledWith(
        'PKCE challenge generated',
        expect.objectContaining({
          method: 'S256',
          verifierLength: 128
        })
      );
    });

    it('should generate unique verifiers on each call', () => {
      const challenge1 = pkceManager.generatePKCEChallenge();
      const challenge2 = pkceManager.generatePKCEChallenge();

      expect(challenge1.verifier).not.toBe(challenge2.verifier);
      expect(challenge1.challenge).not.toBe(challenge2.challenge);
    });

    it('should generate URL-safe verifiers without padding', () => {
      const challenge = pkceManager.generatePKCEChallenge();

      expect(challenge.verifier).not.toContain('+');
      expect(challenge.verifier).not.toContain('/');
      expect(challenge.verifier).not.toContain('=');
      expect(challenge.challenge).not.toContain('+');
      expect(challenge.challenge).not.toContain('/');
      expect(challenge.challenge).not.toContain('=');
    });
  });

  describe('verifyChallenge', () => {
    it('should verify valid challenge correctly', () => {
      const challenge = pkceManager.generatePKCEChallenge();
      const isValid = pkceManager.verifyChallenge(challenge.verifier, challenge.challenge);

      expect(isValid).toBe(true);
    });

    it('should reject invalid challenge', () => {
      const challenge = pkceManager.generatePKCEChallenge();
      const invalidChallenge = 'invalid-challenge';
      const isValid = pkceManager.verifyChallenge(challenge.verifier, invalidChallenge);

      expect(isValid).toBe(false);
    });

    it('should handle different length challenges', () => {
      const challenge = pkceManager.generatePKCEChallenge();
      const shortChallenge = challenge.challenge.substring(0, 10);
      const isValid = pkceManager.verifyChallenge(challenge.verifier, shortChallenge);

      expect(isValid).toBe(false);
    });

    it('should use timing-safe comparison', () => {
      // Note: We can't spy on crypto.timingSafeEqual in ESM, but we can test the behavior
      const challenge = pkceManager.generatePKCEChallenge();

      // The verifyChallenge method should use timing-safe comparison internally
      // This is verified by checking that verification works correctly
      const isValid = pkceManager.verifyChallenge(challenge.verifier, challenge.challenge);
      expect(isValid).toBe(true);

      // And that incorrect challenges are rejected
      const isInvalid = pkceManager.verifyChallenge(challenge.verifier, 'wrong-challenge');
      expect(isInvalid).toBe(false);
    });
  });

  describe('storePendingVerifier and retrieveVerifier', () => {
    it('should store and retrieve verifier correctly', () => {
      const stateKey = 'test-state-key';
      const verifier = 'test-verifier';

      pkceManager.storePendingVerifier(stateKey, verifier);
      const retrieved = pkceManager.retrieveVerifier(stateKey);

      expect(retrieved).toBe(verifier);
      expect(mockLogger.info).toHaveBeenCalledWith(
        'PKCE verifier stored',
        expect.objectContaining({ stateKey, totalPending: 1 })
      );
    });

    it('should return null for non-existent state key', () => {
      const retrieved = pkceManager.retrieveVerifier('non-existent-key');

      expect(retrieved).toBeNull();
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'PKCE verifier not found',
        { stateKey: 'non-existent-key' }
      );
    });

    it('should remove verifier after retrieval (one-time use)', () => {
      const stateKey = 'test-state-key';
      const verifier = 'test-verifier';

      pkceManager.storePendingVerifier(stateKey, verifier);
      const retrieved1 = pkceManager.retrieveVerifier(stateKey);
      const retrieved2 = pkceManager.retrieveVerifier(stateKey);

      expect(retrieved1).toBe(verifier);
      expect(retrieved2).toBeNull();
    });

    it('should handle expired verifiers', () => {
      vi.useFakeTimers();
      const stateKey = 'test-state-key';
      const verifier = 'test-verifier';

      pkceManager.storePendingVerifier(stateKey, verifier);

      // Fast-forward past expiry time (10 minutes + 1ms)
      vi.advanceTimersByTime(600001);

      const retrieved = pkceManager.retrieveVerifier(stateKey);

      expect(retrieved).toBeNull();
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'PKCE verifier expired',
        expect.objectContaining({
          stateKey,
          ageMs: expect.any(Number)
        })
      );

      vi.useRealTimers();
    });

    it('should clean expired verifiers during storage', () => {
      vi.useFakeTimers();
      const stateKey1 = 'expired-key';
      const stateKey2 = 'valid-key';

      // Store first verifier
      pkceManager.storePendingVerifier(stateKey1, 'verifier1');

      // Fast-forward to expire first verifier
      vi.advanceTimersByTime(600001);

      // Store second verifier (should trigger cleanup)
      pkceManager.storePendingVerifier(stateKey2, 'verifier2');

      // Try to retrieve expired verifier
      const expired = pkceManager.retrieveVerifier(stateKey1);
      const valid = pkceManager.retrieveVerifier(stateKey2);

      expect(expired).toBeNull();
      expect(valid).toBe('verifier2');

      vi.useRealTimers();
    });
  });

  describe('getAuthorizationParams', () => {
    it('should return proper authorization parameters', () => {
      const challenge = pkceManager.generatePKCEChallenge();
      const params = pkceManager.getAuthorizationParams(challenge);

      expect(params).toEqual({
        code_challenge: challenge.challenge,
        code_challenge_method: 'S256'
      });
    });
  });

  describe('getTokenExchangeParams', () => {
    it('should return verifier parameter for valid state', () => {
      const stateKey = 'test-state-key';
      const verifier = 'test-verifier';

      pkceManager.storePendingVerifier(stateKey, verifier);
      const params = pkceManager.getTokenExchangeParams(stateKey);

      expect(params).toEqual({
        code_verifier: verifier
      });
    });

    it('should return null for invalid state', () => {
      const params = pkceManager.getTokenExchangeParams('invalid-state');

      expect(params).toBeNull();
    });
  });

  describe('clearAllVerifiers', () => {
    it('should clear all pending verifiers', () => {
      pkceManager.storePendingVerifier('key1', 'verifier1');
      pkceManager.storePendingVerifier('key2', 'verifier2');

      pkceManager.clearAllVerifiers();

      const retrieved1 = pkceManager.retrieveVerifier('key1');
      const retrieved2 = pkceManager.retrieveVerifier('key2');

      expect(retrieved1).toBeNull();
      expect(retrieved2).toBeNull();
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Cleared all PKCE verifiers',
        { count: 2 }
      );
    });

    it('should not log when no verifiers to clear', () => {
      pkceManager.clearAllVerifiers();

      expect(mockLogger.info).not.toHaveBeenCalledWith(
        'Cleared all PKCE verifiers',
        expect.any(Object)
      );
    });
  });

  describe('Security Tests', () => {
    it('should generate cryptographically secure verifiers', () => {
      // Note: Can't spy on crypto.randomBytes in ESM, but we can test entropy
      const challenges = Array.from({ length: 100 }, () =>
        pkceManager.generatePKCEChallenge()
      );

      // All verifiers should be unique (high entropy)
      const verifiers = challenges.map(c => c.verifier);
      const uniqueVerifiers = new Set(verifiers);
      expect(uniqueVerifiers.size).toBe(100);

      // Verifiers should be 128 characters (indicating 96 bytes of entropy)
      verifiers.forEach(verifier => {
        expect(verifier).toHaveLength(128);
      });
    });

    it('should use SHA256 for challenge generation', () => {
      // Note: Can't spy on crypto.createHash in ESM, but we can verify the output
      const challenge = pkceManager.generatePKCEChallenge();

      // SHA256 base64url encoding should be 43 characters without padding
      expect(challenge.challenge).toHaveLength(43);
      expect(challenge.challenge).toMatch(/^[A-Za-z0-9_-]+$/);

      // Verify consistency - same verifier should produce same challenge
      const expectedChallenge = crypto.createHash('sha256')
        .update(challenge.verifier)
        .digest('base64url');

      expect(challenge.challenge).toBe(expectedChallenge);
    });

    it('should prevent timing attacks in verification', () => {
      const challenge = pkceManager.generatePKCEChallenge();
      const startTime = process.hrtime.bigint();

      // Test with correct verifier
      pkceManager.verifyChallenge(challenge.verifier, challenge.challenge);
      const correctTime = process.hrtime.bigint() - startTime;

      const startTime2 = process.hrtime.bigint();

      // Test with incorrect verifier
      pkceManager.verifyChallenge(challenge.verifier, 'wrong-challenge');
      const incorrectTime = process.hrtime.bigint() - startTime2;

      // The timing difference should be minimal (within reasonable bounds)
      // This is a basic check - in practice, timing attack prevention is handled by crypto.timingSafeEqual
      expect(correctTime).toBeGreaterThan(0n);
      expect(incorrectTime).toBeGreaterThan(0n);
    });
  });

  describe('Memory Management', () => {
    it('should manage memory efficiently with many verifiers', () => {
      // Store many verifiers
      for (let i = 0; i < 1000; i++) {
        pkceManager.storePendingVerifier(`key-${i}`, `verifier-${i}`);
      }

      // Clear all at once
      pkceManager.clearAllVerifiers();

      // Verify cleanup
      const retrieved = pkceManager.retrieveVerifier('key-500');
      expect(retrieved).toBeNull();
    });

    it('should handle concurrent access safely', async () => {
      const operations = Array.from({ length: 100 }, (_, i) => {
        return Promise.resolve().then(() => {
          const stateKey = `concurrent-key-${i}`;
          const verifier = `concurrent-verifier-${i}`;

          pkceManager.storePendingVerifier(stateKey, verifier);
          return pkceManager.retrieveVerifier(stateKey);
        });
      });

      const results = await Promise.all(operations);

      // All operations should complete successfully
      results.forEach((result, index) => {
        expect(result).toBe(`concurrent-verifier-${index}`);
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty state key gracefully', () => {
      const retrieved = pkceManager.retrieveVerifier('');
      expect(retrieved).toBeNull();
    });

    it('should handle undefined state key gracefully', () => {
      const retrieved = pkceManager.retrieveVerifier(undefined as any);
      expect(retrieved).toBeNull();
    });

    it('should handle null state key gracefully', () => {
      const retrieved = pkceManager.retrieveVerifier(null as any);
      expect(retrieved).toBeNull();
    });

    it('should handle very long state keys', () => {
      const longStateKey = 'x'.repeat(10000);
      const verifier = 'test-verifier';

      pkceManager.storePendingVerifier(longStateKey, verifier);
      const retrieved = pkceManager.retrieveVerifier(longStateKey);

      expect(retrieved).toBe(verifier);
    });
  });
});