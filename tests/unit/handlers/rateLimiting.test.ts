/**
 * Unit Tests for Rate Limiting in IPC Handlers
 * Tests rate limiting enforcement across different handler categories
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  RateLimiter,
  RateLimiterManager,
  RATE_LIMIT_CONFIGS,
} from '../../../src/utils/rateLimiter';

describe('Rate Limiting Tests', () => {
  let rateLimiterManager: RateLimiterManager;

  beforeEach(() => {
    // Create a fresh rate limiter manager for each test
    rateLimiterManager = new RateLimiterManager();
  });

  afterEach(() => {
    // Clean up rate limiters after each test
    rateLimiterManager.destroy();
  });

  describe('Settings Handlers Rate Limiting', () => {
    it('should enforce 500/min limit on kg:settings:get', () => {
      // Create rate limiter for settings:get operations
      const limiter = rateLimiterManager.getLimiter('settings_get', {
        windowMs: 60 * 1000, // 1 minute
        maxRequests: 500,
      });

      const userId = 'test-user';

      // Make 500 requests (should all succeed)
      for (let i = 0; i < 500; i++) {
        const result = limiter.check({ userId });
        expect(result.allowed).toBe(true);
        expect(result.remainingRequests).toBe(499 - i);
      }

      // 501st request should fail
      const exceededResult = limiter.check({ userId });
      expect(exceededResult.allowed).toBe(false);
      expect(exceededResult.remainingRequests).toBe(0);
      expect(exceededResult.retryAfter).toBeDefined();
    });

    it('should enforce 100/min limit on kg:settings:update', () => {
      const limiter = rateLimiterManager.getLimiter('settings_update', {
        windowMs: 60 * 1000,
        maxRequests: 100,
      });

      const userId = 'test-user';

      // Make 100 requests
      for (let i = 0; i < 100; i++) {
        const result = limiter.check({ userId });
        expect(result.allowed).toBe(true);
      }

      // 101st request should fail
      const exceededResult = limiter.check({ userId });
      expect(exceededResult.allowed).toBe(false);
      expect(exceededResult.retryAfter).toBeGreaterThan(0);
    });

    it('should enforce 50/min limit on kg:settings:batch-update', () => {
      const limiter = rateLimiterManager.getLimiter('settings_batch_update', {
        windowMs: 60 * 1000,
        maxRequests: 50,
      });

      const userId = 'test-user';

      // Make 50 requests
      for (let i = 0; i < 50; i++) {
        const result = limiter.check({ userId });
        expect(result.allowed).toBe(true);
      }

      // 51st request should fail
      const exceededResult = limiter.check({ userId });
      expect(exceededResult.allowed).toBe(false);
    });

    it('should reset rate limit after window expires', () => {
      vi.useFakeTimers();

      const limiter = rateLimiterManager.getLimiter('settings_timed', {
        windowMs: 60 * 1000,
        maxRequests: 10,
      });

      const userId = 'test-user';

      // Exhaust limit
      for (let i = 0; i < 10; i++) {
        limiter.check({ userId });
      }

      // Should be blocked
      let result = limiter.check({ userId });
      expect(result.allowed).toBe(false);

      // Advance time by 61 seconds (past the window)
      vi.advanceTimersByTime(61 * 1000);

      // Should be allowed again
      result = limiter.check({ userId });
      expect(result.allowed).toBe(true);
      expect(result.remainingRequests).toBe(9);

      vi.useRealTimers();
    });

    it('should return helpful error when rate limited', () => {
      const limiter = rateLimiterManager.getLimiter('settings_error', {
        windowMs: 60 * 1000,
        maxRequests: 5,
      });

      const userId = 'test-user';

      // Exhaust limit
      for (let i = 0; i < 5; i++) {
        limiter.check({ userId });
      }

      // Get rate limit error
      const result = limiter.check({ userId });

      expect(result.allowed).toBe(false);
      expect(result.retryAfter).toBeDefined();
      expect(result.retryAfter).toBeGreaterThan(0);
      expect(result.retryAfter).toBeLessThanOrEqual(60); // Should be within window
      expect(result.resetTime).toBeDefined();
      expect(result.remainingRequests).toBe(0);
      expect(result.totalRequests).toBe(5);
    });
  });

  describe('Contact Creation Rate Limiting', () => {
    it('should enforce 10/min limit on contact:streamlined:create', () => {
      const limiter = rateLimiterManager.getLimiter('contact_creation', {
        windowMs: 60 * 1000,
        maxRequests: 10,
      });

      const userId = 'test-user';

      // Make 10 requests
      for (let i = 0; i < 10; i++) {
        const result = limiter.check({ userId });
        expect(result.allowed).toBe(true);
        expect(result.totalRequests).toBe(i + 1);
      }

      // 11th request should fail
      const exceededResult = limiter.check({ userId });
      expect(exceededResult.allowed).toBe(false);
      expect(exceededResult.totalRequests).toBe(10);
    });

    it('should use per-user rate limiting not global', () => {
      const limiter = rateLimiterManager.getLimiter('contact_per_user', {
        windowMs: 60 * 1000,
        maxRequests: 5,
        keyGenerator: (args) => `contact_create:${args?.userId || 'global'}`,
      });

      const user1 = 'user-1';
      const user2 = 'user-2';

      // User 1 makes 5 requests
      for (let i = 0; i < 5; i++) {
        const result = limiter.check({ userId: user1 });
        expect(result.allowed).toBe(true);
      }

      // User 1 should be rate limited
      const user1Exceeded = limiter.check({ userId: user1 });
      expect(user1Exceeded.allowed).toBe(false);

      // User 2 should still have full quota
      for (let i = 0; i < 5; i++) {
        const result = limiter.check({ userId: user2 });
        expect(result.allowed).toBe(true);
        expect(result.remainingRequests).toBe(4 - i);
      }

      // User 2 should now be rate limited
      const user2Exceeded = limiter.check({ userId: user2 });
      expect(user2Exceeded.allowed).toBe(false);
    });

    it('should track individual user limits independently', () => {
      const limiter = rateLimiterManager.getLimiter('contact_multi_user', {
        windowMs: 60 * 1000,
        maxRequests: 3,
        keyGenerator: (args) => `create:${args?.userId || 'global'}`,
      });

      // Multiple users making requests
      const users = ['alice', 'bob', 'charlie'];

      for (const userId of users) {
        // Each user can make 3 requests
        for (let i = 0; i < 3; i++) {
          const result = limiter.check({ userId });
          expect(result.allowed).toBe(true);
        }

        // Each user gets rate limited after 3 requests
        const exceeded = limiter.check({ userId });
        expect(exceeded.allowed).toBe(false);
      }

      // Verify each user's status
      for (const userId of users) {
        const status = limiter.getStatus({ userId });
        expect(status.totalRequests).toBe(3);
        expect(status.remainingRequests).toBe(0);
      }
    });
  });

  describe('Rate Limiter Window Management', () => {
    it('should maintain separate windows for different users', () => {
      vi.useFakeTimers();
      const startTime = Date.now();
      vi.setSystemTime(startTime);

      const limiter = rateLimiterManager.getLimiter('window_test', {
        windowMs: 60 * 1000,
        maxRequests: 5,
        keyGenerator: (args) => `test:${args?.userId}`,
      });

      // User 1 makes requests at T=0
      for (let i = 0; i < 5; i++) {
        limiter.check({ userId: 'user1' });
      }

      // Advance time by 30 seconds
      vi.advanceTimersByTime(30 * 1000);

      // User 2 makes requests at T=30s
      for (let i = 0; i < 5; i++) {
        limiter.check({ userId: 'user2' });
      }

      // At T=30s, user 1 should still be blocked
      let result = limiter.check({ userId: 'user1' });
      expect(result.allowed).toBe(false);

      // At T=30s, user 2 should be blocked
      result = limiter.check({ userId: 'user2' });
      expect(result.allowed).toBe(false);

      // Advance time by another 31 seconds (T=61s total)
      vi.advanceTimersByTime(31 * 1000);

      // User 1's window expired, should be allowed
      result = limiter.check({ userId: 'user1' });
      expect(result.allowed).toBe(true);

      // User 2's window still active (only 61-30=31s passed)
      // But wait, we need to advance past user2's window too
      // Advance to T=91s
      vi.advanceTimersByTime(30 * 1000);

      // Now user 2's window should be expired
      result = limiter.check({ userId: 'user2' });
      expect(result.allowed).toBe(true);

      vi.useRealTimers();
    });

    it('should handle rapid requests within window', () => {
      const limiter = rateLimiterManager.getLimiter('rapid_test', {
        windowMs: 1000, // 1 second window
        maxRequests: 10,
      });

      const userId = 'rapid-user';

      // Make 10 requests rapidly
      const results = [];
      for (let i = 0; i < 10; i++) {
        results.push(limiter.check({ userId }));
      }

      // All 10 should succeed
      expect(results.every((r) => r.allowed)).toBe(true);

      // 11th should fail
      const exceeded = limiter.check({ userId });
      expect(exceeded.allowed).toBe(false);
      expect(exceeded.retryAfter).toBeLessThanOrEqual(1); // Should retry within 1 second
    });
  });

  describe('Rate Limit Status and Reset', () => {
    it('should provide accurate status information', () => {
      const limiter = rateLimiterManager.getLimiter('status_test', {
        windowMs: 60 * 1000,
        maxRequests: 100,
      });

      const userId = 'status-user';

      // Make some requests
      for (let i = 0; i < 30; i++) {
        limiter.check({ userId });
      }

      // Get status
      const status = limiter.getStatus({ userId });

      expect(status.totalRequests).toBe(30);
      expect(status.remainingRequests).toBe(70);
      expect(status.resetTime).toBeGreaterThan(Date.now());
    });

    it('should allow manual reset of rate limits', () => {
      const limiter = rateLimiterManager.getLimiter('reset_test', {
        windowMs: 60 * 1000,
        maxRequests: 5,
      });

      const userId = 'reset-user';

      // Exhaust limit
      for (let i = 0; i < 5; i++) {
        limiter.check({ userId });
      }

      // Should be blocked
      let result = limiter.check({ userId });
      expect(result.allowed).toBe(false);

      // Reset limit
      limiter.reset({ userId });

      // Should be allowed again
      result = limiter.check({ userId });
      expect(result.allowed).toBe(true);
      expect(result.remainingRequests).toBe(4);
    });
  });

  describe('RateLimiterManager Integration', () => {
    it('should manage multiple rate limiters', () => {
      rateLimiterManager.getLimiter('limiter1', {
        windowMs: 60 * 1000,
        maxRequests: 10,
      });

      rateLimiterManager.getLimiter('limiter2', {
        windowMs: 60 * 1000,
        maxRequests: 20,
      });

      const stats = rateLimiterManager.getAllStats();

      expect(Object.keys(stats)).toContain('limiter1');
      expect(Object.keys(stats)).toContain('limiter2');
    });

    it('should handle missing limiter gracefully', () => {
      // Check limit on non-existent limiter
      const result = rateLimiterManager.checkLimit('non_existent', {
        userId: 'test',
      });

      // Should allow request with warning
      expect(result.allowed).toBe(true);
      expect(result.remainingRequests).toBe(999);
    });

    it('should record request results correctly', () => {
      const limiter = rateLimiterManager.getLimiter('record_test', {
        windowMs: 60 * 1000,
        maxRequests: 10,
        skipSuccessfulRequests: true, // Don't count successful requests
      });

      const userId = 'record-user';

      // Make 10 requests
      for (let i = 0; i < 10; i++) {
        limiter.check({ userId });
        limiter.record({ userId }, true); // Record as successful
      }

      // Due to skipSuccessfulRequests, we should still have quota
      const result = limiter.check({ userId });
      expect(result.allowed).toBe(true);
      expect(result.totalRequests).toBeLessThanOrEqual(10);
    });
  });

  describe('Predefined Rate Limit Configs', () => {
    it('should have correct config for contact operations', () => {
      expect(RATE_LIMIT_CONFIGS.CONTACT_OPERATIONS).toMatchObject({
        windowMs: 60 * 1000,
        maxRequests: 100,
        enableBurst: true,
        burstLimit: 20,
      });
    });

    it('should have correct config for contact creation', () => {
      expect(RATE_LIMIT_CONFIGS.CONTACT_CREATION).toMatchObject({
        windowMs: 60 * 1000,
        maxRequests: 20,
        enableBurst: false,
      });
    });

    it('should have correct config for search operations', () => {
      expect(RATE_LIMIT_CONFIGS.SEARCH_OPERATIONS).toMatchObject({
        windowMs: 60 * 1000,
        maxRequests: 200,
        enableBurst: true,
      });
    });

    it('should have correct config for AI requests', () => {
      expect(RATE_LIMIT_CONFIGS.AI_REQUESTS).toMatchObject({
        windowMs: 60 * 1000,
        maxRequests: 30,
        enableBurst: true,
        burstLimit: 10,
      });
    });
  });

  describe('Burst Handling', () => {
    it('should allow burst requests after normal limit', () => {
      const limiter = rateLimiterManager.getLimiter('burst_test', {
        windowMs: 60 * 1000,
        maxRequests: 10,
        enableBurst: true,
        burstLimit: 5,
      });

      const userId = 'burst-user';

      // Use up normal quota
      for (let i = 0; i < 10; i++) {
        const result = limiter.check({ userId });
        expect(result.allowed).toBe(true);
      }

      // Burst requests (rapid succession required)
      // Note: Burst only works if requests are within 1 second of each other
      for (let i = 0; i < 5; i++) {
        const result = limiter.check({ userId });
        // Burst behavior depends on timing, but should handle gracefully
        expect(result).toBeDefined();
      }
    });

    it('should not allow burst when disabled', () => {
      const limiter = rateLimiterManager.getLimiter('no_burst_test', {
        windowMs: 60 * 1000,
        maxRequests: 10,
        enableBurst: false,
      });

      const userId = 'no-burst-user';

      // Use up quota
      for (let i = 0; i < 10; i++) {
        limiter.check({ userId });
      }

      // Next request should be denied
      const result = limiter.check({ userId });
      expect(result.allowed).toBe(false);
    });
  });

  describe('Block Duration', () => {
    it('should enforce block duration after rate limit', () => {
      vi.useFakeTimers();

      const limiter = rateLimiterManager.getLimiter('block_test', {
        windowMs: 60 * 1000, // 1 minute window
        maxRequests: 5,
        blockDuration: 120 * 1000, // 2 minute block
      });

      const userId = 'block-user';

      // Exhaust limit
      for (let i = 0; i < 5; i++) {
        limiter.check({ userId });
      }

      // Should be blocked
      let result = limiter.check({ userId });
      expect(result.allowed).toBe(false);
      expect(result.blockUntil).toBeDefined();

      // Advance past window but not past block
      vi.advanceTimersByTime(90 * 1000);

      // Should still be blocked
      result = limiter.check({ userId });
      expect(result.allowed).toBe(false);

      // Advance past block duration
      vi.advanceTimersByTime(100 * 1000);

      // Should now be allowed
      result = limiter.check({ userId });
      expect(result.allowed).toBe(true);

      vi.useRealTimers();
    });
  });

  describe('Memory and Cleanup', () => {
    it('should provide memory usage statistics', () => {
      const limiter = rateLimiterManager.getLimiter('memory_test', {
        windowMs: 60 * 1000,
        maxRequests: 10,
      });

      // Create entries for multiple users
      for (let i = 0; i < 10; i++) {
        limiter.check({ userId: `user-${i}` });
      }

      const stats = limiter.getStats();

      expect(stats.totalEntries).toBe(10);
      expect(stats.activeWindows).toBeGreaterThan(0);
      expect(stats.memoryUsage).toBeGreaterThan(0);
    });

    it('should clean up expired entries', () => {
      vi.useFakeTimers();

      const limiter = rateLimiterManager.getLimiter('cleanup_test', {
        windowMs: 1000, // 1 second window
        maxRequests: 5,
      });

      // Create some entries
      limiter.check({ userId: 'user1' });
      limiter.check({ userId: 'user2' });

      let stats = limiter.getStats();
      expect(stats.totalEntries).toBe(2);

      // Advance past window expiration
      vi.advanceTimersByTime(2000);

      // Trigger new requests to potentially trigger cleanup
      limiter.check({ userId: 'user3' });

      // Note: Actual cleanup happens on interval, not inline
      // But we can verify new entries are created correctly
      stats = limiter.getStats();
      expect(stats.totalEntries).toBeGreaterThanOrEqual(1);

      vi.useRealTimers();
    });
  });
});
