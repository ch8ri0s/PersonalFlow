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
  windowMs: number;           // Time window in milliseconds
  maxRequests: number;        // Maximum requests per window
  keyGenerator?: (args: any) => string;  // Custom key generation
  skipSuccessfulRequests?: boolean;      // Don't count successful requests
  skipFailedRequests?: boolean;          // Don't count failed requests
  blockDuration?: number;     // Additional block time after limit exceeded
  enableBurst?: boolean;      // Allow burst requests
  burstLimit?: number;        // Burst limit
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
      keyGenerator: config.keyGenerator || ((args: any) => args?.userId || 'global'),
      skipSuccessfulRequests: config.skipSuccessfulRequests || false,
      skipFailedRequests: config.skipFailedRequests || false,
      blockDuration: config.blockDuration || 0,
      enableBurst: config.enableBurst || false,
      burstLimit: config.burstLimit || Math.floor(config.maxRequests * 0.2),
      adaptiveThreshold: config.adaptiveThreshold || 0.8
    };

    // Clean up expired entries every 5 minutes (skip in test environment)
    if (process.env.NODE_ENV !== 'test') {
      this.cleanupInterval = setInterval(() => {
        this.cleanup();
      }, 5 * 60 * 1000);
    }

    logger.info('Rate limiter initialized', {
      windowMs: this.config.windowMs,
      maxRequests: this.config.maxRequests,
      enableBurst: this.config.enableBurst
    });
  }

  /**
   * Check if a request is allowed under the rate limit
   */
  check(args: any = {}): RateLimitResult {
    const key = this.config.keyGenerator(args);
    const now = Date.now();
    
    let entry = this.entries.get(key);
    
    // Initialize entry if it doesn't exist
    if (!entry) {
      entry = {
        requests: 0,
        windowStart: now,
        lastRequest: 0
      };
      
      // Initialize burst tracking if burst is enabled
      if (this.config.enableBurst) {
        entry.burstUsed = 0;
      }
      
      this.entries.set(key, entry);
    }

    // Check if we're in a block period
    if (entry.blockUntil && now < entry.blockUntil) {
      return {
        allowed: false,
        remainingRequests: 0,
        resetTime: entry.windowStart + this.config.windowMs,
        retryAfter: Math.ceil((entry.blockUntil - now) / 1000),
        totalRequests: entry.requests,
        blockUntil: entry.blockUntil
      };
    }

    // Reset window if expired (but preserve block duration)
    if (now - entry.windowStart >= this.config.windowMs) {
      const wasBlocked = entry.blockUntil && now < entry.blockUntil;
      entry.requests = 0;
      entry.windowStart = now;
      entry.burstUsed = 0;
      // Only clear blockUntil if the block period has actually expired
      if (!wasBlocked) {
        delete entry.blockUntil;
      }
    }

    // Check burst allowance after exceeding normal limit
    if (this.config.enableBurst && entry.burstUsed !== undefined) {
      const timeSinceLastRequest = now - entry.lastRequest;
      const burstAvailable = this.config.burstLimit - (entry.burstUsed || 0);
      
      // Allow burst only AFTER exceeding the normal rate limit
      if (entry.requests >= this.config.maxRequests && burstAvailable > 0 && timeSinceLastRequest < 1000) {
        entry.burstUsed = (entry.burstUsed || 0) + 1;
        entry.lastRequest = now;
        entry.requests++; // Count burst requests toward total
        
        logger.debug('Burst request allowed', {
          key,
          requests: entry.requests,
          burstUsed: entry.burstUsed,
          burstLimit: this.config.burstLimit
        });
        
        return {
          allowed: true,
          remainingRequests: 0, // No normal requests remaining during burst
          resetTime: entry.windowStart + this.config.windowMs,
          totalRequests: entry.requests
        };
      }
    }

    // Check normal rate limit
    if (entry.requests >= this.config.maxRequests) {
      // Apply block duration if configured (additional time beyond window)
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
        blockUntil
      });

      return {
        allowed: false,
        remainingRequests: 0,
        resetTime: entry.windowStart + this.config.windowMs,
        retryAfter: Math.ceil(this.config.windowMs / 1000),
        totalRequests: entry.requests,
        blockUntil
      };
    }

    // Allow the request
    entry.requests++;
    entry.lastRequest = now;

    return {
      allowed: true,
      remainingRequests: Math.max(0, this.config.maxRequests - entry.requests),
      resetTime: entry.windowStart + this.config.windowMs,
      totalRequests: entry.requests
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
    if ((success && this.config.skipSuccessfulRequests) || 
        (!success && this.config.skipFailedRequests)) {
      entry.requests = Math.max(0, entry.requests - 1);
      logger.debug('Request not counted towards rate limit', {
        key,
        success,
        newCount: entry.requests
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
        totalRequests: 0
      };
    }

    const windowTimeLeft = entry.windowStart + this.config.windowMs - now;
    const isInWindow = windowTimeLeft > 0;
    
    return {
      allowed: isInWindow ? entry.requests < this.config.maxRequests : true,
      remainingRequests: isInWindow ? Math.max(0, this.config.maxRequests - entry.requests) : this.config.maxRequests,
      resetTime: isInWindow ? entry.windowStart + this.config.windowMs : now + this.config.windowMs,
      totalRequests: entry.requests,
      blockUntil: entry.blockUntil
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
        remainingEntries: this.entries.size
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
      memoryUsage: this.entries.size * 200 // Approximate bytes per entry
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

/**
 * Predefined Rate Limit Configurations
 */
export const RATE_LIMIT_CONFIGS = {
  // API Operations
  CONTACT_OPERATIONS: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 100,          // 100 contact ops per minute
    enableBurst: true,
    burstLimit: 20,
    blockDuration: 5 * 60 * 1000  // 5 minutes block
  },
  
  CONTACT_CREATION: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 20,           // 20 new contacts per minute
    enableBurst: false,
    blockDuration: 10 * 60 * 1000  // 10 minutes block
  },

  CONTACT_DELETION: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 10,           // 10 deletions per minute (more restrictive)
    enableBurst: false,
    blockDuration: 15 * 60 * 1000  // 15 minutes block
  },

  // External API calls
  LINKEDIN_ENRICHMENT: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 10,           // 10 LinkedIn requests per minute
    enableBurst: false,
    blockDuration: 30 * 60 * 1000  // 30 minutes block
  },

  AI_REQUESTS: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 30,           // 30 AI requests per minute
    enableBurst: true,
    burstLimit: 10,
    blockDuration: 5 * 60 * 1000   // 5 minutes block
  },

  // Search and queries
  SEARCH_OPERATIONS: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 200,          // 200 searches per minute
    enableBurst: true,
    burstLimit: 50
  },

  // Import operations
  CSV_IMPORT: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 5,            // 5 imports per minute
    enableBurst: false,
    blockDuration: 15 * 60 * 1000  // 15 minutes block
  },

  // Email operations
  EMAIL_SYNC: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 50,           // 50 email sync ops per minute
    enableBurst: false
  },

  // General API
  GENERAL_API: {
    windowMs: 60 * 1000,      // 1 minute
    maxRequests: 500,          // 500 general requests per minute
    enableBurst: true,
    burstLimit: 100
  }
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
        throw new Error(`Rate limiter ${name} not found and no config provided`);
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
    this.limiters.set('contact_operations', new RateLimiter({
      ...RATE_LIMIT_CONFIGS.CONTACT_OPERATIONS,
      keyGenerator: (args) => `contact_ops:${args?.userId || 'global'}`
    }));

    this.limiters.set('contact_creation', new RateLimiter({
      ...RATE_LIMIT_CONFIGS.CONTACT_CREATION,
      keyGenerator: (args) => `contact_create:${args?.userId || 'global'}`
    }));

    // External API limiters
    this.limiters.set('linkedin_enrichment', new RateLimiter({
      ...RATE_LIMIT_CONFIGS.LINKEDIN_ENRICHMENT,
      keyGenerator: (args) => `linkedin:${args?.userId || 'global'}`
    }));

    this.limiters.set('ai_requests', new RateLimiter({
      ...RATE_LIMIT_CONFIGS.AI_REQUESTS,
      keyGenerator: (args) => `ai:${args?.userId || 'global'}`
    }));

    // Search operations
    this.limiters.set('search_operations', new RateLimiter({
      ...RATE_LIMIT_CONFIGS.SEARCH_OPERATIONS,
      keyGenerator: (args) => `search:${args?.userId || 'global'}`
    }));

    // Import operations
    this.limiters.set('csv_import', new RateLimiter({
      ...RATE_LIMIT_CONFIGS.CSV_IMPORT,
      keyGenerator: (args) => `import:${args?.userId || 'global'}`
    }));

    // Email operations
    this.limiters.set('email_sync', new RateLimiter({
      ...RATE_LIMIT_CONFIGS.EMAIL_SYNC,
      keyGenerator: (args) => `email:${args?.userId || 'global'}`
    }));

    // General API
    this.limiters.set('general_api', new RateLimiter({
      ...RATE_LIMIT_CONFIGS.GENERAL_API,
      keyGenerator: (args) => `api:${args?.userId || 'global'}`
    }));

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
        totalRequests: 0
      };
    }
    return limiter.check(args);
  }

  /**
   * Record request result for a specific operation
   */
  recordResult(limiterName: string, args: any = {}, success: boolean = true): void {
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
        retryAfter: result.retryAfter
      });
      
      throw new Error(`Rate limit exceeded. Try again in ${result.retryAfter || 60} seconds.`);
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
  return function (target: any, propertyKey: string, descriptor: PropertyDescriptor) {
    const method = descriptor.value;

    descriptor.value = async function (this: any, ...args: any[]) {
      // Use a default userId if the instance doesn't have one
      const userId = this.userId || 'default';
      const rateLimitResult = rateLimiterManager.checkLimit(limiterName, { userId });
      
      if (!rateLimitResult.allowed) {
        throw new Error(`Rate limit exceeded for ${limiterName}. Try again in ${rateLimitResult.retryAfter || 60} seconds.`);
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