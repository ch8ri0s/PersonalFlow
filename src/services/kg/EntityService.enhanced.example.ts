// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityService with Metrics and Structured Logging Integration
 *
 * This file demonstrates how to integrate metrics and structured logging
 * into EntityService. Copy these patterns into the actual EntityService.ts
 *
 * Key Integration Points:
 * 1. Import metrics and logging utilities
 * 2. Add @TrackMetrics decorator to key methods
 * 3. Use structured logging for important operations
 * 4. Track KG-specific metrics
 * 5. Log cache operations
 */

import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { RequestContext } from '../../types/RequestContext';
import {
  Entity,
  CreateEntityOptions,
  UpdateEntityOptions,
  EntityType,
} from './EntityService.types';

// Import metrics and logging
import {
  TrackMetrics,
  trackKGOperation,
  trackCacheMetrics,
} from '../../utils/metrics';
import { logService, structuredLogger } from '../../utils/logging';

/**
 * Example: Enhanced EntityService with observability
 */
export class EntityServiceEnhanced extends BaseService {
  private entityCache: Map<string, Entity> = new Map();
  private cacheHits = 0;
  private cacheMisses = 0;

  constructor(db: DatabaseService) {
    super('EntityService', db);
  }

  protected async initializeService(): Promise<void> {
    // Log service initialization
    logService.info(
      'EntityService initialized',
      this.createDefaultContext('initialize'),
      {
        service: 'EntityService',
        operation: 'initialize',
        metadata: {
          cacheEnabled: true,
          cacheMaxSize: 1000,
        },
      }
    );
  }

  /**
   * Create a new entity in the Knowledge Graph
   *
   * Integration Pattern:
   * - @TrackMetrics decorator for automatic request/duration tracking
   * - Structured logging for key operations
   * - Manual KG operation tracking
   * - Cache metrics tracking
   */
  @TrackMetrics({
    service: 'EntityService',
    trackDuration: true,
    trackRequests: true,
    trackErrors: true,
  })
  async createEntity(
    options: CreateEntityOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Entity>> {
    const reqContext =
      context || this.createDefaultContext('createEntity', options.userId);

    // Log operation start
    logService.debug('Creating entity', reqContext, {
      service: 'EntityService',
      operation: 'createEntity',
      entityType: options.type,
      metadata: {
        hasName: !!options.name,
        dataSize: JSON.stringify(options.data).length,
        source: options.source || 'manual',
      },
    });

    const startTime = performance.now();

    try {
      // Validation and entity creation logic here...
      const entity: Entity = {
        id: 'uuid-here',
        type: options.type,
        name: options.name || 'default',
        properties: options.data,
        confidence: options.confidence || 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        deleted_at: null,
      };

      // Insert into database...
      // const result = await db.insert(...)

      const duration = performance.now() - startTime;

      // Track KG-specific metrics
      trackKGOperation('create', options.type, duration);

      // Update cache
      this.entityCache.set(entity.id, entity);

      // Track cache metrics
      const hitRate = this.cacheHits / (this.cacheHits + this.cacheMisses || 1);
      trackCacheMetrics('EntityService', this.entityCache.size, hitRate);

      // Log successful creation
      logService.info('Entity created successfully', reqContext, {
        service: 'EntityService',
        operation: 'createEntity',
        entityId: entity.id,
        entityType: entity.type,
        performance: { duration },
        metadata: {
          cached: true,
          cacheSize: this.entityCache.size,
        },
      });

      return {
        success: true,
        data: entity,
      };
    } catch (error) {
      const duration = performance.now() - startTime;

      // Log error with full context
      structuredLogger.error('Failed to create entity', reqContext, {
        error: error as Error,
        service: 'EntityService',
        operation: 'createEntity',
        context: {
          entityType: options.type,
          hasName: !!options.name,
          duration,
        },
      });

      return {
        success: false,
        error: `Failed to create entity: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Get entity by ID with cache
   *
   * Integration Pattern:
   * - Track cache hits/misses
   * - Log cache operations
   * - Measure performance
   */
  @TrackMetrics({
    service: 'EntityService',
    operation: 'getEntity',
    trackDuration: true,
  })
  async getEntity(
    id: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity | null>> {
    const reqContext = context || this.createDefaultContext('getEntity');

    // Check cache first
    const cached = this.entityCache.get(id);
    if (cached) {
      this.cacheHits++;

      // Log cache hit
      logService.debug('Entity cache hit', reqContext, {
        service: 'EntityService',
        operation: 'getEntity',
        entityId: id,
        metadata: {
          cacheHit: true,
          hitRate: this.cacheHits / (this.cacheHits + this.cacheMisses),
        },
      });

      return {
        success: true,
        data: cached,
      };
    }

    this.cacheMisses++;

    const startTime = performance.now();

    try {
      // Fetch from database...
      // const entity = await db.query(...)
      const fetchedEntity: Entity | null = null; // Placeholder

      const duration = performance.now() - startTime;

      if (fetchedEntity !== null) {
        // Update cache
        this.entityCache.set(id, fetchedEntity);

        // Track KG operation (type assertion safe here due to null check)
        trackKGOperation('query', (fetchedEntity as Entity).type, duration);

        logService.debug('Entity fetched from database', reqContext, {
          service: 'EntityService',
          operation: 'getEntity',
          entityId: id,
          entityType: (fetchedEntity as Entity).type,
          performance: { duration },
          metadata: {
            cacheHit: false,
            addedToCache: true,
          },
        });
      } else {
        logService.debug('Entity not found', reqContext, {
          service: 'EntityService',
          operation: 'getEntity',
          entityId: id,
          performance: { duration },
        });
      }

      // Track cache metrics
      const hitRate = this.cacheHits / (this.cacheHits + this.cacheMisses || 1);
      trackCacheMetrics('EntityService', this.entityCache.size, hitRate);

      return {
        success: true,
        data: fetchedEntity,
      };
    } catch (error) {
      structuredLogger.error('Failed to get entity', reqContext, {
        error: error as Error,
        service: 'EntityService',
        operation: 'getEntity',
        context: { entityId: id },
      });

      return {
        success: false,
        error: `Failed to get entity: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Update entity
   *
   * Integration Pattern:
   * - Track updates
   * - Invalidate cache
   * - Log changes
   */
  @TrackMetrics({
    service: 'EntityService',
    trackDuration: true,
    trackRequests: true,
  })
  async updateEntity(
    options: UpdateEntityOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Entity>> {
    const reqContext =
      context || this.createDefaultContext('updateEntity', options.userId);

    logService.debug('Updating entity', reqContext, {
      service: 'EntityService',
      operation: 'updateEntity',
      entityId: options.id,
      metadata: {
        hasNameUpdate: !!options.name,
        hasDataUpdate: !!options.data,
      },
    });

    const startTime = performance.now();

    try {
      // Update logic...
      const entity: Entity = {
        id: options.id,
        type: 'Contact', // Get from existing
        name: options.name || 'updated',
        properties: options.data || null,
        confidence: 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        deleted_at: null,
      };

      const duration = performance.now() - startTime;

      // Track KG operation
      trackKGOperation('update', entity.type, duration);

      // Invalidate cache
      this.entityCache.delete(options.id);

      logService.info('Entity updated successfully', reqContext, {
        service: 'EntityService',
        operation: 'updateEntity',
        entityId: entity.id,
        entityType: entity.type,
        performance: { duration },
        metadata: {
          cacheInvalidated: true,
        },
      });

      return {
        success: true,
        data: entity,
      };
    } catch (error) {
      structuredLogger.error('Failed to update entity', reqContext, {
        error: error as Error,
        service: 'EntityService',
        operation: 'updateEntity',
        context: {
          entityId: options.id,
        },
      });

      return {
        success: false,
        error: `Failed to update entity: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Delete entity
   *
   * Integration Pattern:
   * - Track deletions
   * - Invalidate cache
   * - Log with caution level
   */
  @TrackMetrics({
    service: 'EntityService',
    trackDuration: true,
    trackRequests: true,
  })
  async deleteEntity(
    id: string,
    context?: RequestContext
  ): Promise<ServiceResult<void>> {
    const reqContext = context || this.createDefaultContext('deleteEntity');

    // Log deletion attempt (important for audit)
    logService.warn('Deleting entity', reqContext, {
      service: 'EntityService',
      operation: 'deleteEntity',
      entityId: id,
      metadata: {
        action: 'delete',
        irreversible: true,
      },
    });

    const startTime = performance.now();

    try {
      // Get entity type before deletion
      const entity = this.entityCache.get(id);
      const entityType = entity?.type || 'Unknown';

      // Delete from database...
      // await db.delete(...)

      const duration = performance.now() - startTime;

      // Track KG operation
      trackKGOperation('delete', entityType as EntityType, duration);

      // Remove from cache
      this.entityCache.delete(id);

      logService.info('Entity deleted successfully', reqContext, {
        service: 'EntityService',
        operation: 'deleteEntity',
        entityId: id,
        entityType,
        performance: { duration },
      });

      return {
        success: true,
      };
    } catch (error) {
      structuredLogger.error('Failed to delete entity', reqContext, {
        error: error as Error,
        service: 'EntityService',
        operation: 'deleteEntity',
        context: { entityId: id },
      });

      return {
        success: false,
        error: `Failed to delete entity: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Batch create entities
   *
   * Integration Pattern:
   * - Track batch operations with special helper
   * - Log batch summary
   * - Track individual failures
   */
  @TrackMetrics({
    service: 'EntityService',
    trackDuration: true,
  })
  async batchCreateEntities(
    entities: CreateEntityOptions[],
    context?: RequestContext
  ): Promise<
    ServiceResult<{ successful: number; failed: number; entities: Entity[] }>
  > {
    const reqContext =
      context || this.createDefaultContext('batchCreateEntities');

    logService.info('Starting batch entity creation', reqContext, {
      service: 'EntityService',
      operation: 'batchCreateEntities',
      metadata: {
        batchSize: entities.length,
        entityTypes: [...new Set(entities.map((e) => e.type))],
      },
    });

    const startTime = performance.now();
    const results: Entity[] = [];
    let successCount = 0;
    let failCount = 0;

    try {
      for (const options of entities) {
        try {
          const result = await this.createEntity(options, reqContext);
          if (result.success && result.data) {
            results.push(result.data);
            successCount++;
          } else {
            failCount++;
          }
        } catch {
          failCount++;
        }
      }

      const duration = performance.now() - startTime;

      // Track batch operation metrics
      import('../../utils/metrics').then(({ trackBatchOperation }) => {
        trackBatchOperation({
          operation: 'batchCreateEntities',
          service: 'EntityService',
          batchSize: entities.length,
          duration,
          successCount,
          failureCount: failCount,
        });
      });

      logService.info('Batch entity creation completed', reqContext, {
        service: 'EntityService',
        operation: 'batchCreateEntities',
        performance: { duration },
        metadata: {
          batchSize: entities.length,
          successful: successCount,
          failed: failCount,
          successRate: successCount / entities.length,
          avgTimePerEntity: duration / entities.length,
        },
      });

      return {
        success: true,
        data: {
          successful: successCount,
          failed: failCount,
          entities: results,
        },
      };
    } catch (error) {
      structuredLogger.error('Batch entity creation failed', reqContext, {
        error: error as Error,
        service: 'EntityService',
        operation: 'batchCreateEntities',
        context: {
          batchSize: entities.length,
          processedCount: successCount + failCount,
        },
      });

      return {
        success: false,
        error: `Batch operation failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Get cache statistics
   *
   * Useful for monitoring and debugging
   */
  getCacheStats(): {
    size: number;
    hits: number;
    misses: number;
    hitRate: number;
  } {
    const total = this.cacheHits + this.cacheMisses || 1;
    const hitRate = this.cacheHits / total;

    return {
      size: this.entityCache.size,
      hits: this.cacheHits,
      misses: this.cacheMisses,
      hitRate,
    };
  }

  /**
   * Update cache metrics periodically
   *
   * Call this from a timer or after significant operations
   */
  updateCacheMetrics(): void {
    const stats = this.getCacheStats();
    trackCacheMetrics('EntityService', stats.size, stats.hitRate);

    logService.debug(
      'Cache metrics updated',
      this.createDefaultContext('updateCacheMetrics'),
      {
        service: 'EntityService',
        operation: 'updateCacheMetrics',
        metadata: stats,
      }
    );
  }
}

/**
 * Integration Checklist for EntityService.ts:
 *
 * 1. Add imports:
 *    import { TrackMetrics, trackKGOperation, trackCacheMetrics } from '../../utils/metrics';
 *    import { logService, structuredLogger } from '../../utils/logging';
 *
 * 2. Add @TrackMetrics decorator to these methods:
 *    - createEntity
 *    - getEntity
 *    - updateEntity
 *    - deleteEntity
 *    - batchCreate
 *    - batchUpdate
 *    - batchDelete
 *    - queryEntities
 *
 * 3. Add structured logging:
 *    - logService.info() for successful operations
 *    - logService.debug() for routine operations
 *    - logService.warn() for important actions (deletions)
 *    - structuredLogger.error() for failures
 *
 * 4. Track KG operations:
 *    - trackKGOperation('create', type, duration) after createEntity
 *    - trackKGOperation('update', type, duration) after updateEntity
 *    - trackKGOperation('delete', type, duration) after deleteEntity
 *    - trackKGOperation('query', type, duration) after queries
 *
 * 5. Track cache metrics:
 *    - trackCacheMetrics() after cache operations
 *    - Expose getCacheStats() for monitoring
 *
 * 6. Track batch operations:
 *    - trackBatchOperation() for batch methods
 *
 * 7. Update initializeService():
 *    - Log service initialization with configuration
 *
 * 8. Add periodic cache metrics updates:
 *    - Call updateCacheMetrics() periodically or on-demand
 */
