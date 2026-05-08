// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Embedding Service - Orchestrates embedding generation for KG entities
 * Handles: auto-generation on create/update, background queue, graceful degradation
 */

import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Entity, EntityType } from './EntityService.types';
import type {
  EntityEventHandler,
  EntityEventPayload,
  EntityEventType,
} from './events/EntityEventEmitter';
import type { IEmbeddingProvider } from './embedding/providers/IEmbeddingProvider';
import type { IVectorRepository } from '../../repositories/interfaces/IVectorRepository';
import type { IEntityRepository } from '../../repositories/interfaces/IEntityRepository';
import type { IEntityEmbeddingService } from './interfaces/IEntityEmbeddingService';
import { logger } from '../../utils/logger';
import {
  entityToSearchableText,
  hasSearchableFieldsChanged,
} from '../../utils/entityTextUtils';
import {
  validateEmbeddingGeneration,
  validateEmbeddingText,
  handleEmbeddingFailure,
  handleEmbeddingError,
  storeEmbeddingBuffer,
} from './embedding/EmbeddingGenerationHelpers';
import {
  computeQueueStats,
  storeQueuedEmbedding,
  type QueueStats,
} from './embedding/EmbeddingQueueHelpers';
import { RateLimiter } from './embedding/RateLimiter';
export type {
  EmbeddingGenerationOptions,
  EmbeddingGenerationResult,
  QueuedEmbeddingItem,
  QueueConfig,
} from './EntityEmbeddingService.types';
import type {
  EmbeddingGenerationResult,
  QueuedEmbeddingItem,
  QueueConfig,
} from './EntityEmbeddingService.types';

/**
 * Minimal subscriber surface that EntityEmbeddingService needs from
 * EntityServiceFacade. Narrow-by-design so a future emit-shape change
 * trips the compiler at the call site instead of silently zombie-ing
 * the listener.
 */
export interface EntityEventSubscriber {
  onEntityEvent(event: EntityEventType, handler: EntityEventHandler): void;
}

export class EntityEmbeddingService
  extends BaseService
  implements IEntityEmbeddingService
{
  private readonly provider?: IEmbeddingProvider;
  private vectorRepository?: IVectorRepository;
  private entityRepository?: IEntityRepository;
  private embeddingQueue: Map<string, QueuedEmbeddingItem> = new Map();
  private isProcessing = false;
  private isPaused = false;
  private queueConfig: QueueConfig = {
    maxConcurrency: 3,
    maxRetries: 3,
    rateLimitPerSecond: 10,
    retryDelayMs: 1000,
    retryBackoffMultiplier: 2,
  };
  private rateLimiter: RateLimiter;
  private activeWorkers = 0;
  private workerCrashCount = 0;
  private readonly MAX_WORKER_CRASHES = 5;
  private readonly MAX_WORKERS: number;
  constructor(
    db: IDatabaseAccess,
    provider?: IEmbeddingProvider,
    vectorRepository?: IVectorRepository,
    entityRepository?: IEntityRepository
  ) {
    super('EntityEmbeddingService', db as any);
    this.provider = provider;
    this.vectorRepository = vectorRepository;
    this.entityRepository = entityRepository;
    this.MAX_WORKERS = this.queueConfig.maxConcurrency;
    this.rateLimiter = new RateLimiter(
      this.queueConfig.rateLimitPerSecond,
      this.queueConfig.rateLimitPerSecond
    );
  }
  protected async initializeService(): Promise<void> {
    logger.info('EntityEmbeddingService initialized', {
      hasProvider: !!this.provider,
      hasVectorRepository: !!this.vectorRepository,
    });
  }
  isAvailable(): boolean {
    return !!this.provider && !!this.vectorRepository;
  }
  shouldGenerateEmbedding(entityType: EntityType): boolean {
    const embeddableTypes: EntityType[] = [
      'Contact',
      'Company',
      'Email',
      'Phone',
      'Meeting',
      'Note',
    ];
    return embeddableTypes.includes(entityType);
  }
  entityToSearchableText(entity: Entity): string {
    return entityToSearchableText(entity);
  }
  async generateAndStoreEmbedding(
    entity: Entity
  ): Promise<ServiceResult<EmbeddingGenerationResult>> {
    const result: EmbeddingGenerationResult = {
      entityId: entity.id,
      success: false,
      embeddingGenerated: false,
    };
    try {
      const checkResult = validateEmbeddingGeneration(
        entity,
        this.isAvailable(),
        this.shouldGenerateEmbedding.bind(this)
      );
      if (checkResult) return checkResult;
      const text = this.entityToSearchableText(entity);
      const textValidation = validateEmbeddingText(text, entity);
      if (textValidation) return textValidation;
      logger.debug('Generating embedding', {
        entityId: entity.id,
        entityType: entity.type,
        textLength: text.length,
      });
      let embedding: Float32Array;
      try {
        embedding = await this.provider!.generateEmbedding(text);
      } catch (error) {
        return handleEmbeddingFailure(
          result,
          entity,
          error instanceof Error ? error.message : String(error)
        );
      }
      await storeEmbeddingBuffer(
        entity,
        embedding,
        this.provider!,
        this.entityRepository!
      );
      logger.info('Embedding generated and stored successfully', {
        entityId: entity.id,
        entityType: entity.type,
        dimensions: this.provider!.dimensions,
      });
      return {
        success: true,
        data: {
          ...result,
          success: true,
          embeddingGenerated: true,
        },
      };
    } catch (error) {
      return handleEmbeddingError(result, entity, error as Error);
    }
  }
  async queueEmbeddingGeneration(
    entity: Entity,
    priority: 'high' | 'normal' | 'low' = 'normal'
  ): Promise<void> {
    if (!this.isAvailable() || !this.shouldGenerateEmbedding(entity.type)) {
      throw new Error('Embedding generation not available');
    }
    const text = this.entityToSearchableText(entity);
    if (!text || text.length < 3) {
      throw new Error('Insufficient text for embedding');
    }
    const itemId = `queue-${entity.id}-${Date.now()}`;
    const queueItem: QueuedEmbeddingItem = {
      id: itemId,
      entityId: entity.id,
      entityType: entity.type,
      text,
      priority,
      attempts: 0,
      maxAttempts: this.queueConfig.maxRetries,
      queuedAt: new Date(),
    };
    this.embeddingQueue.set(itemId, queueItem);
    logger.debug('Queued embedding generation', {
      itemId,
      entityId: entity.id,
      priority,
      queueSize: this.embeddingQueue.size,
    });
    if (this.canStartWorker()) {
      this.startWorkers();
    }
  }
  private async processQueue(): Promise<void> {
    this.activeWorkers++;
    try {
      while (this.embeddingQueue.size > 0 && !this.isPaused) {
        const item = this.getNextQueueItem();
        if (!item) break;
        await this.rateLimiter.acquire();
        item.processingStartedAt = new Date();
        item.attempts++;
        await this.processQueueItem(item);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } finally {
      this.activeWorkers--;
    }
  }
  private async processQueueItem(item: QueuedEmbeddingItem): Promise<void> {
    try {
      await this.updateEmbeddingStatus(item.entityId, 'pending');
      let embedding: Float32Array;
      try {
        embedding = await this.provider!.generateEmbedding(item.text);
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        await this.handleQueueItemFailure(item, errorMessage);
        return;
      }
      await storeQueuedEmbedding(
        item,
        embedding,
        this.provider!,
        this.entityRepository!
      );
      await this.updateEmbeddingStatus(item.entityId, 'ready');
      this.embeddingQueue.delete(item.id);
      logger.info('Queue embedding generated successfully', {
        entityId: item.entityId,
        attempts: item.attempts,
      });
    } catch (error) {
      await this.handleQueueItemFailure(item, (error as Error).message);
    }
  }
  private getNextQueueItem(): QueuedEmbeddingItem | null {
    const { getNextQueueItem } = require('./embedding/EmbeddingQueueHelpers');
    return getNextQueueItem(this.embeddingQueue);
  }
  private async handleQueueItemFailure(
    item: QueuedEmbeddingItem,
    errorMessage?: string
  ): Promise<void> {
    item.lastAttemptAt = new Date();
    if (item.attempts >= item.maxAttempts) {
      await this.markQueueItemFailed(item, errorMessage);
    } else {
      await this.scheduleQueueItemRetry(item);
    }
  }
  private async markQueueItemFailed(
    item: QueuedEmbeddingItem,
    errorMessage?: string
  ): Promise<void> {
    await this.updateEmbeddingStatus(item.entityId, 'failed');
    await this.trackEmbeddingError(
      item.entityId,
      item.entityType,
      new Error(errorMessage || 'Max retries exceeded')
    );
    this.embeddingQueue.delete(item.id);
    logger.warn('Queue item failed after max retries', {
      entityId: item.entityId,
      attempts: item.attempts,
      error: errorMessage,
    });
  }
  private async scheduleQueueItemRetry(
    item: QueuedEmbeddingItem
  ): Promise<void> {
    const {
      calculateRetryDelay,
    } = require('./embedding/EmbeddingQueueHelpers');
    const delay = calculateRetryDelay(
      item.attempts,
      this.queueConfig.retryDelayMs,
      this.queueConfig.retryBackoffMultiplier
    );
    logger.debug('Queue item will retry', {
      entityId: item.entityId,
      attempt: item.attempts,
      maxAttempts: item.maxAttempts,
      retryInMs: delay,
    });
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  hasSearchableFieldsChanged(
    oldEntity: Entity,
    newProperties: Record<string, any>
  ): boolean {
    return hasSearchableFieldsChanged(oldEntity, newProperties);
  }
  getQueueStats(): QueueStats {
    return computeQueueStats({
      embeddingQueue: this.embeddingQueue,
      activeWorkers: this.activeWorkers,
      maxWorkers: this.MAX_WORKERS,
      isAvailable: this.isAvailable(),
      isPaused: this.isPaused,
      rateLimiter: this.rateLimiter,
    });
  }
  pauseQueue(): void {
    this.isPaused = true;
    logger.info('Queue processing paused');
  }
  resumeQueue(): void {
    this.isPaused = false;
    logger.info('Queue processing resumed');
    if (this.canStartWorker()) {
      this.startWorkers();
    }
  }
  clearQueue(): number {
    const count = this.embeddingQueue.size;
    this.embeddingQueue.clear();
    logger.info('Queue cleared', { itemsRemoved: count });
    return count;
  }
  updateQueueConfig(config: Partial<QueueConfig>): void {
    this.queueConfig = { ...this.queueConfig, ...config };
    if (config.rateLimitPerSecond) {
      this.rateLimiter = new RateLimiter(
        config.rateLimitPerSecond,
        config.rateLimitPerSecond
      );
    }
    logger.info('Queue configuration updated', this.queueConfig);
  }
  async isHealthy(): Promise<{
    available: boolean;
    transformersHealthy: boolean;
    vectorRepoHealthy: boolean;
    entityRepoHealthy: boolean;
    modelLoaded: boolean;
    details: string;
  }> {
    const { performHealthCheck } =
      await import('./embedding/EmbeddingHealthCheck');
    return performHealthCheck(
      this.provider,
      this.vectorRepository,
      this.entityRepository
    );
  }
  registerEntityEventListeners(entityService: EntityEventSubscriber): void {
    entityService.onEntityEvent(
      'created',
      async (payload: EntityEventPayload) => {
        try {
          await this.handleEntityCreated(payload.entity);
        } catch (error) {
          logger.error('Error handling entity created event for embedding', {
            entityId: payload.entity?.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    );
    entityService.onEntityEvent(
      'updated',
      async (payload: EntityEventPayload) => {
        // updateEntity always emits oldEntity; defensive guard only.
        if (!payload.oldEntity) return;
        try {
          await this.handleEntityUpdated(payload.entity, payload.oldEntity);
        } catch (error) {
          logger.error('Error handling entity updated event for embedding', {
            entityId: payload.entity?.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    );
    logger.info('EntityEmbeddingService registered as event listener', {
      events: ['entity:created', 'entity:updated'],
    });
  }
  private async handleEntityCreated(entity: Entity): Promise<void> {
    const { handleEntityCreated } =
      await import('./embedding/EntityEventHandlers');
    return handleEntityCreated(entity, {
      isAvailable: this.isAvailable(),
      shouldGenerateEmbedding: this.shouldGenerateEmbedding.bind(this),
      updateEmbeddingStatus: this.updateEmbeddingStatus.bind(this),
      queueEmbeddingGeneration: this.queueEmbeddingGeneration.bind(this),
      trackEmbeddingError: this.trackEmbeddingError.bind(this),
    });
  }
  private async handleEntityUpdated(
    entity: Entity,
    oldEntity: Entity
  ): Promise<void> {
    const { handleEntityUpdated } =
      await import('./embedding/EntityEventHandlers');
    return handleEntityUpdated(entity, oldEntity, {
      isAvailable: this.isAvailable(),
      shouldGenerateEmbedding: this.shouldGenerateEmbedding.bind(this),
      updateEmbeddingStatus: this.updateEmbeddingStatus.bind(this),
      queueEmbeddingGeneration: this.queueEmbeddingGeneration.bind(this),
      trackEmbeddingError: this.trackEmbeddingError.bind(this),
      hasSearchableFieldsChanged: this.hasSearchableFieldsChanged.bind(this),
    });
  }
  private canStartWorker(): boolean {
    return (
      this.activeWorkers < this.MAX_WORKERS &&
      this.embeddingQueue.size > 0 &&
      !this.isPaused
    );
  }
  private async startWorkers(): Promise<void> {
    const workersToStart = Math.min(
      this.MAX_WORKERS - this.activeWorkers,
      this.embeddingQueue.size
    );
    for (let i = 0; i < workersToStart; i++) {
      this.processQueue().catch((error) => {
        logger.error('Worker crashed', {
          error: error instanceof Error ? error.message : String(error),
          crashCount: this.workerCrashCount + 1,
          maxCrashes: this.MAX_WORKER_CRASHES,
        });
        this.workerCrashCount++;
        if (
          this.workerCrashCount < this.MAX_WORKER_CRASHES &&
          this.canStartWorker()
        ) {
          this.startWorkers();
        } else if (this.workerCrashCount >= this.MAX_WORKER_CRASHES) {
          logger.error('Too many worker crashes, stopping queue processing', {
            crashCount: this.workerCrashCount,
            remainingItems: this.embeddingQueue.size,
          });
        }
      });
    }
  }
  async updateEmbeddingStatus(
    entityId: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ): Promise<void> {
    if (!this.entityRepository) return;
    const m = await import('./embedding/EmbeddingMetrics');
    return m.updateEmbeddingStatus(this.entityRepository, entityId, status);
  }
  async trackEmbeddingError(
    entityId: string,
    entityType: EntityType,
    error: Error
  ): Promise<void> {
    if (!this.entityRepository) return;
    const m = await import('./embedding/EmbeddingMetrics');
    return m.trackEmbeddingError(
      this.entityRepository,
      entityId,
      entityType,
      error
    );
  }
  async getEmbeddingMetrics(): Promise<{
    totalGenerated: number;
    totalFailed: number;
    failureRate: number;
    pendingCount: number;
  }> {
    if (!this.entityRepository)
      return {
        totalGenerated: 0,
        totalFailed: 0,
        failureRate: 0,
        pendingCount: 0,
      };
    const m = await import('./embedding/EmbeddingMetrics');
    return m.getEmbeddingMetrics(this.entityRepository);
  }
  async getFailedEmbeddings(limit = 100): Promise<Entity[]> {
    if (!this.entityRepository) return [];
    const m = await import('./embedding/EmbeddingMetrics');
    return m.getFailedEmbeddings(this.entityRepository, limit);
  }
  async retryFailedEmbeddings(): Promise<{
    attempted: number;
    succeeded: number;
    failed: number;
  }> {
    const failedEntities = await this.getFailedEmbeddings(100);
    const m = await import('./embedding/EmbeddingMetrics');
    return m.retryFailedEmbeddings(
      failedEntities,
      this.queueEmbeddingGeneration.bind(this)
    );
  }
}
