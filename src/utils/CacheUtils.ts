/**
 * Global cache utilities for the application
 * Provides a simple in-memory cache with TTL support
 */

import { logger } from './logger';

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
 * Global cache utility class
 */
export class CacheUtils {
  private static cache = new Map<string, CacheEntry>();
  private static defaultTTL = 5 * 60 * 1000; // 5 minutes default

  /**
   * Initialize cache (for test environments)
   */
  static initialize(): void {
    this.cache = new Map<string, CacheEntry>();
  }

  /**
   * Get cached value by key
   */
  static get(key: string): any | null {
    const entry = this.cache.get(key);

    if (!entry) {
      return null;
    }

    if (entry.expiry > Date.now()) {
      logger.debug(`Cache hit for key: ${key}`);
      return entry.data;
    } else {
      // Entry expired, remove it
      this.cache.delete(key);
      logger.debug(`Cache expired for key: ${key}`);
      return null;
    }
  }

  /**
   * Set cache value with optional TTL
   */
  static set(key: string, value: any, ttl?: number): void {
    const expiry = Date.now() + (ttl || this.defaultTTL);
    this.cache.set(key, { data: value, expiry });
    logger.debug(`Cache set for key: ${key}, expires in ${ttl || this.defaultTTL}ms`);
  }

  /**
   * Check if key exists and is not expired
   */
  static has(key: string): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;

    if (entry.expiry > Date.now()) {
      return true;
    } else {
      this.cache.delete(key);
      return false;
    }
  }

  /**
   * Delete specific cache entry
   */
  static delete(key: string): boolean {
    return this.cache.delete(key);
  }

  /**
   * Clear cache with optional pattern matching
   */
  static clear(pattern?: string): void {
    if (!pattern) {
      this.cache.clear();
      logger.debug('Cache cleared completely');
    } else {
      const keysToDelete: string[] = [];
      for (const key of this.cache.keys()) {
        if (key.includes(pattern)) {
          keysToDelete.push(key);
        }
      }
      keysToDelete.forEach(key => this.cache.delete(key));
      logger.debug(`Cache cleared for pattern: ${pattern}, removed ${keysToDelete.length} entries`);
    }
  }

  /**
   * Get cache statistics
   */
  static getStats(): { size: number; keys: string[] } {
    const now = Date.now();
    const validKeys: string[] = [];

    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiry > now) {
        validKeys.push(key);
      }
    }

    return {
      size: validKeys.length,
      keys: validKeys,
    };
  }

  /**
   * Get all cached values (for debugging)
   */
  static getAll(): Map<string, CacheEntry> {
    return new Map(this.cache);
  }

  /**
   * Clean expired entries
   */
  static cleanup(): number {
    const now = Date.now();
    let removedCount = 0;

    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiry <= now) {
        this.cache.delete(key);
        removedCount++;
      }
    }

    if (removedCount > 0) {
      logger.debug(`Cache cleanup: removed ${removedCount} expired entries`);
    }

    return removedCount;
  }
}