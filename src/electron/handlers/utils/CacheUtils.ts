// SPDX-License-Identifier: EUPL-1.2
/**
 * Cache utilities for IPC handlers
 * Provides caching functionality with TTL support for handler operations
 */

import { logger } from '../../../utils/logger';

// Type definitions
export interface CacheConfig {
  enableCaching?: boolean;
  cacheTTL?: number; // Time to live in milliseconds
}

export interface CacheContext {
  eventName: string;
  args: any[];
  config?: CacheConfig;
}

interface CacheEntry {
  data: any;
  timestamp: number;
  ttl: number;
}

export interface CacheStats {
  totalEntries: number;
  activeEntries: number;
  expiredEntries: number;
}

/**
 * HandlerCacheManager - Static class for managing handler cache
 */
export class HandlerCacheManager {
  private static cache: Map<string, CacheEntry> = new Map();
  private static hits = 0;
  private static misses = 0;
  private static readonly DEFAULT_TTL = 300000; // 300 seconds (5 minutes)

  /**
   * Generates a consistent cache key from event name and arguments
   * @param eventName - IPC event name
   * @param args - Event arguments
   * @returns Cache key string
   */
  static getCacheKey(eventName: string, args: any[]): string {
    // Normalize event name (entity:create -> contact:create)
    const normalizedEvent = eventName.replace('entity:', 'contact:');

    // Serialize arguments to JSON
    const argsString = JSON.stringify(args);

    return `${normalizedEvent}:${argsString}`;
  }

  /**
   * Retrieves cached result if available and not expired
   * @param context - Cache context
   * @returns Cached data or null
   */
  static getCachedResult(context: CacheContext): any | null {
    // Check if caching is enabled
    if (!context.config?.enableCaching) {
      return null;
    }

    const key = this.getCacheKey(context.eventName, context.args);
    const entry = this.cache.get(key);

    // No cache entry exists
    if (!entry) {
      this.misses++;
      return null;
    }

    // Check if entry is expired
    const now = Date.now();
    const age = now - entry.timestamp;

    if (age > entry.ttl) {
      // Entry expired, remove it
      this.cache.delete(key);
      this.misses++;
      return null;
    }

    // Valid cache hit
    this.hits++;
    logger.debug(`Cache hit for ${context.eventName}`);
    return entry.data;
  }

  /**
   * Sets a cached result with TTL
   * @param context - Cache context
   * @param data - Data to cache
   */
  static setCachedResult(context: CacheContext, data: any): void {
    // Only cache if enabled
    if (!context.config?.enableCaching) {
      return;
    }

    const key = this.getCacheKey(context.eventName, context.args);
    const ttl = context.config.cacheTTL ?? this.DEFAULT_TTL;

    const entry: CacheEntry = {
      data,
      timestamp: Date.now(),
      ttl,
    };

    this.cache.set(key, entry);

    // Format TTL for logging (convert ms to seconds)
    const ttlSeconds = `${Math.floor(ttl / 1000)}s`;
    logger.debug(`Cached result for ${context.eventName}`, {
      key,
      ttl: ttlSeconds,
    });
  }

  /**
   * Clears cached entries, optionally matching a pattern
   * @param pattern - Optional pattern to match cache keys
   */
  static clearCache(pattern?: string): void {
    // Handle undefined/null (clear all) vs empty string (no-op)
    if (pattern === undefined || pattern === null) {
      // Clear all entries
      this.cache.clear();
      this.hits = 0;
      this.misses = 0;
      logger.info('All handler cache cleared');
      return;
    }

    // Empty pattern - don't clear anything
    if (pattern.length === 0) {
      return;
    }

    const keysToDelete: string[] = [];
    for (const key of this.cache.keys()) {
      if (key.includes(pattern)) {
        keysToDelete.push(key);
      }
    }

    for (const key of keysToDelete) {
      this.cache.delete(key);
    }

    logger.info('Handler cache cleared', { pattern });
  }

  /**
   * Removes expired cache entries
   * @returns Number of entries removed
   */
  static cleanupExpiredEntries(): number {
    const now = Date.now();
    let removed = 0;

    for (const [key, entry] of this.cache.entries()) {
      const age = now - entry.timestamp;
      if (age > entry.ttl) {
        this.cache.delete(key);
        removed++;
      }
    }

    if (removed > 0) {
      logger.debug(`Cleaned up ${removed} expired cache entries`);
    }

    return removed;
  }

  /**
   * Gets cache statistics
   * @returns Cache statistics object
   */
  static getCacheStats(): CacheStats {
    const now = Date.now();
    let activeEntries = 0;
    let expiredEntries = 0;

    for (const entry of this.cache.values()) {
      const age = now - entry.timestamp;
      if (age > entry.ttl) {
        expiredEntries++;
      } else {
        activeEntries++;
      }
    }

    return {
      totalEntries: this.cache.size,
      activeEntries,
      expiredEntries,
    };
  }
}

/**
 * Executes a handler operation with caching support
 * @param context - Cache context
 * @param operation - Async operation to execute
 * @returns Operation result (from cache or fresh execution)
 */
export async function executeWithCaching<T>(
  context: CacheContext,
  operation: () => Promise<T>
): Promise<T> {
  // Try to get cached result
  const cachedResult = HandlerCacheManager.getCachedResult(context);

  if (cachedResult !== null) {
    return cachedResult;
  }

  // Execute operation
  const result = await operation();

  // Cache the result if caching is enabled
  if (context.config?.enableCaching) {
    HandlerCacheManager.setCachedResult(context, result);
  }

  return result;
}
