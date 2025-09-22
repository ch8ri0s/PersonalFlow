/**
 * LinkedIn Rate Limiter
 *
 * Manages API rate limiting and request throttling to avoid detection
 */

import { logger } from '../../../utils/logger';
import {
  RateLimitConfig,
  LinkedInError,
  LinkedInErrorType,
  DEFAULT_CONFIG
} from './types';

export interface RateLimiterStatus {
  requestsInLastMinute: number;
  requestsInLastHour: number;
  requestsToday: number;
  isRateLimited: boolean;
  nextAllowedRequestTime?: Date;
  backoffLevel: number;
}

interface RequestRecord {
  timestamp: Date;
  endpoint?: string;
  success: boolean;
}

/**
 * Manages rate limiting for LinkedIn API requests
 */
export class LinkedInRateLimiter {
  private config: Required<RateLimitConfig>;
  private requestHistory: RequestRecord[] = [];
  private backoffLevel: number = 0;
  private nextAllowedRequest: Date | null = null;
  private dailyRequestCount: number = 0;
  private lastResetDate: Date;

  constructor(config: RateLimitConfig = {}) {
    this.config = {
      ...DEFAULT_CONFIG.rateLimits,
      ...config
    };

    this.lastResetDate = new Date();
    this.startCleanupTimer();
  }

  /**
   * Check if a request is allowed based on rate limits
   */
  async checkRateLimit(endpoint?: string): Promise<boolean> {
    try {
      // Clean up old records
      this.cleanupHistory();

      // Check if we're in backoff period
      if (this.nextAllowedRequest && new Date() < this.nextAllowedRequest) {
        const waitTime = this.nextAllowedRequest.getTime() - Date.now();
        logger.warn('[RateLimiter] Request blocked - in backoff period', {
          endpoint,
          waitTime,
          backoffLevel: this.backoffLevel
        });
        return false;
      }

      // Check daily limit
      if (this.dailyRequestCount >= this.config.maxRequestsPerDay) {
        logger.warn('[RateLimiter] Daily request limit reached', {
          count: this.dailyRequestCount,
          limit: this.config.maxRequestsPerDay
        });
        this.enforceBackoff('daily_limit');
        return false;
      }

      // Check minute limit
      const requestsInLastMinute = this.getRequestsInTimeWindow(60000);
      if (requestsInLastMinute >= this.config.maxRequestsPerMinute) {
        logger.warn('[RateLimiter] Minute request limit reached', {
          count: requestsInLastMinute,
          limit: this.config.maxRequestsPerMinute
        });
        this.enforceBackoff('minute_limit');
        return false;
      }

      // Check hour limit
      const requestsInLastHour = this.getRequestsInTimeWindow(3600000);
      if (requestsInLastHour >= this.config.maxRequestsPerHour) {
        logger.warn('[RateLimiter] Hourly request limit reached', {
          count: requestsInLastHour,
          limit: this.config.maxRequestsPerHour
        });
        this.enforceBackoff('hour_limit');
        return false;
      }

      logger.debug('[RateLimiter] Request allowed', {
        endpoint,
        minuteCount: requestsInLastMinute,
        hourCount: requestsInLastHour,
        dailyCount: this.dailyRequestCount
      });

      return true;

    } catch (error) {
      logger.error('[RateLimiter] Error checking rate limit:', { error: error instanceof Error ? error.message : String(error) });
      // Be conservative - block request on error
      return false;
    }
  }

  /**
   * Record a request
   */
  recordRequest(endpoint?: string, success: boolean = true): void {
    const record: RequestRecord = {
      timestamp: new Date(),
      endpoint,
      success
    };

    this.requestHistory.push(record);
    this.dailyRequestCount++;

    // If request failed, increase backoff
    if (!success) {
      this.backoffLevel = Math.min(this.backoffLevel + 1, 5);
      this.enforceBackoff('failed_request');
    } else if (this.backoffLevel > 0) {
      // Gradually reduce backoff on successful requests
      this.backoffLevel = Math.max(this.backoffLevel - 0.5, 0);
    }

    logger.debug('[RateLimiter] Request recorded', {
      endpoint,
      success,
      totalRequests: this.requestHistory.length,
      dailyCount: this.dailyRequestCount,
      backoffLevel: this.backoffLevel
    });
  }

  /**
   * Wait for rate limit to clear
   */
  async waitForRateLimit(endpoint?: string): Promise<void> {
    const maxWaitTime = 60000; // 1 minute max wait
    const checkInterval = 1000; // Check every second
    const startTime = Date.now();

    logger.info('[RateLimiter] Waiting for rate limit to clear', { endpoint });

    while (Date.now() - startTime < maxWaitTime) {
      if (await this.checkRateLimit(endpoint)) {
        logger.info('[RateLimiter] Rate limit cleared');
        return;
      }

      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }

    throw new LinkedInError(
      LinkedInErrorType.RATE_LIMITED,
      'Rate limit wait timeout exceeded',
      { endpoint, waitTime: maxWaitTime }
    );
  }

  /**
   * Apply smart delay between requests
   */
  async applyDelay(baseDelay?: number): Promise<void> {
    // Calculate delay based on current load and backoff
    const loadFactor = this.calculateLoadFactor();
    const backoffDelay = this.calculateBackoffDelay();

    const delay = Math.max(
      baseDelay || 1000,
      backoffDelay,
      1000 * loadFactor // Dynamic delay based on load
    );

    // Add random jitter to avoid pattern detection
    const jitter = Math.random() * 500;
    const finalDelay = delay + jitter;

    logger.debug('[RateLimiter] Applying delay', {
      baseDelay,
      loadFactor,
      backoffDelay,
      finalDelay
    });

    await new Promise(resolve => setTimeout(resolve, finalDelay));
  }

  /**
   * Get requests in a time window
   */
  private getRequestsInTimeWindow(windowMs: number): number {
    const cutoff = new Date(Date.now() - windowMs);
    return this.requestHistory.filter(r => r.timestamp > cutoff).length;
  }

  /**
   * Calculate current load factor (0-1)
   */
  private calculateLoadFactor(): number {
    const minuteLoad = this.getRequestsInTimeWindow(60000) / this.config.maxRequestsPerMinute;
    const hourLoad = this.getRequestsInTimeWindow(3600000) / this.config.maxRequestsPerHour;
    const dayLoad = this.dailyRequestCount / this.config.maxRequestsPerDay;

    return Math.max(minuteLoad, hourLoad * 0.5, dayLoad * 0.3);
  }

  /**
   * Calculate backoff delay
   */
  private calculateBackoffDelay(): number {
    if (this.backoffLevel === 0) return 0;

    const baseDelay = 1000; // 1 second base
    const delay = baseDelay * Math.pow(this.config.backoffMultiplier, this.backoffLevel);

    return Math.min(delay, this.config.maxBackoffDelay);
  }

  /**
   * Enforce backoff period
   */
  private enforceBackoff(reason: string): void {
    const backoffTime = this.calculateBackoffDelay();

    if (backoffTime > 0) {
      this.nextAllowedRequest = new Date(Date.now() + backoffTime);

      logger.info('[RateLimiter] Backoff enforced', {
        reason,
        backoffLevel: this.backoffLevel,
        backoffTime,
        nextAllowedRequest: this.nextAllowedRequest
      });
    }
  }

  /**
   * Clean up old request records
   */
  private cleanupHistory(): void {
    const oneHourAgo = new Date(Date.now() - 3600000);

    // Remove records older than 1 hour
    this.requestHistory = this.requestHistory.filter(
      r => r.timestamp > oneHourAgo
    );

    // Reset daily counter if it's a new day
    const today = new Date();
    if (today.getDate() !== this.lastResetDate.getDate()) {
      this.dailyRequestCount = 0;
      this.lastResetDate = today;
      this.backoffLevel = 0; // Reset backoff at day boundary

      logger.info('[RateLimiter] Daily counters reset');
    }
  }

  /**
   * Start periodic cleanup timer
   */
  private startCleanupTimer(): void {
    // Clean up every 5 minutes
    setInterval(() => {
      this.cleanupHistory();
    }, 300000);
  }

  /**
   * Reset all rate limits
   */
  reset(): void {
    this.requestHistory = [];
    this.dailyRequestCount = 0;
    this.backoffLevel = 0;
    this.nextAllowedRequest = null;
    this.lastResetDate = new Date();

    logger.info('[RateLimiter] Rate limits reset');
  }

  /**
   * Force immediate backoff
   */
  forceBackoff(seconds: number): void {
    this.nextAllowedRequest = new Date(Date.now() + seconds * 1000);
    this.backoffLevel = Math.min(this.backoffLevel + 2, 5);

    logger.warn('[RateLimiter] Forced backoff', {
      seconds,
      nextAllowedRequest: this.nextAllowedRequest,
      backoffLevel: this.backoffLevel
    });
  }

  /**
   * Get current status
   */
  getStatus(): RateLimiterStatus {
    this.cleanupHistory();

    return {
      requestsInLastMinute: this.getRequestsInTimeWindow(60000),
      requestsInLastHour: this.getRequestsInTimeWindow(3600000),
      requestsToday: this.dailyRequestCount,
      isRateLimited: !!(this.nextAllowedRequest && new Date() < this.nextAllowedRequest),
      nextAllowedRequestTime: this.nextAllowedRequest || undefined,
      backoffLevel: this.backoffLevel
    };
  }

  /**
   * Update configuration
   */
  updateConfig(config: Partial<RateLimitConfig>): void {
    this.config = {
      ...this.config,
      ...config
    };

    logger.info('[RateLimiter] Configuration updated', this.config);
  }
}