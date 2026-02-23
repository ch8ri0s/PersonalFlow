// SPDX-License-Identifier: EUPL-1.2
/**
 * Rate Limiting Utility for PersonalFlow CRM
 *
 * Provides comprehensive rate limiting to prevent abuse of API endpoints,
 * protect against DoS attacks, and ensure fair resource usage.
 *
 * Features:
 * - Multiple rate limiting strategies (token bucket, sliding window, fixed window)
 * - Per-user and global rate limits
 * - Adaptive rate limiting based on system load
 * - Automatic cleanup of expired entries
 * - Memory-efficient implementation
 */

import { logger } from './logger';

// Import setInterval and clearInterval for proper global scope usage
const { setInterval, clearInterval } = global;

export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum requests per window
  keyGenerator?: (args: any) => string; // Custom key generation
  skipSuccessfulRequests?: boolean; // Don't count successful requests
  skipFailedRequests?: boolean; // Don't count failed requests
  blockDuration?: number; // Additional block time after limit exceeded
  enableBurst?: boolean; // Allow burst requests
  burstLimit?: number; // Burst limit
  adaptiveThreshold?: number; // Adaptive rate limiting threshold
}

export interface RateLimitResult {
  allowed: boolean;
  remainingRequests: number;
  resetTime: number;
  retryAfter?: number;
  totalRequests: number;
  blockUntil?: number;
}

interface RateLimitEntry {
  requests: number;
  windowStart: number;
  blockUntil?: number;
  burstUsed?: number;
  lastRequest: number;
}

/**
 * Main Rate Limiter Class
 */
export class RateLimiter {
  private entries: Map<string, RateLimitEntry> = new Map();
  private cleanupInterval?: ReturnType<typeof setInterval>;
  private config: Required<RateLimitConfig>;

  constructor(config: RateLimitConfig) {
    this.config = {
      windowMs: config.windowMs,
      maxRequests: config.maxRequests,
      keyGenerator:
        config.keyGenerator || ((args: any) => args?.userId || 'global'),
      skipSuccessfulRequests: config.skipSuccessfulRequests || false,
      skipFailedRequests: config.skipFailedRequests || false,
      blockDuration: config.blockDuration || 0,
      enableBurst: config.enableBurst || false,
      burstLimit: config.burstLimit || Math.floor(config.maxRequests * 0.2),
      adaptiveThreshold: config.adaptiveThreshold || 0.8,
    };

    // Clean up expired entries every 5 minutes (skip in test environment)
    if (process.env.NODE_ENV !== 'test') {
      this.cleanupInterval = setInterval(
        () => {
          this.cleanup();
        },
        5 * 60 * 1000
      );
    }

    logger.info('Rate limiter initialized', {
      windowMs: this.config.windowMs,
      maxRequests: this.config.maxRequests,
      enableBurst: this.config.enableBurst,
    });
  }

  /**
   * Initialize or get rate limit entry for key
   */
  private getOrCreateEntry(key: string, now: number): RateLimitEntry {
    let entry = this.entries.get(key);

    if (!entry) {
      entry = {
        requests: 0,
        windowStart: now,
        lastRequest: 0,
      };

      if (this.config.enableBurst) {
        entry.burstUsed = 0;
      }

      this.entries.set(key, entry);
    }

    return entry;
  }

  /**
   * Check if entry is currently blocked
   */
  private checkBlockStatus(
    entry: RateLimitEntry,
    now: number
  ): RateLimitResult | null {
    if (entry.blockUntil && now < entry.blockUntil) {
      return {
        allowed: false,
        remainingRequests: 0,
        resetTime: entry.windowStart + this.config.windowMs,
        retryAfter: Math.ceil((entry.blockUntil - now) / 1000),
        totalRequests: entry.requests,
        blockUntil: entry.blockUntil,
      };
    }
    return null;
  }

  /**
   * Reset window if expired
   */
  private resetWindowIfExpired(entry: RateLimitEntry, now: number): void {
    if (now - entry.windowStart >= this.config.windowMs) {
      const wasBlocked = entry.blockUntil && now < entry.blockUntil;
      entry.requests = 0;
      entry.windowStart = now;
      entry.burstUsed = 0;

      if (!wasBlocked) {
        delete entry.blockUntil;
      }
    }
  }

  /**
   * Check and handle burst requests
   */
  private checkBurstAllowance(
    entry: RateLimitEntry,
    now: number,
    key: string
  ): RateLimitResult | null {
    if (!this.config.enableBurst || entry.burstUsed === undefined) {
      return null;
    }

    const timeSinceLastRequest = now - entry.lastRequest;
    const burstAvailable = this.config.burstLimit - (entry.burstUsed || 0);

    if (
      entry.requests >= this.config.maxRequests &&
      burstAvailable > 0 &&
      timeSinceLastRequest < 1000
    ) {
      entry.burstUsed = (entry.burstUsed || 0) + 1;
      entry.lastRequest = now;
      entry.requests++;

      logger.debug('Burst request allowed', {
        key,
        requests: entry.requests,
        burstUsed: entry.burstUsed,
        burstLimit: this.config.burstLimit,
      });

      return {
        allowed: true,
        remainingRequests: 0,
        resetTime: entry.windowStart + this.config.windowMs,
        totalRequests: entry.requests,
      };
    }

    return null;
  }

  /**
   * Handle rate limit exceeded
   */
  private handleRateLimitExceeded(
    entry: RateLimitEntry,
    key: string
  ): RateLimitResult {
    let blockUntil: number | undefined;

    if (this.config.blockDuration > 0) {
      const windowEnd = entry.windowStart + this.config.windowMs;
      blockUntil = windowEnd + this.config.blockDuration;
      entry.blockUntil = blockUntil;
    }

    logger.warn('Rate limit exceeded', {
      key,
      requests: entry.requests,
      maxRequests: this.config.maxRequests,
      windowMs: this.config.windowMs,
      blockDuration: this.config.blockDuration,
      blockUntil,
    });

    return {
      allowed: false,
      remainingRequests: 0,
      resetTime: entry.windowStart + this.config.windowMs,
      retryAfter: Math.ceil(this.config.windowMs / 1000),
      totalRequests: entry.requests,
      blockUntil,
    };
  }

  /**
   * Check if a request is allowed under the rate limit
   */
  check(args: any = {}): RateLimitResult {
    const key = this.config.keyGenerator(args);
    const now = Date.now();

    const entry = this.getOrCreateEntry(key, now);

    // Check if we're in a block period
    const blockResult = this.checkBlockStatus(entry, now);
    if (blockResult) return blockResult;

    // Reset window if expired
    this.resetWindowIfExpired(entry, now);

    // Check burst allowance
    const burstResult = this.checkBurstAllowance(entry, now, key);
    if (burstResult) return burstResult;

    // Check normal rate limit
    if (entry.requests >= this.config.maxRequests) {
      return this.handleRateLimitExceeded(entry, key);
    }

    // Allow the request
    entry.requests++;
    entry.lastRequest = now;

    return {
      allowed: true,
      remainingRequests: Math.max(0, this.config.maxRequests - entry.requests),
      resetTime: entry.windowStart + this.config.windowMs,
      totalRequests: entry.requests,
    };
  }

  /**
   * Record a request result (for conditional counting)
   */
  record(args: any = {}, success: boolean = true): void {
    const key = this.config.keyGenerator(args);
    const entry = this.entries.get(key);

    if (!entry) return;

    // Adjust count based on skip configuration
    if (
      (success && this.config.skipSuccessfulRequests) ||
      (!success && this.config.skipFailedRequests)
    ) {
      entry.requests = Math.max(0, entry.requests - 1);
      logger.debug('Request not counted towards rate limit', {
        key,
        success,
        newCount: entry.requests,
      });
    }
  }

  /**
   * Get current rate limit status
   */
  getStatus(args: any = {}): RateLimitResult {
    const key = this.config.keyGenerator(args);
    const entry = this.entries.get(key);
    const now = Date.now();

    if (!entry) {
      return {
        allowed: true,
        remainingRequests: this.config.maxRequests,
        resetTime: now + this.config.windowMs,
        totalRequests: 0,
      };
    }

    const windowTimeLeft = entry.windowStart + this.config.windowMs - now;
    const isInWindow = windowTimeLeft > 0;

    return {
      allowed: isInWindow ? entry.requests < this.config.maxRequests : true,
      remainingRequests: isInWindow
        ? Math.max(0, this.config.maxRequests - entry.requests)
        : this.config.maxRequests,
      resetTime: isInWindow
        ? entry.windowStart + this.config.windowMs
        : now + this.config.windowMs,
      totalRequests: entry.requests,
      blockUntil: entry.blockUntil,
    };
  }

  /**
   * Reset rate limit for a specific key
   */
  reset(args: any = {}): void {
    const key = this.config.keyGenerator(args);
    this.entries.delete(key);
    logger.debug('Rate limit reset', { key });
  }

  /**
   * Clean up expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    let cleanedCount = 0;

    for (const [key, entry] of this.entries.entries()) {
      const windowExpired = now - entry.windowStart >= this.config.windowMs;
      const blockExpired = !entry.blockUntil || now >= entry.blockUntil;

      if (windowExpired && blockExpired) {
        this.entries.delete(key);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      logger.debug('Cleaned up expired rate limit entries', {
        cleanedCount,
        remainingEntries: this.entries.size,
      });
    }
  }

  /**
   * Get statistics about current rate limiting state
   */
  getStats(): {
    totalEntries: number;
    activeWindows: number;
    blockedEntries: number;
    memoryUsage: number;
  } {
    const now = Date.now();
    let activeWindows = 0;
    let blockedEntries = 0;

    for (const entry of this.entries.values()) {
      if (now - entry.windowStart < this.config.windowMs) {
        activeWindows++;
      }
      if (entry.blockUntil && now < entry.blockUntil) {
        blockedEntries++;
      }
    }

    return {
      totalEntries: this.entries.size,
      activeWindows,
      blockedEntries,
      memoryUsage: this.entries.size * 200, // Approximate bytes per entry
    };
  }

  /**
   * Destroy the rate limiter and clean up resources
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    this.entries.clear();
    logger.debug('Rate limiter destroyed');
  }
}

// Re-export everything from RateLimiterManager for backward compatibility
export {
  RATE_LIMIT_CONFIGS,
  RateLimiterManager,
  rateLimiterManager,
  createRateLimitMiddleware,
  RateLimit,
} from './RateLimiterManager';
