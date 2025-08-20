import { UnifiedContactFormData, DuplicateCheckResult } from '../../../renderer/src/types/UnifiedContactModal';
import { IDeduplicationCache } from './interfaces';
import { DeduplicationConstants } from './constants';
import { logger } from '../../../utils/logger';

/**
 * Cache implementation for deduplication results
 * Reduces redundant processing for similar requests
 */
export class DeduplicationCache implements IDeduplicationCache {
  private cache: Map<string, { result: DuplicateCheckResult; timestamp: number }> = new Map();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(private defaultTtlMinutes = DeduplicationConstants.CACHE.DEFAULT_TTL_MINUTES) {
    this.startCleanupInterval();
  }

  /**
   * Get cached result if not expired
   */
  get(key: string): DuplicateCheckResult | null {
    const cached = this.cache.get(key);
    if (!cached) {
      return null;
    }

    const isExpired = Date.now() - cached.timestamp > this.defaultTtlMinutes * 60 * 1000;
    if (isExpired) {
      this.cache.delete(key);
      return null;
    }

    logger.debug('DeduplicationCache: Cache hit', { key: key.substring(0, 20) + '...' });
    return cached.result;
  }

  /**
   * Set cached result with optional TTL
   */
  set(key: string, result: DuplicateCheckResult, ttlMinutes?: number): void {
    const ttl = ttlMinutes || this.defaultTtlMinutes;
    this.cache.set(key, {
      result: { ...result }, // Deep copy to prevent mutations
      timestamp: Date.now()
    });

    logger.debug('DeduplicationCache: Cache set', { 
      key: key.substring(0, 20) + '...',
      ttlMinutes: ttl,
      hasDuplicates: result.hasDuplicates,
      confidence: result.confidence
    });

    // Prevent cache from growing too large
    if (this.cache.size > DeduplicationConstants.CACHE.MAX_CACHE_SIZE) {
      this.evictOldest();
    }
  }

  /**
   * Clear all cached results
   */
  clear(): void {
    const oldSize = this.cache.size;
    this.cache.clear();
    logger.debug('DeduplicationCache: Cache cleared', { previousSize: oldSize });
  }

  /**
   * Generate cache key for contact data
   */
  generateKey(contactData: UnifiedContactFormData): string {
    const keyData = {
      firstName: contactData.firstName?.toLowerCase(),
      lastName: contactData.lastName?.toLowerCase(),
      emails: contactData.emails
        ?.filter(e => e.value?.trim())
        .map(e => e.value.toLowerCase())
        .sort(),
      phones: contactData.phones
        ?.filter(p => p.value?.trim())
        .map(p => p.value.replace(/\D/g, '')) // Remove non-digits for normalization
        .sort(),
      company: contactData.company?.toLowerCase()
    };

    return Buffer.from(JSON.stringify(keyData)).toString('base64');
  }

  /**
   * Get cache statistics
   */
  getStats(): { size: number; oldestEntry: number | null } {
    const now = Date.now();
    let oldestTimestamp: number | null = null;

    for (const [, { timestamp }] of this.cache) {
      if (oldestTimestamp === null || timestamp < oldestTimestamp) {
        oldestTimestamp = timestamp;
      }
    }

    return {
      size: this.cache.size,
      oldestEntry: oldestTimestamp ? now - oldestTimestamp : null
    };
  }

  /**
   * Start periodic cleanup of expired entries
   */
  private startCleanupInterval(): void {
    this.cleanupInterval = setInterval(() => {
      this.cleanupExpiredEntries();
    }, DeduplicationConstants.CACHE.CLEANUP_INTERVAL_MINUTES * 60 * 1000);
  }

  /**
   * Clean up expired cache entries
   */
  private cleanupExpiredEntries(): void {
    const now = Date.now();
    const expiredKeys: string[] = [];

    for (const [key, { timestamp }] of this.cache) {
      if (now - timestamp > this.defaultTtlMinutes * 60 * 1000) {
        expiredKeys.push(key);
      }
    }

    for (const key of expiredKeys) {
      this.cache.delete(key);
    }

    if (expiredKeys.length > 0) {
      logger.debug('DeduplicationCache: Cleaned up expired entries', { 
        expiredCount: expiredKeys.length,
        remainingSize: this.cache.size
      });
    }
  }

  /**
   * Evict oldest entry when cache is full
   */
  private evictOldest(): void {
    let oldestKey: string | null = null;
    let oldestTimestamp = Date.now();

    for (const [key, { timestamp }] of this.cache) {
      if (timestamp < oldestTimestamp) {
        oldestTimestamp = timestamp;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.cache.delete(oldestKey);
      logger.debug('DeduplicationCache: Evicted oldest entry', { 
        key: oldestKey.substring(0, 20) + '...',
        age: Date.now() - oldestTimestamp
      });
    }
  }

  /**
   * Cleanup resources
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.clear();
  }
}