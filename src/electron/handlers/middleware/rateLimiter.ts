/**
 * Rate limiting middleware for IPC handlers
 * Prevents abuse and DoS attacks on Electron IPC channels
 */

interface RateLimitConfig {
  windowMs: number;  // Time window in milliseconds
  maxRequests: number;  // Max requests per window
  message?: string;  // Error message when rate limited
}

interface RequestInfo {
  count: number;
  resetTime: number;
}

class RateLimiter {
  private requests = new Map<string, RequestInfo>();
  private cleanupInterval: NodeJS.Timeout;

  constructor() {
    // Clean up expired entries every minute
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, 60000);
  }

  /**
   * Check if request is allowed under rate limit
   */
  isAllowed(
    channel: string,
    userId: string = 'anonymous',
    config: RateLimitConfig
  ): boolean {
    const key = `${channel}:${userId}`;
    const now = Date.now();
    const requestInfo = this.requests.get(key);

    if (!requestInfo || now > requestInfo.resetTime) {
      // New window or expired window
      this.requests.set(key, {
        count: 1,
        resetTime: now + config.windowMs
      });
      return true;
    }

    if (requestInfo.count >= config.maxRequests) {
      // Rate limit exceeded
      return false;
    }

    // Increment counter
    requestInfo.count++;
    return true;
  }

  /**
   * Get rate limit headers for response
   */
  getRateLimitHeaders(
    channel: string,
    userId: string = 'anonymous',
    config: RateLimitConfig
  ): Record<string, number> {
    const key = `${channel}:${userId}`;
    const requestInfo = this.requests.get(key);
    const now = Date.now();

    if (!requestInfo || now > requestInfo.resetTime) {
      return {
        'X-RateLimit-Limit': config.maxRequests,
        'X-RateLimit-Remaining': config.maxRequests - 1,
        'X-RateLimit-Reset': now + config.windowMs
      };
    }

    return {
      'X-RateLimit-Limit': config.maxRequests,
      'X-RateLimit-Remaining': Math.max(0, config.maxRequests - requestInfo.count),
      'X-RateLimit-Reset': requestInfo.resetTime
    };
  }

  /**
   * Clean up expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [key, info] of this.requests.entries()) {
      if (now > info.resetTime) {
        this.requests.delete(key);
      }
    }
  }

  /**
   * Destroy rate limiter and clear intervals
   */
  destroy(): void {
    clearInterval(this.cleanupInterval);
    this.requests.clear();
  }
}

// Default rate limit configurations per handler type
export const RateLimitConfigs: Record<string, RateLimitConfig> = {
  // Entity operations - moderate limits
  'entity:create': { windowMs: 60000, maxRequests: 30 },
  'entity:update': { windowMs: 60000, maxRequests: 60 },
  'entity:delete': { windowMs: 60000, maxRequests: 20 },
  'entity:get': { windowMs: 60000, maxRequests: 100 },

  // Search operations - higher limits for read operations
  'search:semantic': { windowMs: 60000, maxRequests: 50 },
  'search:entities': { windowMs: 60000, maxRequests: 100 },
  'search:duplicates': { windowMs: 60000, maxRequests: 30 },

  // User operations - strict limits
  'user:login': { windowMs: 300000, maxRequests: 5 },  // 5 attempts per 5 minutes
  'user:create': { windowMs: 300000, maxRequests: 3 },  // 3 new users per 5 minutes
  'user:update-password': { windowMs: 300000, maxRequests: 3 },

  // Settings operations - moderate limits
  'settings:get': { windowMs: 60000, maxRequests: 100 },
  'settings:set': { windowMs: 60000, maxRequests: 50 },

  // Workflow operations - lower limits for complex operations
  'workflow:create-contact': { windowMs: 60000, maxRequests: 20 },
  'workflow:merge-entities': { windowMs: 60000, maxRequests: 10 },
  'workflow:bulk-import': { windowMs: 300000, maxRequests: 5 },

  // Intelligence operations - expensive AI operations
  'intelligence:analyze': { windowMs: 60000, maxRequests: 10 },
  'intelligence:suggest': { windowMs: 60000, maxRequests: 20 },

  // Default fallback for unspecified channels
  default: { windowMs: 60000, maxRequests: 60 }
};

// Singleton instance
const rateLimiter = new RateLimiter();

/**
 * Rate limiting middleware function
 */
export function rateLimit(
  channel: string,
  userId?: string,
  customConfig?: RateLimitConfig
): { allowed: boolean; headers: Record<string, number>; message?: string } {
  const config = customConfig || RateLimitConfigs[channel] || RateLimitConfigs.default;
  const allowed = rateLimiter.isAllowed(channel, userId, config);
  const headers = rateLimiter.getRateLimitHeaders(channel, userId, config);

  return {
    allowed,
    headers,
    message: allowed ? undefined : config.message || 'Rate limit exceeded. Please try again later.'
  };
}

/**
 * Express/Koa style middleware wrapper
 */
export function rateLimitMiddleware(customConfig?: RateLimitConfig) {
  return (channel: string, handler: Function) => {
    return async (event: any, ...args: any[]) => {
      // Extract user ID from event if available
      const userId = event?.sender?.userId || 'anonymous';

      const { allowed, message } = rateLimit(channel, userId, customConfig);

      if (!allowed) {
        throw new Error(message);
      }

      return handler(event, ...args);
    };
  };
}

export default rateLimiter;