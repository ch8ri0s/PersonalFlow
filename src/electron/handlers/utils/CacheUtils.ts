/**
 * Cache utilities for handler operations
 * 
 * Extracts caching logic to reduce handler complexity
 * and provide reusable caching functionality.
 */

import { logger } from '../../../utils/logger';

/**
 * Cache entry with expiry
 */
interface CacheEntry {
  data: any;
  expiry: number;
}

/**
 * Cache configuration
 */
export interface CacheConfig {
  enableCaching?: boolean;
  cacheTTL?: number; // Time to live in milliseconds
}

/**
 * Cache operation context
 */
export interface CacheContext {
  eventName: string;
  args: any[];
  config: CacheConfig;
}

/**
 * Cache manager for handler operations
 */
export class HandlerCacheManager {
  private static cache = new Map<string, CacheEntry>();

  /**
   * Generate cache key for handler results
   */
  static getCacheKey(eventName: string, args: any[]): string {
    return `${eventName}:${JSON.stringify(args)}`;
  }

  /**
   * Get cached result if available and not expired
   */
  static getCachedResult(context: CacheContext): any | null {
    if (!context.config.enableCaching) {
      return null;
    }

    const cacheKey = this.getCacheKey(context.eventName, context.args);
    const cached = this.cache.get(cacheKey);

    if (cached && cached.expiry > Date.now()) {
      logger.debug(`Cache hit for ${context.eventName}`);
      return cached.data;
    }

    // Remove expired entry
    if (cached) {
      this.cache.delete(cacheKey);
    }

    return null;
  }

  /**
   * Store result in cache with TTL
   */
  static setCachedResult(context: CacheContext, result: any): void {
    if (!context.config.enableCaching) {
      return;
    }

    const cacheKey = this.getCacheKey(context.eventName, context.args);
    const ttl = context.config.cacheTTL || 300000; // 5 minutes default
    
    this.cache.set(cacheKey, {
      data: result,
      expiry: Date.now() + ttl,
    });

    logger.debug(`Cached result for ${context.eventName}`, { 
      key: cacheKey, 
      ttl: ttl / 1000 + 's' 
    });
  }

  /**
   * Clear cache entries matching pattern
   */
  static clearCache(pattern?: string): void {
    if (pattern !== undefined && pattern !== '') {
      for (const key of this.cache.keys()) {
        if (key.includes(pattern)) {
          this.cache.delete(key);
        }
      }
      logger.info('Handler cache cleared', { pattern });
    } else if (pattern === undefined) {
      this.cache.clear();
      logger.info('All handler cache cleared');
    }
    // Empty string pattern ('') clears nothing - no action needed
  }

  /**
   * Clean up expired cache entries
   */
  static cleanupExpiredEntries(): void {
    const now = Date.now();
    const keysToDelete: string[] = [];

    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiry <= now) {
        keysToDelete.push(key);
      }
    }

    keysToDelete.forEach(key => this.cache.delete(key));

    if (keysToDelete.length > 0) {
      logger.debug(`Cleaned up ${keysToDelete.length} expired cache entries`);
    }
  }

  /**
   * Get cache statistics
   */
  static getCacheStats(): {
    totalEntries: number;
    expiredEntries: number;
    activeEntries: number;
  } {
    const now = Date.now();
    let expiredCount = 0;

    for (const entry of this.cache.values()) {
      if (entry.expiry <= now) {
        expiredCount++;
      }
    }

    return {
      totalEntries: this.cache.size,
      expiredEntries: expiredCount,
      activeEntries: this.cache.size - expiredCount,
    };
  }
}

/**
 * Execute operation with caching support
 */
export async function executeWithCaching<T>(
  context: CacheContext,
  operation: () => Promise<T>
): Promise<T> {
  // Check cache first
  const cachedResult = HandlerCacheManager.getCachedResult(context);
  if (cachedResult !== null) {
    return cachedResult;
  }

  // Execute operation
  const result = await operation();

  // Cache result
  HandlerCacheManager.setCachedResult(context, result);

  return result;
}