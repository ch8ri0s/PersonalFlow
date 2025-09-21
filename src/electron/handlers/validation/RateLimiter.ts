/**
 * Rate Limiting for Unified KG Operations
 * 
 * Prevents abuse and DoS attacks by limiting the rate of requests
 */

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  skipSuccessfulHits?: boolean;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  error?: string;
}

/**
 * Simple in-memory rate limiter for KG operations
 */
export class KGRateLimiter {
  private requests = new Map<string, number[]>();
  private config: RateLimitConfig;
  private cleanupInterval: NodeJS.Timeout | null = null; // MEMORY LEAK FIX: Store interval reference

  constructor(config: RateLimitConfig) {
    this.config = {
      skipSuccessfulHits: config.skipSuccessfulHits ?? false,
      windowMs: config.windowMs ?? 60000, // 1 minute default
      maxRequests: config.maxRequests ?? 100, // 100 requests per window default
    };

    // Clean up old entries periodically - MEMORY LEAK FIX: Store reference for cleanup
    this.cleanupInterval = setInterval(() => this.cleanup(), this.config.windowMs);
  }

  /**
   * Check if request is allowed and update counters
   */
  checkLimit(identifier: string): RateLimitResult {
    const now = Date.now();
    const windowStart = now - this.config.windowMs;
    
    // Get existing requests for this identifier
    let requests = this.requests.get(identifier) || [];
    
    // Remove requests outside the window
    requests = requests.filter(timestamp => timestamp > windowStart);
    
    // Check if limit is exceeded
    if (requests.length >= this.config.maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetTime: Math.min(...requests) + this.config.windowMs,
        error: `Rate limit exceeded. Maximum ${this.config.maxRequests} requests per ${this.config.windowMs}ms`
      };
    }

    // Add current request
    requests.push(now);
    this.requests.set(identifier, requests);

    return {
      allowed: true,
      remaining: this.config.maxRequests - requests.length,
      resetTime: now + this.config.windowMs
    };
  }

  /**
   * Clean up old entries to prevent memory leaks
   */
  private cleanup(): void {
    const now = Date.now();
    const windowStart = now - this.config.windowMs;

    for (const [identifier, requests] of this.requests.entries()) {
      const activeRequests = requests.filter(timestamp => timestamp > windowStart);
      
      if (activeRequests.length === 0) {
        this.requests.delete(identifier);
      } else {
        this.requests.set(identifier, activeRequests);
      }
    }
  }

  /**
   * Get current stats for an identifier
   */
  getStats(identifier: string): { current: number; limit: number; window: number } {
    const requests = this.requests.get(identifier) || [];
    const now = Date.now();
    const windowStart = now - this.config.windowMs;
    const activeRequests = requests.filter(timestamp => timestamp > windowStart);

    return {
      current: activeRequests.length,
      limit: this.config.maxRequests,
      window: this.config.windowMs
    };
  }

  /**
   * Reset limits for a specific identifier
   */
  reset(identifier: string): void {
    this.requests.delete(identifier);
  }

  /**
   * Reset all limits
   */
  resetAll(): void {
    this.requests.clear();
  }

  /**
   * Destroy the rate limiter and clean up resources
   * MEMORY LEAK FIX: Properly dispose of setInterval to prevent memory leaks
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.requests.clear();
  }
}