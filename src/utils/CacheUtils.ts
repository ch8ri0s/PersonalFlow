// SPDX-License-Identifier: EUPL-1.2
/**
 * Global cache utilities for the application
 * Provides a simple in-memory cache with TTL support
 */

import { logger } from './logger';

/**
 * LRU (Least Recently Used) Cache implementation for prepared statements
 * Provides automatic eviction of least recently used items when capacity is reached
 *
 * @template K - Key type (typically string for SQL queries)
 * @template V - Value type (typically prepared statements)
 */
export class LRUCache<K, V> {
  private cache: Map<K, V>;
  private maxSize: number;
  private hits = 0;
  private misses = 0;

  constructor(maxSize: number = 500) {
    this.cache = new Map();
    this.maxSize = maxSize;
  }

  /**
   * Get value from cache and mark as recently used
   * @param key - Cache key
   * @returns Cached value or undefined if not found
   */
  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, value);
      this.hits++;
    } else {
      this.misses++;
    }
    return value;
  }

  /**
   * Set value in cache, evicting oldest if at capacity
   * @param key - Cache key
   * @param value - Value to cache
   */
  set(key: K, value: V): void {
    // Remove if exists to update position
    this.cache.delete(key);

    // Evict oldest if at capacity
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }

    this.cache.set(key, value);
  }

  /**
   * Clear all cached items
   */
  clear(): void {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
  }

  /**
   * Get current cache size
   */
  get size(): number {
    return this.cache.size;
  }

  /**
   * Get cache statistics
   */
  getStats(): {
    size: number;
    maxSize: number;
    hits: number;
    misses: number;
    hitRate: number;
  } {
    const total = this.hits + this.misses;
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? this.hits / total : 0,
    };
  }
}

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
    logger.debug(
      `Cache set for key: ${key}, expires in ${ttl || this.defaultTTL}ms`
    );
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
      keysToDelete.forEach((key) => this.cache.delete(key));
      logger.debug(
        `Cache cleared for pattern: ${pattern}, removed ${keysToDelete.length} entries`
      );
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
