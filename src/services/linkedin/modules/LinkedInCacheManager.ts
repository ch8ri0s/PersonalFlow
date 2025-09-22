/**
 * LinkedIn Cache Manager
 *
 * Manages caching of scraped LinkedIn data to reduce API calls
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { logger } from '../../../utils/logger';
import {
  CacheEntry,
  ScrapedProfile,
  CompanyInfo,
  DEFAULT_CONFIG
} from './types';

export interface CacheConfig {
  cacheDir: string;
  defaultExpiry?: number; // In milliseconds
  maxCacheSize?: number; // In MB
  enableCompression?: boolean;
}

export interface CacheStats {
  totalEntries: number;
  cacheSize: number; // In bytes
  hitRate: number;
  missRate: number;
  oldestEntry?: Date;
  newestEntry?: Date;
}

/**
 * Manages caching for LinkedIn scraping operations
 */
export class LinkedInCacheManager {
  private config: Required<CacheConfig>;
  private cacheIndex: Map<string, { file: string; expiresAt: number }>;
  private stats: {
    hits: number;
    misses: number;
  };

  constructor(config: CacheConfig) {
    this.config = {
      cacheDir: config.cacheDir,
      defaultExpiry: config.defaultExpiry || DEFAULT_CONFIG.scraping.cacheExpiry,
      maxCacheSize: config.maxCacheSize || 100, // 100 MB default
      enableCompression: config.enableCompression || false
    };

    this.cacheIndex = new Map();
    this.stats = {
      hits: 0,
      misses: 0
    };

    // Ensure cache directory exists
    this.ensureCacheDirectory();

    // Load cache index
    this.loadCacheIndex();

    // Start cleanup timer
    this.startCleanupTimer();
  }

  /**
   * Get cached profile data
   */
  async getProfile(profileUrl: string): Promise<ScrapedProfile | null> {
    const key = this.generateKey('profile', profileUrl);
    return this.get<ScrapedProfile>(key);
  }

  /**
   * Cache profile data
   */
  async cacheProfile(
    profileUrl: string,
    profile: ScrapedProfile,
    expiry?: number
  ): Promise<void> {
    const key = this.generateKey('profile', profileUrl);
    await this.set(key, profile, expiry);
  }

  /**
   * Get cached company data
   */
  async getCompany(companyUrl: string): Promise<CompanyInfo | null> {
    const key = this.generateKey('company', companyUrl);
    return this.get<CompanyInfo>(key);
  }

  /**
   * Cache company data
   */
  async cacheCompany(
    companyUrl: string,
    company: CompanyInfo,
    expiry?: number
  ): Promise<void> {
    const key = this.generateKey('company', companyUrl);
    await this.set(key, company, expiry);
  }

  /**
   * Get cached data by key
   */
  private async get<T>(key: string): Promise<T | null> {
    try {
      const indexEntry = this.cacheIndex.get(key);

      if (!indexEntry) {
        this.stats.misses++;
        logger.debug('[CacheManager] Cache miss', { key });
        return null;
      }

      // Check if expired
      if (Date.now() > indexEntry.expiresAt) {
        logger.debug('[CacheManager] Cache entry expired', { key });
        this.deleteCacheFile(indexEntry.file);
        this.cacheIndex.delete(key);
        this.stats.misses++;
        return null;
      }

      const filePath = path.join(this.config.cacheDir, indexEntry.file);

      if (!fs.existsSync(filePath)) {
        logger.warn('[CacheManager] Cache file missing', { key, file: indexEntry.file });
        this.cacheIndex.delete(key);
        this.stats.misses++;
        return null;
      }

      const data = fs.readFileSync(filePath, 'utf8');
      const entry: CacheEntry<T> = JSON.parse(data);

      this.stats.hits++;
      logger.debug('[CacheManager] Cache hit', { key });

      return entry.data;

    } catch (error) {
      logger.error('[CacheManager] Error reading cache', { key, error });
      this.stats.misses++;
      return null;
    }
  }

  /**
   * Set cached data
   */
  private async set<T>(key: string, data: T, expiry?: number): Promise<void> {
    try {
      // Check cache size limit
      await this.checkCacheSize();

      const expiresAt = Date.now() + (expiry || this.config.defaultExpiry);
      const fileName = `${this.hashKey(key)}.json`;
      const filePath = path.join(this.config.cacheDir, fileName);

      const entry: CacheEntry<T> = {
        data,
        timestamp: Date.now(),
        expiresAt,
        key
      };

      fs.writeFileSync(filePath, JSON.stringify(entry, null, 2), 'utf8');

      this.cacheIndex.set(key, {
        file: fileName,
        expiresAt
      });

      logger.debug('[CacheManager] Data cached', { key, expiresAt: new Date(expiresAt) });

    } catch (error) {
      logger.error('[CacheManager] Error writing cache', { key, error });
    }
  }

  /**
   * Generate cache key
   */
  private generateKey(type: string, identifier: string): string {
    return `${type}:${identifier}`;
  }

  /**
   * Hash key for file naming
   */
  private hashKey(key: string): string {
    return crypto.createHash('md5').update(key).digest('hex');
  }

  /**
   * Ensure cache directory exists
   */
  private ensureCacheDirectory(): void {
    if (!fs.existsSync(this.config.cacheDir)) {
      fs.mkdirSync(this.config.cacheDir, { recursive: true });
      logger.info('[CacheManager] Cache directory created', { dir: this.config.cacheDir });
    }
  }

  /**
   * Load cache index from disk
   */
  private loadCacheIndex(): void {
    try {
      const indexPath = path.join(this.config.cacheDir, 'cache.index');

      if (fs.existsSync(indexPath)) {
        const indexData = fs.readFileSync(indexPath, 'utf8');
        const index = JSON.parse(indexData);

        this.cacheIndex = new Map(Object.entries(index));
        logger.info('[CacheManager] Cache index loaded', { entries: this.cacheIndex.size });
      } else {
        logger.info('[CacheManager] No cache index found, starting fresh');
      }
    } catch (error) {
      logger.error('[CacheManager] Failed to load cache index', { error });
      this.cacheIndex = new Map();
    }
  }

  /**
   * Save cache index to disk
   */
  private saveCacheIndex(): void {
    try {
      const indexPath = path.join(this.config.cacheDir, 'cache.index');
      const index = Object.fromEntries(this.cacheIndex);

      fs.writeFileSync(indexPath, JSON.stringify(index, null, 2), 'utf8');
      logger.debug('[CacheManager] Cache index saved', { entries: this.cacheIndex.size });
    } catch (error) {
      logger.error('[CacheManager] Failed to save cache index', { error });
    }
  }

  /**
   * Check and enforce cache size limit
   */
  private async checkCacheSize(): Promise<void> {
    const stats = this.getCacheStats();
    const maxSizeBytes = this.config.maxCacheSize * 1024 * 1024;

    if (stats.cacheSize > maxSizeBytes) {
      logger.info('[CacheManager] Cache size exceeded, cleaning up', {
        currentSize: stats.cacheSize,
        maxSize: maxSizeBytes
      });

      await this.cleanupOldEntries(0.3); // Remove 30% of old entries
    }
  }

  /**
   * Clean up expired entries
   */
  async cleanupExpired(): Promise<number> {
    let cleaned = 0;
    const now = Date.now();

    for (const [key, entry] of this.cacheIndex) {
      if (now > entry.expiresAt) {
        this.deleteCacheFile(entry.file);
        this.cacheIndex.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.saveCacheIndex();
      logger.info('[CacheManager] Cleaned expired entries', { count: cleaned });
    }

    return cleaned;
  }

  /**
   * Clean up old entries by percentage
   */
  async cleanupOldEntries(percentage: number): Promise<number> {
    const entries = Array.from(this.cacheIndex.entries());

    // Sort by expiry time (oldest first)
    entries.sort((a, b) => a[1].expiresAt - b[1].expiresAt);

    const toRemove = Math.floor(entries.length * percentage);
    let cleaned = 0;

    for (let i = 0; i < toRemove; i++) {
      const [key, entry] = entries[i];
      this.deleteCacheFile(entry.file);
      this.cacheIndex.delete(key);
      cleaned++;
    }

    if (cleaned > 0) {
      this.saveCacheIndex();
      logger.info('[CacheManager] Cleaned old entries', { count: cleaned });
    }

    return cleaned;
  }

  /**
   * Delete cache file
   */
  private deleteCacheFile(fileName: string): void {
    try {
      const filePath = path.join(this.config.cacheDir, fileName);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (error) {
      logger.error('[CacheManager] Failed to delete cache file', { fileName, error });
    }
  }

  /**
   * Clear all cache
   */
  async clearAll(): Promise<void> {
    logger.info('[CacheManager] Clearing all cache');

    // Delete all cache files
    for (const [, entry] of this.cacheIndex) {
      this.deleteCacheFile(entry.file);
    }

    // Clear index
    this.cacheIndex.clear();
    this.saveCacheIndex();

    // Reset stats
    this.stats = {
      hits: 0,
      misses: 0
    };

    logger.info('[CacheManager] Cache cleared');
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): CacheStats {
    let totalSize = 0;
    let oldestEntry: Date | undefined;
    let newestEntry: Date | undefined;

    // Calculate cache size
    for (const [, entry] of this.cacheIndex) {
      try {
        const filePath = path.join(this.config.cacheDir, entry.file);
        if (fs.existsSync(filePath)) {
          const stats = fs.statSync(filePath);
          totalSize += stats.size;

          if (!oldestEntry || stats.mtime < oldestEntry) {
            oldestEntry = stats.mtime;
          }
          if (!newestEntry || stats.mtime > newestEntry) {
            newestEntry = stats.mtime;
          }
        }
      } catch {
        // Ignore individual file errors
      }
    }

    const totalRequests = this.stats.hits + this.stats.misses;

    return {
      totalEntries: this.cacheIndex.size,
      cacheSize: totalSize,
      hitRate: totalRequests > 0 ? this.stats.hits / totalRequests : 0,
      missRate: totalRequests > 0 ? this.stats.misses / totalRequests : 0,
      oldestEntry,
      newestEntry
    };
  }

  /**
   * Start periodic cleanup timer
   */
  private startCleanupTimer(): void {
    // Run cleanup every 30 minutes
    setInterval(() => {
      this.cleanupExpired();
    }, 1800000);
  }

  /**
   * Invalidate cache entry
   */
  invalidate(type: 'profile' | 'company', identifier: string): void {
    const key = this.generateKey(type, identifier);
    const entry = this.cacheIndex.get(key);

    if (entry) {
      this.deleteCacheFile(entry.file);
      this.cacheIndex.delete(key);
      logger.info('[CacheManager] Cache invalidated', { key });
    }
  }

  /**
   * Check if entry exists in cache
   */
  has(type: 'profile' | 'company', identifier: string): boolean {
    const key = this.generateKey(type, identifier);
    const entry = this.cacheIndex.get(key);

    if (!entry) return false;

    // Check if expired
    if (Date.now() > entry.expiresAt) {
      this.cacheIndex.delete(key);
      return false;
    }

    return true;
  }

  /**
   * Cleanup resources
   */
  cleanup(): void {
    logger.info('[CacheManager] Cleaning up resources');
    this.saveCacheIndex();
  }
}