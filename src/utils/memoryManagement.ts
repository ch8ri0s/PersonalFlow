// SPDX-License-Identifier: EUPL-1.2
/**
 * Memory Management Utilities
 *
 * Provides utilities for memory optimization, leak detection, and resource cleanup
 * to improve performance and prevent memory issues in PersonalFlow CRM.
 */

import { logger } from './logger';

/**
 * Interface for objects that can be cleaned up to free memory
 */
export interface Disposable {
  dispose(): void | Promise<void>;
}

/**
 * Interface for objects that can report their memory usage
 */
export interface MemoryUsageReporter {
  getMemoryUsage(): {
    cacheSize: number;
    itemCount: number;
    estimatedMemoryMB: number;
  };
}

/**
 * Resource registry for tracking disposable resources
 * Helps prevent memory leaks by ensuring all resources are properly disposed
 */
class ResourceRegistry {
  private resources: Map<string, Disposable> = new Map();
  private static instance: ResourceRegistry;

  static getInstance(): ResourceRegistry {
    if (!ResourceRegistry.instance) {
      ResourceRegistry.instance = new ResourceRegistry();
    }
    return ResourceRegistry.instance;
  }

  /**
   * Register a disposable resource for tracking
   */
  register(id: string, resource: Disposable): void {
    if (this.resources.has(id)) {
      logger.warn('Replacing existing resource in registry', {
        resourceId: id,
      });
      // Dispose existing resource before replacing
      const existing = this.resources.get(id)!;
      this.disposeResource(existing, id);
    }

    this.resources.set(id, resource);
    logger.debug('Resource registered', {
      resourceId: id,
      totalResources: this.resources.size,
    });
  }

  /**
   * Unregister and dispose a resource
   */
  async unregister(id: string): Promise<void> {
    const resource = this.resources.get(id);
    if (resource) {
      await this.disposeResource(resource, id);
      this.resources.delete(id);
      logger.debug('Resource unregistered', {
        resourceId: id,
        totalResources: this.resources.size,
      });
    }
  }

  /**
   * Dispose all registered resources
   */
  async disposeAll(): Promise<void> {
    const resourceIds = Array.from(this.resources.keys());
    logger.info(`Disposing ${resourceIds.length} registered resources`);

    const disposePromises = resourceIds.map((id) => this.unregister(id));
    await Promise.allSettled(disposePromises);

    this.resources.clear();
    logger.info('All resources disposed');
  }

  /**
   * Get current resource count for monitoring
   */
  getResourceCount(): number {
    return this.resources.size;
  }

  /**
   * List all registered resource IDs
   */
  getResourceIds(): string[] {
    return Array.from(this.resources.keys());
  }

  private async disposeResource(
    resource: Disposable,
    id: string
  ): Promise<void> {
    try {
      await resource.dispose();
    } catch (error) {
      logger.error('Error disposing resource', { resourceId: id, error });
    }
  }
}

/**
 * Memory monitoring utilities
 */
export class MemoryMonitor {
  private static lastMemoryReport: NodeJS.MemoryUsage | null = null;

  /**
   * Get current memory usage statistics
   */
  static getMemoryUsage(): NodeJS.MemoryUsage {
    return process.memoryUsage();
  }

  /**
   * Log current memory usage
   */
  static logMemoryUsage(context: string): void {
    const usage = this.getMemoryUsage();
    const usageMB = {
      rss: Math.round((usage.rss / 1024 / 1024) * 100) / 100,
      heapUsed: Math.round((usage.heapUsed / 1024 / 1024) * 100) / 100,
      heapTotal: Math.round((usage.heapTotal / 1024 / 1024) * 100) / 100,
      external: Math.round((usage.external / 1024 / 1024) * 100) / 100,
    };

    logger.info('Memory usage report', {
      context,
      memoryMB: usageMB,
      heapUtilization:
        Math.round((usage.heapUsed / usage.heapTotal) * 100) + '%',
    });

    this.lastMemoryReport = usage;
  }

  /**
   * Check if memory usage has grown significantly
   */
  static checkMemoryGrowth(context: string, thresholdMB: number = 50): boolean {
    if (!this.lastMemoryReport) {
      this.logMemoryUsage(context);
      return false;
    }

    const current = this.getMemoryUsage();
    const growthMB =
      (current.heapUsed - this.lastMemoryReport.heapUsed) / 1024 / 1024;

    if (growthMB > thresholdMB) {
      logger.warn('Significant memory growth detected', {
        context,
        growthMB: Math.round(growthMB * 100) / 100,
        currentHeapMB: Math.round((current.heapUsed / 1024 / 1024) * 100) / 100,
        threshold: thresholdMB,
      });
      return true;
    }

    return false;
  }

  /**
   * Force garbage collection (if --expose-gc flag is used)
   */
  static forceGarbageCollection(): void {
    if (global.gc) {
      logger.debug('Forcing garbage collection');
      global.gc();
    } else {
      logger.debug('Garbage collection not available (use --expose-gc flag)');
    }
  }
}

/**
 * Memory-efficient batch processor
 * Processes large datasets in smaller chunks to avoid memory overload
 */
export class BatchProcessor<T, R> {
  constructor(
    private batchSize: number = 100,
    private processDelay: number = 0,
    private memoryThresholdMB: number = 100
  ) {}

  /**
   * Process items in batches with memory monitoring
   */
  async processBatches(
    items: T[],
    processor: (batch: T[]) => Promise<R[]>,
    options: {
      onBatchComplete?: (batchIndex: number, results: R[]) => void;
      onMemoryWarning?: (memoryUsageMB: number) => void;
    } = {}
  ): Promise<R[]> {
    if (items.length === 0) return [];

    const results: R[] = [];
    const totalBatches = Math.ceil(items.length / this.batchSize);

    logger.info('Starting batch processing', {
      totalItems: items.length,
      batchSize: this.batchSize,
      totalBatches: totalBatches,
    });

    for (let i = 0; i < items.length; i += this.batchSize) {
      const batchIndex = Math.floor(i / this.batchSize);
      const batch = items.slice(i, i + this.batchSize);

      // Monitor memory usage
      const memoryUsage = MemoryMonitor.getMemoryUsage();
      const heapUsedMB = memoryUsage.heapUsed / 1024 / 1024;

      if (heapUsedMB > this.memoryThresholdMB) {
        logger.warn('Memory threshold exceeded during batch processing', {
          heapUsedMB: Math.round(heapUsedMB),
          threshold: this.memoryThresholdMB,
          batchIndex,
        });

        options.onMemoryWarning?.(heapUsedMB);

        // Force garbage collection if available
        MemoryMonitor.forceGarbageCollection();
      }

      try {
        const batchResults = await processor(batch);
        results.push(...batchResults);

        options.onBatchComplete?.(batchIndex, batchResults);

        logger.debug('Batch processed successfully', {
          batchIndex: batchIndex + 1,
          totalBatches,
          batchSize: batch.length,
          progress: Math.round(((batchIndex + 1) / totalBatches) * 100) + '%',
        });

        // Add delay between batches if specified
        if (this.processDelay > 0 && i + this.batchSize < items.length) {
          await new Promise((resolve) =>
            setTimeout(resolve, this.processDelay)
          );
        }
      } catch (error) {
        logger.error('Batch processing failed', { batchIndex, error });
        throw new Error(`Batch ${batchIndex} failed: ${error}`);
      }
    }

    logger.info('Batch processing completed', {
      totalItems: items.length,
      totalResults: results.length,
      finalMemoryMB: Math.round(
        MemoryMonitor.getMemoryUsage().heapUsed / 1024 / 1024
      ),
    });

    return results;
  }
}

/**
 * TTL Cache with automatic cleanup and memory monitoring
 */
export class TTLCache<K, V> implements Disposable, MemoryUsageReporter {
  private cache = new Map<K, { value: V; expiry: number }>();
  private cleanupInterval: NodeJS.Timeout | null = null;
  private maxSize: number;

  constructor(
    private ttlMs: number = 300000, // 5 minutes default
    maxSize: number = 1000,
    cleanupIntervalMs: number = 60000 // 1 minute cleanup interval
  ) {
    this.maxSize = maxSize;
    this.startCleanupInterval(cleanupIntervalMs);
  }

  set(key: K, value: V): void {
    // Enforce size limit
    if (this.cache.size >= this.maxSize) {
      // Remove oldest entry
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }

    const expiry = Date.now() + this.ttlMs;
    this.cache.set(key, { value, expiry });
  }

  get(key: K): V | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expiry) {
      this.cache.delete(key);
      return null;
    }

    return entry.value;
  }

  delete(key: K): boolean {
    return this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  size(): number {
    return this.cache.size;
  }

  getMemoryUsage() {
    return {
      cacheSize: this.cache.size,
      itemCount: this.cache.size,
      estimatedMemoryMB: this.cache.size * 0.001, // Rough estimate
    };
  }

  private startCleanupInterval(intervalMs: number): void {
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, intervalMs);
  }

  private cleanup(): void {
    const now = Date.now();
    const expiredKeys: K[] = [];

    for (const [key, entry] of this.cache.entries()) {
      if (now > entry.expiry) {
        expiredKeys.push(key);
      }
    }

    for (const key of expiredKeys) {
      this.cache.delete(key);
    }

    if (expiredKeys.length > 0) {
      logger.debug('TTL cache cleanup completed', {
        expiredItems: expiredKeys.length,
        remainingItems: this.cache.size,
      });
    }
  }

  dispose(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.cache.clear();
  }
}

// Export singleton instance
export const resourceRegistry = ResourceRegistry.getInstance();
