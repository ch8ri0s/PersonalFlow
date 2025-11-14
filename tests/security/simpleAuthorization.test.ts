/**
 * Simple Authorization Middleware Test Suite
 *
 * Tests the simplified authorization system for single-user desktop apps:
 * - App lock/unlock authorization
 * - Rate limiting
 * - IPC handler middleware
 * - Security configurations
 */

import { describe, it, expect, beforeEach, afterEach, vi, Mock } from 'vitest';
import {
  simpleAuthorize,
  withSimpleAuth,
  withRateLimit,
  withSecurityMiddleware,
  SimpleAuthConfigs,
  initializeSecurityMiddleware
} from '../../src/electron/handlers/middleware/simpleAuthorization';
import { AppSecurityService } from '../../src/services/security/AppSecurityService';

// Mock dependencies
vi.mock('../../src/services/security/AppSecurityService');
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

describe('Simple Authorization Middleware', () => {
  let mockAppSecurity: any;
  let mockEvent: any;

  beforeEach(() => {
    // Reset all mocks
    vi.clearAllMocks();

    // Mock app security service
    mockAppSecurity = {
      initialize: vi.fn().mockResolvedValue({ success: true }),
      authorize: vi.fn().mockReturnValue({ authorized: true }),
      updateActivity: vi.fn(),
      isUnlocked: vi.fn().mockReturnValue(true)
    };

    (AppSecurityService.getInstance as Mock).mockReturnValue(mockAppSecurity);

    // Mock IPC event
    mockEvent = {
      sender: {
        id: 1
      }
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('simpleAuthorize', () => {
    it('should authorize when app is unlocked for operations requiring unlock', () => {
      mockAppSecurity.authorize.mockReturnValue({ authorized: true });

      const result = simpleAuthorize('entity:create', mockEvent);

      expect(result.authorized).toBe(true);
      expect(result.reason).toBeUndefined();
      expect(mockAppSecurity.authorize).toHaveBeenCalledWith(true);
      expect(mockAppSecurity.updateActivity).toHaveBeenCalled();
    });

    it('should deny authorization when app is locked for operations requiring unlock', () => {
      mockAppSecurity.authorize.mockReturnValue({
        authorized: false,
        reason: 'App is locked'
      });

      const result = simpleAuthorize('entity:create', mockEvent);

      expect(result.authorized).toBe(false);
      expect(result.reason).toBe('App is locked');
    });

    it('should authorize for public operations even when locked', () => {
      mockAppSecurity.authorize.mockReturnValue({ authorized: true });

      const result = simpleAuthorize('app:unlock', mockEvent);

      expect(result.authorized).toBe(true);
      expect(mockAppSecurity.authorize).toHaveBeenCalledWith(false);
    });

    it('should not update activity for non-activity operations', () => {
      const customConfig = { requireUnlock: false, updateActivity: false };

      simpleAuthorize('app:status', mockEvent, customConfig);

      expect(mockAppSecurity.updateActivity).not.toHaveBeenCalled();
    });

    it('should use default config for unknown channels', () => {
      const result = simpleAuthorize('unknown:operation', mockEvent);

      expect(mockAppSecurity.authorize).toHaveBeenCalledWith(true);
      expect(mockAppSecurity.updateActivity).toHaveBeenCalled();
    });

    it('should handle authorization errors gracefully', () => {
      mockAppSecurity.authorize.mockImplementation(() => {
        throw new Error('Security service error');
      });

      const result = simpleAuthorize('entity:create', mockEvent);

      expect(result.authorized).toBe(false);
      expect(result.reason).toContain('Authorization system error');
    });
  });

  describe('Authorization Configurations', () => {
    it('should have correct config for app control operations', () => {
      expect(SimpleAuthConfigs['app:unlock']).toEqual({
        requireUnlock: false,
        allowIfLocked: true,
        updateActivity: false
      });

      expect(SimpleAuthConfigs['app:lock']).toEqual({
        requireUnlock: false,
        allowIfLocked: true,
        updateActivity: false
      });
    });

    it('should have correct config for data operations', () => {
      expect(SimpleAuthConfigs['entity:create']).toEqual({
        requireUnlock: true,
        updateActivity: true
      });

      expect(SimpleAuthConfigs['entity:get']).toEqual({
        requireUnlock: true,
        updateActivity: true
      });
    });

    it('should have correct config for search operations', () => {
      expect(SimpleAuthConfigs['search:semantic']).toEqual({
        requireUnlock: true,
        updateActivity: true
      });
    });

    it('should have default config requiring unlock', () => {
      expect(SimpleAuthConfigs.default).toEqual({
        requireUnlock: true,
        updateActivity: true
      });
    });
  });

  describe('withSimpleAuth middleware', () => {
    it('should allow authorized requests to pass through', async () => {
      mockAppSecurity.authorize.mockReturnValue({ authorized: true });

      const mockHandler = vi.fn().mockResolvedValue('handler result');
      const wrappedHandler = withSimpleAuth()(
        'entity:create',
        mockHandler
      );

      const result = await wrappedHandler(mockEvent, 'arg1', 'arg2');

      expect(result).toBe('handler result');
      expect(mockHandler).toHaveBeenCalledWith(mockEvent, 'arg1', 'arg2');
    });

    it('should throw error for unauthorized requests', async () => {
      mockAppSecurity.authorize.mockReturnValue({
        authorized: false,
        reason: 'App is locked'
      });

      const mockHandler = vi.fn();
      const wrappedHandler = withSimpleAuth()(
        'entity:create',
        mockHandler
      );

      await expect(wrappedHandler(mockEvent)).rejects.toThrow('Access denied: App is locked');
      expect(mockHandler).not.toHaveBeenCalled();
    });

    it('should use custom config when provided', async () => {
      const customConfig = { requireUnlock: false, updateActivity: false };
      mockAppSecurity.authorize.mockReturnValue({ authorized: true });

      const mockHandler = vi.fn().mockResolvedValue('result');
      const wrappedHandler = withSimpleAuth(customConfig)(
        'test:channel',
        mockHandler
      );

      await wrappedHandler(mockEvent);

      expect(mockAppSecurity.authorize).toHaveBeenCalledWith(false);
      expect(mockAppSecurity.updateActivity).not.toHaveBeenCalled();
    });

    it('should include error code in thrown error', async () => {
      mockAppSecurity.authorize.mockReturnValue({
        authorized: false,
        reason: 'Access denied'
      });

      const wrappedHandler = withSimpleAuth()('test', vi.fn());

      try {
        await wrappedHandler(mockEvent);
        expect.fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.code).toBe('AUTH_REQUIRED');
      }
    });
  });

  describe('Rate Limiting', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.restoreAllTimers();
    });

    it('should allow requests within rate limit', async () => {
      const mockHandler = vi.fn().mockResolvedValue('result');
      const wrappedHandler = withRateLimit()('test:channel', mockHandler);

      // Make multiple requests within limit
      for (let i = 0; i < 10; i++) {
        const result = await wrappedHandler(mockEvent);
        expect(result).toBe('result');
      }

      expect(mockHandler).toHaveBeenCalledTimes(10);
    });

    it('should block requests exceeding rate limit', async () => {
      const mockHandler = vi.fn().mockResolvedValue('result');
      const wrappedHandler = withRateLimit()('test:channel', mockHandler);

      // Make requests up to the limit (100 per minute default)
      for (let i = 0; i < 100; i++) {
        await wrappedHandler(mockEvent);
      }

      // Next request should be rate limited
      await expect(wrappedHandler(mockEvent)).rejects.toThrow('Rate limit exceeded');
      expect(mockHandler).toHaveBeenCalledTimes(100);
    });

    it('should reset rate limit after window expires', async () => {
      const mockHandler = vi.fn().mockResolvedValue('result');
      const wrappedHandler = withRateLimit()('test:channel', mockHandler);

      // Fill up the rate limit
      for (let i = 0; i < 100; i++) {
        await wrappedHandler(mockEvent);
      }

      // Should be rate limited
      await expect(wrappedHandler(mockEvent)).rejects.toThrow('Rate limit exceeded');

      // Advance time by more than the window (1 minute)
      vi.advanceTimersByTime(70 * 1000);

      // Should work again
      const result = await wrappedHandler(mockEvent);
      expect(result).toBe('result');
    });

    it('should have separate limits per channel', async () => {
      const mockHandler = vi.fn().mockResolvedValue('result');
      const handler1 = withRateLimit()('channel1', mockHandler);
      const handler2 = withRateLimit()('channel2', mockHandler);

      // Fill up channel1
      for (let i = 0; i < 100; i++) {
        await handler1(mockEvent);
      }

      // channel1 should be limited
      await expect(handler1(mockEvent)).rejects.toThrow('Rate limit exceeded');

      // channel2 should still work
      const result = await handler2(mockEvent);
      expect(result).toBe('result');
    });

    it('should include error code in rate limit error', async () => {
      const mockHandler = vi.fn().mockResolvedValue('result');
      const wrappedHandler = withRateLimit()('test', mockHandler);

      // Fill up rate limit
      for (let i = 0; i < 100; i++) {
        await wrappedHandler(mockEvent);
      }

      try {
        await wrappedHandler(mockEvent);
        expect.fail('Should have thrown rate limit error');
      } catch (error: any) {
        expect(error.code).toBe('RATE_LIMITED');
      }
    });
  });

  describe('Combined Security Middleware', () => {
    it('should apply both rate limiting and authorization', async () => {
      mockAppSecurity.authorize.mockReturnValue({ authorized: true });

      const mockHandler = vi.fn().mockResolvedValue('result');
      const wrappedHandler = withSecurityMiddleware()(
        'entity:create',
        mockHandler
      );

      const result = await wrappedHandler(mockEvent);

      expect(result).toBe('result');
      expect(mockHandler).toHaveBeenCalled();
    });

    it('should block on rate limit before checking authorization', async () => {
      const mockHandler = vi.fn().mockResolvedValue('result');
      const wrappedHandler = withSecurityMiddleware()('test', mockHandler);

      // Fill up rate limit
      for (let i = 0; i < 100; i++) {
        await wrappedHandler(mockEvent);
      }

      // Should fail on rate limit, not get to auth check
      await expect(wrappedHandler(mockEvent)).rejects.toThrow('Rate limit exceeded');

      // Auth should not have been called for the failing request
      expect(mockAppSecurity.authorize).toHaveBeenCalledTimes(100);
    });

    it('should block on authorization even if rate limit is ok', async () => {
      mockAppSecurity.authorize.mockReturnValue({
        authorized: false,
        reason: 'App locked'
      });

      const mockHandler = vi.fn();
      const wrappedHandler = withSecurityMiddleware()('entity:create', mockHandler);

      await expect(wrappedHandler(mockEvent)).rejects.toThrow('Access denied');
      expect(mockHandler).not.toHaveBeenCalled();
    });
  });

  describe('Middleware Initialization', () => {
    it('should initialize security middleware successfully', async () => {
      await expect(initializeSecurityMiddleware()).resolves.toBeUndefined();
      expect(mockAppSecurity.initialize).toHaveBeenCalled();
    });

    it('should handle initialization errors', async () => {
      mockAppSecurity.initialize.mockRejectedValue(new Error('Init failed'));

      await expect(initializeSecurityMiddleware()).rejects.toThrow('Init failed');
    });
  });

  describe('Edge Cases', () => {
    it('should handle null/undefined channels gracefully', () => {
      const result = simpleAuthorize('', mockEvent);

      expect(result.authorized).toBe(true); // Should use default config
    });

    it('should handle missing event object', () => {
      const result = simpleAuthorize('entity:create', null as any);

      // Should still work, just without event-specific logic
      expect(typeof result.authorized).toBe('boolean');
    });

    it('should handle handler exceptions in middleware', async () => {
      mockAppSecurity.authorize.mockReturnValue({ authorized: true });

      const throwingHandler = vi.fn().mockRejectedValue(new Error('Handler error'));
      const wrappedHandler = withSimpleAuth()('test', throwingHandler);

      await expect(wrappedHandler(mockEvent)).rejects.toThrow('Handler error');
    });
  });
});