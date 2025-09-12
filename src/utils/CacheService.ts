/**
 * Cache Service
 * 
 * High-performance caching layer with TTL, LRU eviction, and invalidation strategies
 * for frequently accessed data to reduce database load and improve response times.
 */

import { EventEmitter } from 'events';
import { logger } from './logger';
import crypto from 'crypto';

export interface CacheOptions {
  ttl?: number;
  maxSize?: number;
  updateOnGet?: boolean;
  serialize?: boolean;
  namespace?: string;
}

export interface CacheEntry<T> {
  key: string;
  value: T;
  expires: number;
  created: number;
  accessed: number;
  hits: number;
  size: number;
  tags?: string[];
}

export interface CacheStats {
  hits: number;
  misses: number;
  sets: number;
  deletes: number;
  evictions: number;
  size: number;
  itemCount: number;
  hitRate: number;
}

export interface CacheConfig {
  defaultTTL?: number;
  maxMemoryMB?: number;
  evictionPolicy?: 'lru' | 'lfu' | 'fifo';
  cleanupInterval?: number;
  compressionThreshold?: number;
  enableCompression?: boolean;
}

export class CacheService extends EventEmitter {
  private caches: Map<string, Map<string, CacheEntry<any>>> = new Map();
  private stats: Map<string, CacheStats> = new Map();
  private config: Required<CacheConfig>;
  private cleanupTimer?: NodeJS.Timeout;
  private memorySizeBytes = 0;
  private readonly MAX_KEY_LENGTH = 250;

  constructor(config: CacheConfig = {}) {
    super();
    
    this.config = {
      defaultTTL: config.defaultTTL || 3600000, // 1 hour
      maxMemoryMB: config.maxMemoryMB || 100,
      evictionPolicy: config.evictionPolicy || 'lru',
      cleanupInterval: config.cleanupInterval || 60000, // 1 minute
      compressionThreshold: config.compressionThreshold || 1024, // 1KB
      enableCompression: config.enableCompression !== false
    };

    this.startCleanupTimer();
  }

  /**
   * Get value from cache
   */
  get<T>(namespace: string, key: string): T | undefined {
    const cache = this.getNamespaceCache(namespace);
    const stats = this.getNamespaceStats(namespace);
    const entry = cache.get(key);

    if (!entry) {
      stats.misses++;
      this.emit('cache-miss', { namespace, key });
      return undefined;
    }

    // Check expiration
    if (entry.expires > 0 && Date.now() > entry.expires) {
      cache.delete(key);
      stats.misses++;
      this.memorySizeBytes -= entry.size;
      this.emit('cache-expired', { namespace, key });
      return undefined;
    }

    // Update access info
    entry.accessed = Date.now();
    entry.hits++;
    stats.hits++;

    this.emit('cache-hit', { namespace, key, hits: entry.hits });
    return entry.value as T;
  }

  /**
   * Set value in cache
   */
  set<T>(namespace: string, key: string, value: T, options: CacheOptions = {}): void {
    if (key.length > this.MAX_KEY_LENGTH) {
      key = this.hashKey(key);
    }

    const cache = this.getNamespaceCache(namespace);
    const stats = this.getNamespaceStats(namespace);
    const ttl = options.ttl !== undefined ? options.ttl : this.config.defaultTTL;
    const expires = ttl > 0 ? Date.now() + ttl : 0;

    // Calculate size
    const size = this.calculateSize(value);
    
    // Check memory limit
    if (this.memorySizeBytes + size > this.config.maxMemoryMB * 1024 * 1024) {
      this.evict(namespace, size);
    }

    // Remove old entry if exists
    const oldEntry = cache.get(key);
    if (oldEntry) {
      this.memorySizeBytes -= oldEntry.size;
    }

    // Create new entry
    const entry: CacheEntry<T> = {
      key,
      value,
      expires,
      created: Date.now(),
      accessed: Date.now(),
      hits: 0,
      size,
      tags: options.namespace ? [options.namespace] : []
    };

    cache.set(key, entry);
    this.memorySizeBytes += size;
    stats.sets++;
    stats.size = cache.size;
    stats.itemCount = cache.size;

    this.emit('cache-set', { namespace, key, size, ttl });
  }

  /**
   * Delete value from cache
   */
  delete(namespace: string, key: string): boolean {
    const cache = this.getNamespaceCache(namespace);
    const stats = this.getNamespaceStats(namespace);
    const entry = cache.get(key);

    if (entry) {
      cache.delete(key);
      this.memorySizeBytes -= entry.size;
      stats.deletes++;
      stats.size = cache.size;
      stats.itemCount = cache.size;
      this.emit('cache-delete', { namespace, key });
      return true;
    }

    return false;
  }

  /**
   * Clear entire namespace or specific pattern
   */
  clear(namespace: string, pattern?: string | RegExp): number {
    const cache = this.getNamespaceCache(namespace);
    const stats = this.getNamespaceStats(namespace);
    let cleared = 0;

    if (!pattern) {
      // Clear entire namespace
      for (const entry of cache.values()) {
        this.memorySizeBytes -= entry.size;
      }
      cleared = cache.size;
      cache.clear();
      stats.deletes += cleared;
      stats.size = 0;
      stats.itemCount = 0;
    } else {
      // Clear by pattern
      const regex = pattern instanceof RegExp ? pattern : new RegExp(pattern);
      const keysToDelete: string[] = [];
      
      for (const [key, entry] of cache.entries()) {
        if (regex.test(key)) {
          keysToDelete.push(key);
          this.memorySizeBytes -= entry.size;
        }
      }

      for (const key of keysToDelete) {
        cache.delete(key);
        cleared++;
      }
      
      stats.deletes += cleared;
      stats.size = cache.size;
      stats.itemCount = cache.size;
    }

    this.emit('cache-clear', { namespace, pattern: pattern?.toString(), cleared });
    return cleared;
  }

  /**
   * Check if key exists in cache
   */
  has(namespace: string, key: string): boolean {
    const cache = this.getNamespaceCache(namespace);
    const entry = cache.get(key);
    
    if (!entry) {
      return false;
    }

    // Check expiration
    if (entry.expires > 0 && Date.now() > entry.expires) {
      cache.delete(key);
      this.memorySizeBytes -= entry.size;
      return false;
    }

    return true;
  }

  /**
   * Get or set value with factory function
   */
  async getOrSet<T>(
    namespace: string,
    key: string,
    factory: () => Promise<T> | T,
    options: CacheOptions = {}
  ): Promise<T> {
    // Try to get from cache first
    const cached = this.get<T>(namespace, key);
    if (cached !== undefined) {
      return cached;
    }

    // Generate value using factory
    const value = await factory();
    
    // Store in cache
    this.set(namespace, key, value, options);
    
    return value;
  }

  /**
   * Memoize a function
   */
  memoize<T extends (...args: any[]) => any>(
    fn: T,
    options: CacheOptions & { keyGenerator?: (...args: Parameters<T>) => string } = {}
  ): T {
    const namespace = options.namespace || fn.name || 'memoized';
    const keyGenerator = options.keyGenerator || ((...args) => JSON.stringify(args));

    return ((...args: Parameters<T>) => {
      const key = keyGenerator(...args);
      return this.getOrSet(namespace, key, () => fn(...args), options);
    }) as T;
  }

  /**
   * Invalidate cache by tags
   */
  invalidateByTags(tags: string[]): number {
    let invalidated = 0;

    for (const [namespace, cache] of this.caches.entries()) {
      const keysToDelete: string[] = [];
      
      for (const [key, entry] of cache.entries()) {
        if (entry.tags && tags.some(tag => entry.tags!.includes(tag))) {
          keysToDelete.push(key);
          this.memorySizeBytes -= entry.size;
        }
      }

      for (const key of keysToDelete) {
        cache.delete(key);
        invalidated++;
      }

      if (keysToDelete.length > 0) {
        const stats = this.getNamespaceStats(namespace);
        stats.deletes += keysToDelete.length;
        stats.size = cache.size;
        stats.itemCount = cache.size;
      }
    }

    this.emit('cache-invalidate-tags', { tags, invalidated });
    return invalidated;
  }

  /**
   * Get cache statistics
   */
  getStats(namespace?: string): CacheStats | Map<string, CacheStats> {
    if (namespace) {
      return this.getNamespaceStats(namespace);
    }

    const allStats = new Map<string, CacheStats>();
    for (const ns of this.caches.keys()) {
      allStats.set(ns, this.getNamespaceStats(ns));
    }
    return allStats;
  }

  /**
   * Get memory usage
   */
  getMemoryUsage(): { used: number; max: number; percentage: number } {
    const maxBytes = this.config.maxMemoryMB * 1024 * 1024;
    return {
      used: this.memorySizeBytes,
      max: maxBytes,
      percentage: (this.memorySizeBytes / maxBytes) * 100
    };
  }

  /**
   * Warmup cache with predefined data
   */
  async warmup(
    namespace: string,
    dataLoader: () => Promise<Array<{ key: string; value: any; options?: CacheOptions }>>
  ): Promise<number> {
    const data = await dataLoader();
    let loaded = 0;

    for (const item of data) {
      this.set(namespace, item.key, item.value, item.options || {});
      loaded++;
    }

    this.emit('cache-warmup', { namespace, loaded });
    return loaded;
  }

  // ==================== Private Methods ====================

  /**
   * Get or create namespace cache
   */
  private getNamespaceCache(namespace: string): Map<string, CacheEntry<any>> {
    if (!this.caches.has(namespace)) {
      this.caches.set(namespace, new Map());
      this.stats.set(namespace, {
        hits: 0,
        misses: 0,
        sets: 0,
        deletes: 0,
        evictions: 0,
        size: 0,
        itemCount: 0,
        hitRate: 0
      });
    }
    return this.caches.get(namespace)!;
  }

  /**
   * Get namespace statistics
   */
  private getNamespaceStats(namespace: string): CacheStats {
    if (!this.stats.has(namespace)) {
      this.stats.set(namespace, {
        hits: 0,
        misses: 0,
        sets: 0,
        deletes: 0,
        evictions: 0,
        size: 0,
        itemCount: 0,
        hitRate: 0
      });
    }
    
    const stats = this.stats.get(namespace)!;
    const total = stats.hits + stats.misses;
    stats.hitRate = total > 0 ? (stats.hits / total) * 100 : 0;
    
    return stats;
  }

  /**
   * Evict entries based on policy
   */
  private evict(namespace: string, requiredSpace: number): void {
    const cache = this.getNamespaceCache(namespace);
    const stats = this.getNamespaceStats(namespace);
    let freedSpace = 0;
    
    // Get entries sorted by eviction policy
    const entries = Array.from(cache.values());
    
    switch (this.config.evictionPolicy) {
      case 'lru':
        entries.sort((a, b) => a.accessed - b.accessed);
        break;
      case 'lfu':
        entries.sort((a, b) => a.hits - b.hits);
        break;
      case 'fifo':
        entries.sort((a, b) => a.created - b.created);
        break;
    }

    // Evict entries until we have enough space
    for (const entry of entries) {
      if (freedSpace >= requiredSpace) {
        break;
      }
      
      cache.delete(entry.key);
      freedSpace += entry.size;
      this.memorySizeBytes -= entry.size;
      stats.evictions++;
      
      this.emit('cache-evict', { 
        namespace, 
        key: entry.key, 
        reason: 'memory-pressure',
        policy: this.config.evictionPolicy 
      });
    }
    
    stats.size = cache.size;
    stats.itemCount = cache.size;
  }

  /**
   * Calculate size of value in bytes
   */
  private calculateSize(value: any): number {
    if (value === null || value === undefined) {
      return 0;
    }

    if (typeof value === 'string') {
      return value.length * 2; // UTF-16
    }

    if (typeof value === 'number') {
      return 8;
    }

    if (typeof value === 'boolean') {
      return 4;
    }

    if (value instanceof Buffer) {
      return value.length;
    }

    // For objects and arrays, use JSON stringify
    try {
      return JSON.stringify(value).length * 2;
    } catch {
      return 1024; // Default size for complex objects
    }
  }

  /**
   * Hash long keys
   */
  private hashKey(key: string): string {
    return crypto.createHash('sha256').update(key).digest('hex').substring(0, 32);
  }

  /**
   * Start cleanup timer
   */
  private startCleanupTimer(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, this.config.cleanupInterval);
  }

  /**
   * Cleanup expired entries
   */
  private cleanup(): void {
    const now = Date.now();
    let totalCleaned = 0;

    for (const [namespace, cache] of this.caches.entries()) {
      const keysToDelete: string[] = [];
      
      for (const [key, entry] of cache.entries()) {
        if (entry.expires > 0 && now > entry.expires) {
          keysToDelete.push(key);
          this.memorySizeBytes -= entry.size;
        }
      }

      for (const key of keysToDelete) {
        cache.delete(key);
        totalCleaned++;
      }

      if (keysToDelete.length > 0) {
        const stats = this.getNamespaceStats(namespace);
        stats.deletes += keysToDelete.length;
        stats.size = cache.size;
        stats.itemCount = cache.size;
      }
    }

    if (totalCleaned > 0) {
      logger.debug('Cache cleanup completed', { cleaned: totalCleaned });
      this.emit('cache-cleanup', { cleaned: totalCleaned });
    }
  }

  /**
   * Stop cleanup timer
   */
  stopCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
  }

  /**
   * Clear all caches
   */
  clearAll(): void {
    for (const namespace of this.caches.keys()) {
      this.clear(namespace);
    }
    this.memorySizeBytes = 0;
    this.emit('cache-clear-all');
  }

  /**
   * Destroy cache service
   */
  destroy(): void {
    this.stopCleanup();
    this.clearAll();
    this.removeAllListeners();
  }
}

// Singleton instance
let cacheInstance: CacheService | null = null;

/**
 * Get or create cache service instance
 */
export function getCacheService(config?: CacheConfig): CacheService {
  if (!cacheInstance) {
    cacheInstance = new CacheService(config);
  }
  return cacheInstance;
}

/**
 * Destroy cache service instance
 */
export function destroyCacheService(): void {
  if (cacheInstance) {
    cacheInstance.destroy();
    cacheInstance = null;
  }
}

// Export decorators for easy use
export function Cacheable(options: CacheOptions = {}) {
  return function (target: any, propertyName: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value;
    const cacheNamespace = options.namespace || `${target.constructor.name}.${propertyName}`;
    
    descriptor.value = async function (...args: any[]) {
      const cache = getCacheService();
      const key = JSON.stringify(args);
      
      return cache.getOrSet(
        cacheNamespace,
        key,
        () => originalMethod.apply(this, args),
        options
      );
    };
    
    return descriptor;
  };
}

export function CacheInvalidate(namespace: string, keyPattern?: string | RegExp) {
  return function (target: any, propertyName: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value;
    
    descriptor.value = async function (...args: any[]) {
      const result = await originalMethod.apply(this, args);
      const cache = getCacheService();
      cache.clear(namespace, keyPattern);
      return result;
    };
    
    return descriptor;
  };
}