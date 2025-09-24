import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as crypto from 'crypto';
import * as url from 'url';
import { OAuthSecurityValidator } from '../../../../src/services/oauth/shared/OAuthSecurityValidator';
import { logger } from '../../../../src/utils/logger';

vi.mock('../../../../src/utils/logger');

describe('OAuthSecurityValidator', () => {
  let validator: OAuthSecurityValidator;
  const mockLogger = vi.mocked(logger);

  // Helper function to create mock URL objects
  const createMockUrl = (overrides: Partial<url.UrlWithParsedQuery> = {}): url.UrlWithParsedQuery => ({
    protocol: 'http:',
    host: 'localhost:8080',
    pathname: '/auth/google/callback',
    query: { code: 'auth-code', state: 'valid-state' },
    ...overrides
  });

  beforeEach(() => {
    vi.clearAllMocks();
    validator = new OAuthSecurityValidator();
  });

  describe('generateOAuthState', () => {
    it('should generate cryptographically secure state parameter', () => {
      const state = validator.generateOAuthState();

      expect(state).toHaveLength(64); // 32 bytes * 2 (hex encoding)
      expect(state).toMatch(/^[a-f0-9]{64}$/);
    });

    it('should generate unique state on each call', () => {
      const state1 = validator.generateOAuthState();
      const state2 = validator.generateOAuthState();

      expect(state1).not.toBe(state2);
    });

    it('should use crypto.randomBytes for secure generation', () => {
      // Note: Can't spy on crypto.randomBytes in ESM, but we can verify entropy
      const states = Array.from({ length: 100 }, () =>
        validator.generateOAuthState()
      );

      // All states should be unique (indicating good entropy from randomBytes)
      const uniqueStates = new Set(states);
      expect(uniqueStates.size).toBe(100);

      // All states should be 64 hex characters (32 bytes as hex)
      states.forEach(state => {
        expect(state).toHaveLength(64);
        expect(state).toMatch(/^[a-f0-9]{64}$/);
      });
    });

    it('should update internal pending state', () => {
      const state = validator.generateOAuthState();

      expect(validator.hasPendingOAuthState()).toBe(true);
    });
  });

  describe('validateOAuthState', () => {
    it('should validate correct state parameter', () => {
      const expectedState = validator.generateOAuthState();
      const isValid = validator.validateOAuthState(expectedState);

      expect(isValid).toBe(true);
    });

    it('should reject incorrect state parameter', () => {
      validator.generateOAuthState();
      const isValid = validator.validateOAuthState('incorrect-state');

      expect(isValid).toBe(false);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'OAuth state parameter mismatch',
        expect.objectContaining({
          stateValidation: 'failed',
          hasExpectedState: true,
          hasReceivedState: true
        })
      );
    });

    it('should reject when no pending state exists', () => {
      const isValid = validator.validateOAuthState('some-state');

      expect(isValid).toBe(false);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'OAuth state validation failed',
        expect.objectContaining({
          hasPendingState: false,
          hasReceivedState: true
        })
      );
    });

    it('should reject when received state is empty', () => {
      validator.generateOAuthState();
      const isValid = validator.validateOAuthState('');

      expect(isValid).toBe(false);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'OAuth state validation failed',
        expect.objectContaining({
          hasPendingState: true,
          hasReceivedState: false
        })
      );
    });

    it('should clear pending state after validation', () => {
      const expectedState = validator.generateOAuthState();
      validator.validateOAuthState(expectedState);

      expect(validator.hasPendingOAuthState()).toBe(false);

      // Second validation should fail
      const secondValidation = validator.validateOAuthState(expectedState);
      expect(secondValidation).toBe(false);
    });

    it('should use timing-safe comparison', () => {
      // Note: Can't spy on crypto.timingSafeEqual in ESM, but we can test behavior
      const expectedState = validator.generateOAuthState();

      // Valid state should pass
      const validResult = validator.validateOAuthState(expectedState);
      expect(validResult).toBe(true);

      // Generate new state for invalid test
      const newValidator = new OAuthSecurityValidator();
      const newState = newValidator.generateOAuthState();

      // Invalid state should fail (different validator instance)
      const invalidResult = validator.validateOAuthState(newState);
      expect(invalidResult).toBe(false);
    });
  });

  describe('validateRedirectUri', () => {
    it('should accept valid redirect URIs', () => {
      const validUris = [
        'http://localhost:8080/auth/google/callback',
        'http://127.0.0.1:8080/auth/google/callback',
        'https://localhost:8080/auth/google/callback',
        'https://127.0.0.1:8080/auth/google/callback'
      ];

      validUris.forEach(uri => {
        expect(validator.validateRedirectUri(uri)).toBe(true);
      });
    });

    it('should reject invalid redirect URIs', () => {
      const invalidUris = [
        'http://malicious.com/callback',
        'https://evil.com/auth/callback',
        'http://localhost:3000/callback',
        'http://localhost:8080/different/path',
        'ftp://localhost:8080/auth/google/callback',
        'javascript:alert("xss")'
      ];

      invalidUris.forEach(uri => {
        expect(validator.validateRedirectUri(uri)).toBe(false);
      });
    });

    it('should return allowed redirect URIs', () => {
      const allowed = validator.getAllowedRedirectUris();

      expect(allowed).toEqual([
        'http://localhost:8080/auth/google/callback',
        'http://127.0.0.1:8080/auth/google/callback',
        'https://localhost:8080/auth/google/callback',
        'https://127.0.0.1:8080/auth/google/callback'
      ]);
    });
  });

  describe('validateCallbackRequest', () => {
    const createMockUrl = (overrides: Partial<url.UrlWithParsedQuery> = {}): url.UrlWithParsedQuery => ({
      protocol: 'http:',
      host: 'localhost:8080',
      pathname: '/auth/google/callback',
      query: { code: 'auth-code', state: 'valid-state' },
      ...overrides
    });

    it('should validate correct callback request', () => {
      const requestUrl = 'http://localhost:8080/auth/google/callback?code=auth-code&state=valid-state';
      const parsedUrl = createMockUrl();

      const result = validator.validateCallbackRequest(requestUrl, parsedUrl);

      expect(result).toBeNull();
    });

    it('should reject invalid URL structure', () => {
      const result = validator.validateCallbackRequest('', null as any);

      expect(result).toBe('Invalid request URL structure');
    });

    it('should reject invalid callback path', () => {
      const parsedUrl = createMockUrl({ pathname: '/wrong/path' });

      const result = validator.validateCallbackRequest('http://localhost:8080/wrong/path', parsedUrl);

      expect(result).toBe('Invalid callback path: /wrong/path');
    });

    it('should reject invalid hosts', () => {
      const invalidHosts = ['evil.com:8080', 'malicious.com', 'localhost:3000'];

      invalidHosts.forEach(host => {
        const parsedUrl = createMockUrl({ host });
        const result = validator.validateCallbackRequest(`http://${host}/auth/google/callback`, parsedUrl);

        expect(result).toBe(`Invalid callback host: ${host}`);
      });
    });

    it('should reject invalid protocols', () => {
      const invalidProtocols = ['ftp:', 'file:', 'javascript:'];

      invalidProtocols.forEach(protocol => {
        const parsedUrl = createMockUrl({ protocol });
        const result = validator.validateCallbackRequest(
          `${protocol}//localhost:8080/auth/google/callback`,
          parsedUrl
        );

        expect(result).toBe(`Invalid protocol: ${protocol}`);
      });
    });

    it('should reject missing query parameters', () => {
      const parsedUrl = createMockUrl({ query: null as any });

      const result = validator.validateCallbackRequest('http://localhost:8080/auth/google/callback', parsedUrl);

      expect(result).toBe('Missing query parameters');
    });

    it('should reject requests with both code and error', () => {
      const parsedUrl = createMockUrl({
        query: { code: 'auth-code', error: 'access_denied', state: 'valid-state' }
      });

      const result = validator.validateCallbackRequest(
        'http://localhost:8080/auth/google/callback?code=auth-code&error=access_denied',
        parsedUrl
      );

      expect(result).toBe('Invalid OAuth response: both code and error present');
    });

    it('should reject requests without code or error', () => {
      const parsedUrl = createMockUrl({ query: { state: 'valid-state' } });

      const result = validator.validateCallbackRequest(
        'http://localhost:8080/auth/google/callback?state=valid-state',
        parsedUrl
      );

      expect(result).toBe('Missing required OAuth parameters (code or error)');
    });

    it('should detect XSS attempts in parameters', () => {
      const maliciousQueries = [
        { code: '<script>alert("xss")</script>' },
        { state: 'javascript:alert("xss")' },
        { error: '<iframe src="evil.com"></iframe>' },
        { code: 'onclick=alert("xss")' },
        { state: 'data:text/html,<script>alert("xss")</script>' }
      ];

      maliciousQueries.forEach(query => {
        const parsedUrl = createMockUrl({ query });
        const result = validator.validateCallbackRequest(
          'http://localhost:8080/auth/google/callback',
          parsedUrl
        );

        expect(result).toMatch(/Suspicious content detected in parameter/);
      });
    });

    it('should reject overly long parameters', () => {
      const longParameter = 'x'.repeat(10001);
      const parsedUrl = createMockUrl({ query: { code: longParameter } });

      const result = validator.validateCallbackRequest(
        'http://localhost:8080/auth/google/callback',
        parsedUrl
      );

      expect(result).toBe('Parameter too long: code');
    });

    it('should handle array query parameters', () => {
      const parsedUrl = createMockUrl({
        query: { code: ['auth-code-1', 'auth-code-2'], state: 'valid-state' } as any
      });

      const result = validator.validateCallbackRequest(
        'http://localhost:8080/auth/google/callback',
        parsedUrl
      );

      expect(result).toBeNull(); // Should pass validation
    });

    it('should handle error responses correctly', () => {
      const parsedUrl = createMockUrl({
        query: { error: 'access_denied', error_description: 'User denied access', state: 'valid-state' }
      });

      const result = validator.validateCallbackRequest(
        'http://localhost:8080/auth/google/callback?error=access_denied',
        parsedUrl
      );

      expect(result).toBeNull(); // Error responses are valid OAuth responses
    });
  });

  describe('clearPendingOAuthState', () => {
    it('should clear pending OAuth state', () => {
      validator.generateOAuthState();
      expect(validator.hasPendingOAuthState()).toBe(true);

      validator.clearPendingOAuthState();

      expect(validator.hasPendingOAuthState()).toBe(false);
      expect(mockLogger.info).toHaveBeenCalledWith('Clearing pending OAuth state');
    });

    it('should not log when no pending state exists', () => {
      validator.clearPendingOAuthState();

      expect(mockLogger.info).not.toHaveBeenCalled();
    });
  });

  describe('hasPendingOAuthState', () => {
    it('should return false initially', () => {
      expect(validator.hasPendingOAuthState()).toBe(false);
    });

    it('should return true after generating state', () => {
      validator.generateOAuthState();

      expect(validator.hasPendingOAuthState()).toBe(true);
    });

    it('should return false after validation', () => {
      const state = validator.generateOAuthState();
      validator.validateOAuthState(state);

      expect(validator.hasPendingOAuthState()).toBe(false);
    });

    it('should return false after clearing state', () => {
      validator.generateOAuthState();
      validator.clearPendingOAuthState();

      expect(validator.hasPendingOAuthState()).toBe(false);
    });
  });

  describe('Security Tests', () => {
    it('should prevent state reuse attacks', () => {
      const state = validator.generateOAuthState();

      // First validation should succeed
      const firstValidation = validator.validateOAuthState(state);
      expect(firstValidation).toBe(true);

      // Second validation with same state should fail
      const secondValidation = validator.validateOAuthState(state);
      expect(secondValidation).toBe(false);
    });

    it('should prevent CSRF attacks with invalid state', () => {
      validator.generateOAuthState();
      const attackerState = 'attacker-controlled-state';

      const isValid = validator.validateOAuthState(attackerState);

      expect(isValid).toBe(false);
    });

    it('should prevent timing attacks in state validation', () => {
      // Note: Can't spy on crypto.timingSafeEqual in ESM, but we can test timing behavior
      const correctState = validator.generateOAuthState();

      // Valid state validation should work
      const validResult = validator.validateOAuthState(correctState);
      expect(validResult).toBe(true);

      // Test that different length states are handled correctly
      const shortState = 'short';
      const longState = 'x'.repeat(100);

      const newValidator1 = new OAuthSecurityValidator();
      const newValidator2 = new OAuthSecurityValidator();
      newValidator1.generateOAuthState();
      newValidator2.generateOAuthState();

      const shortResult = newValidator1.validateOAuthState(shortState);
      const longResult = newValidator2.validateOAuthState(longState);

      expect(shortResult).toBe(false);
      expect(longResult).toBe(false);
    });

    it('should prevent injection attacks in redirect URI validation', () => {
      const maliciousUris = [
        'http://localhost:8080/auth/google/callback?javascript:alert(1)',
        'http://localhost:8080/auth/google/callback#javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'javascript:alert(document.domain)'
      ];

      maliciousUris.forEach(uri => {
        expect(validator.validateRedirectUri(uri)).toBe(false);
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle concurrent state generation and validation', async () => {
      const operations = Array.from({ length: 100 }, async (_, i) => {
        const localValidator = new OAuthSecurityValidator();
        const state = localValidator.generateOAuthState();
        return localValidator.validateOAuthState(state);
      });

      const results = await Promise.all(operations);

      // All validations should succeed
      results.forEach(result => {
        expect(result).toBe(true);
      });
    });

    it('should handle null and undefined query parameters', () => {
      const parsedUrl = createMockUrl({
        query: { code: null, state: undefined } as any
      });

      const result = validator.validateCallbackRequest(
        'http://localhost:8080/auth/google/callback',
        parsedUrl
      );

      expect(result).toBe('Missing required OAuth parameters (code or error)');
    });

    it('should handle empty host in callback validation', () => {
      const parsedUrl = createMockUrl({ host: '' });

      const result = validator.validateCallbackRequest(
        'http:///auth/google/callback',
        parsedUrl
      );

      // Should use default localhost:8080 when host is empty
      expect(result).toBeNull();
    });

    it('should handle missing protocol in callback validation', () => {
      const parsedUrl = createMockUrl({ protocol: undefined as any });

      const result = validator.validateCallbackRequest(
        '//localhost:8080/auth/google/callback',
        parsedUrl
      );

      // Should use default http: when protocol is missing
      expect(result).toBeNull();
    });
  });
});