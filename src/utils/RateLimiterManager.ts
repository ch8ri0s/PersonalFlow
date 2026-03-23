// SPDX-License-Identifier: EUPL-1.2
/**
 * Rate Limiter Manager for handling multiple rate limiters
 */

import { logger } from './logger';
import { RateLimiter, RateLimitConfig, RateLimitResult } from './rateLimiter';

/**
 * Predefined Rate Limit Configurations
 */
export const RATE_LIMIT_CONFIGS = {
  // API Operations
  CONTACT_OPERATIONS: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 100, // 100 contact ops per minute
    enableBurst: true,
    burstLimit: 20,
    blockDuration: 5 * 60 * 1000, // 5 minutes block
  },

  CONTACT_CREATION: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 20, // 20 new contacts per minute
    enableBurst: false,
    blockDuration: 10 * 60 * 1000, // 10 minutes block
  },

  CONTACT_DELETION: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 10, // 10 deletions per minute (more restrictive)
    enableBurst: false,
    blockDuration: 15 * 60 * 1000, // 15 minutes block
  },

  // External API calls
  LINKEDIN_ENRICHMENT: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 10, // 10 LinkedIn requests per minute
    enableBurst: false,
    blockDuration: 30 * 60 * 1000, // 30 minutes block
  },

  AI_REQUESTS: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 30, // 30 AI requests per minute
    enableBurst: true,
    burstLimit: 10,
    blockDuration: 5 * 60 * 1000, // 5 minutes block
  },

  // Search and queries
  SEARCH_OPERATIONS: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 200, // 200 searches per minute
    enableBurst: true,
    burstLimit: 50,
  },

  // Import operations
  CSV_IMPORT: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 5, // 5 imports per minute
    enableBurst: false,
    blockDuration: 15 * 60 * 1000, // 15 minutes block
  },

  // Email operations
  EMAIL_SYNC: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 50, // 50 email sync ops per minute
    enableBurst: false,
  },

  // General API
  GENERAL_API: {
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 500, // 500 general requests per minute
    enableBurst: true,
    burstLimit: 100,
  },
} as const;

/**
 * Rate Limiter Manager for handling multiple rate limiters
 */
export class RateLimiterManager {
  private limiters: Map<string, RateLimiter> = new Map();

  /**
   * Create or get a rate limiter
   */
  getLimiter(name: string, config?: RateLimitConfig): RateLimiter {
    if (!this.limiters.has(name)) {
      if (!config) {
        throw new Error(
          `Rate limiter ${name} not found and no config provided`
        );
      }
      this.limiters.set(name, new RateLimiter(config));
      logger.info(`Created rate limiter: ${name}`);
    }
    return this.limiters.get(name)!;
  }

  /**
   * Initialize predefined rate limiters
   */
  initializePredefinedLimiters(): void {
    // Contact operations
    this.limiters.set(
      'contact_operations',
      new RateLimiter({
        ...RATE_LIMIT_CONFIGS.CONTACT_OPERATIONS,
        keyGenerator: (args) => `contact_ops:${args?.userId || 'global'}`,
      })
    );

    this.limiters.set(
      'contact_creation',
      new RateLimiter({
        ...RATE_LIMIT_CONFIGS.CONTACT_CREATION,
        keyGenerator: (args) => `contact_create:${args?.userId || 'global'}`,
      })
    );

    // External API limiters
    this.limiters.set(
      'linkedin_enrichment',
      new RateLimiter({
        ...RATE_LIMIT_CONFIGS.LINKEDIN_ENRICHMENT,
        keyGenerator: (args) => `linkedin:${args?.userId || 'global'}`,
      })
    );

    this.limiters.set(
      'ai_requests',
      new RateLimiter({
        ...RATE_LIMIT_CONFIGS.AI_REQUESTS,
        keyGenerator: (args) => `ai:${args?.userId || 'global'}`,
      })
    );

    // Search operations
    this.limiters.set(
      'search_operations',
      new RateLimiter({
        ...RATE_LIMIT_CONFIGS.SEARCH_OPERATIONS,
        keyGenerator: (args) => `search:${args?.userId || 'global'}`,
      })
    );

    // Import operations
    this.limiters.set(
      'csv_import',
      new RateLimiter({
        ...RATE_LIMIT_CONFIGS.CSV_IMPORT,
        keyGenerator: (args) => `import:${args?.userId || 'global'}`,
      })
    );

    // Email operations
    this.limiters.set(
      'email_sync',
      new RateLimiter({
        ...RATE_LIMIT_CONFIGS.EMAIL_SYNC,
        keyGenerator: (args) => `email:${args?.userId || 'global'}`,
      })
    );

    // General API
    this.limiters.set(
      'general_api',
      new RateLimiter({
        ...RATE_LIMIT_CONFIGS.GENERAL_API,
        keyGenerator: (args) => `api:${args?.userId || 'global'}`,
      })
    );

    logger.info('Initialized all predefined rate limiters');
  }

  /**
   * Check rate limit for a specific operation
   */
  checkLimit(limiterName: string, args: any = {}): RateLimitResult {
    const limiter = this.limiters.get(limiterName);
    if (!limiter) {
      logger.warn(`Rate limiter ${limiterName} not found, allowing request`);
      return {
        allowed: true,
        remainingRequests: 999,
        resetTime: Date.now() + 60000,
        totalRequests: 0,
      };
    }
    return limiter.check(args);
  }

  /**
   * Record request result for a specific operation
   */
  recordResult(
    limiterName: string,
    args: any = {},
    success: boolean = true
  ): void {
    const limiter = this.limiters.get(limiterName);
    if (limiter) {
      limiter.record(args, success);
    }
  }

  /**
   * Get stats for all rate limiters
   */
  getAllStats(): Record<string, any> {
    const stats: Record<string, any> = {};
    for (const [name, limiter] of this.limiters.entries()) {
      stats[name] = limiter.getStats();
    }
    return stats;
  }

  /**
   * Destroy all rate limiters
   */
  destroy(): void {
    for (const limiter of this.limiters.values()) {
      limiter.destroy();
    }
    this.limiters.clear();
    logger.info('All rate limiters destroyed');
  }
}

// Global rate limiter manager instance
export const rateLimiterManager = new RateLimiterManager();

/**
 * Middleware function for applying rate limiting to handlers
 */
export function createRateLimitMiddleware(limiterName: string) {
  return async (args: any, next: () => Promise<any>): Promise<any> => {
    const result = rateLimiterManager.checkLimit(limiterName, args);

    if (!result.allowed) {
      logger.warn('Rate limit exceeded', {
        limiterName,
        remainingRequests: result.remainingRequests,
        resetTime: result.resetTime,
        retryAfter: result.retryAfter,
      });

      throw new Error(
        `Rate limit exceeded. Try again in ${result.retryAfter || 60} seconds.`
      );
    }

    try {
      const response = await next();
      rateLimiterManager.recordResult(limiterName, args, true);
      return response;
    } catch (error) {
      rateLimiterManager.recordResult(limiterName, args, false);
      throw error;
    }
  };
}

/**
 * Decorator for adding rate limiting to class methods
 */
export function RateLimit(limiterName: string) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const method = descriptor.value;

    descriptor.value = async function (this: any, ...args: any[]) {
      // Use a default userId if the instance doesn't have one
      const userId = this.userId || 'default';
      const rateLimitResult = rateLimiterManager.checkLimit(limiterName, {
        userId,
      });

      if (!rateLimitResult.allowed) {
        throw new Error(
          `Rate limit exceeded for ${limiterName}. Try again in ${rateLimitResult.retryAfter || 60} seconds.`
        );
      }

      try {
        const result = await method.apply(this, args);
        rateLimiterManager.recordResult(limiterName, { userId }, true);
        return result;
      } catch (error) {
        rateLimiterManager.recordResult(limiterName, { userId }, false);
        throw error;
      }
    };

    return descriptor;
  };
}
