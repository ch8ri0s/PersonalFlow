// SPDX-License-Identifier: EUPL-1.2
/**
 * EmbeddingService - Specialized service for embedding generation and storage
 *
 * This service handles:
 * - Generating embeddings for text content using AIProviderManager
 * - Storing embeddings in the database for entities
 * - Batch processing via EmbeddingQueue
 * - Automatic embedding on entity create/update
 * - Change detection for efficient re-embedding
 *
 * Part of the IntelligenceService facade architecture
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { AIProviderManager } from '../../ai/AIProviderManager';
import type { IEntityRepository } from '../../../repositories/interfaces/IEntityRepository';
import type { EmbeddingOptions } from '../IntelligenceService.types';
import type { Entity } from '../EntityService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';
import {
  EmbeddingQueue,
  type EmbeddingQueueStatus,
  type EmbeddingProgressListener,
  type EmbeddingResult,
} from './EmbeddingQueue';
import {
  buildEmbeddingText,
  hasEmbeddableContent,
  detectEmbeddingChange,
} from './embedding';

export class EmbeddingService extends BaseService {
  private readonly EMBEDDING_DIMENSIONS = 384; // Default for all-MiniLM-L6-v2
  private queue: EmbeddingQueue;

  constructor(
    db: IDatabaseAccess,
    private entityService: any, // Will be injected
    private entityRepository: IEntityRepository, // Required: canonical persistence path
    private aiProvider?: AIProviderManager // AI provider abstraction
  ) {
    super('EmbeddingService', db as any);
    this.queue = new EmbeddingQueue();
  }

  /** Inject ActivityRegistryService (Story 15.3) — forwards to queue */
  setActivityRegistry(
    registry: import('../orchestration/ActivityRegistryService').ActivityRegistryService
  ): void {
    this.queue.setActivityRegistry(registry);
  }

  protected async initializeService(): Promise<void> {
    // Set up the queue processor
    this.queue.setProcessor((text) => this.generateEmbedding({ text }));
  }

  /**
   * Generate embeddings for text content
   */
  async generateEmbedding(
    options: EmbeddingOptions
  ): Promise<ServiceResult<Float32Array>> {
    return safeExecute(
      async () => {
        const { text, dimensions = this.EMBEDDING_DIMENSIONS } = options;

        // Use AIProviderManager if available
        if (this.aiProvider) {
          const embedding = await this.aiProvider.generateEmbedding(text);
          // AIProviderManager returns Float32Array | number[]
          return embedding instanceof Float32Array
            ? embedding
            : new Float32Array(embedding);
        }

        // Fallback to simple embedding
        return await this.generateSimpleEmbedding(text, dimensions);
      },
      {
        service: this.serviceName,
        operation: 'generateEmbedding',
      }
    );
  }

  /**
   * Store embedding for an entity
   */
  async storeEmbedding(
    entity_id: string,
    embedding: Float32Array
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const buffer = Buffer.from(embedding.buffer);
        // Canonical metadata-complete path: persist the BLOB plus all
        // provenance metadata, then mark status 'ready'. updateEmbeddingFull
        // does not touch embedding_status, so the explicit call is required
        // to preserve the previous fallback behaviour.
        this.entityRepository.updateEmbeddingFull(entity_id, {
          embedding: buffer,
          embeddingModel: 'local',
          embeddingVersion: '1.0',
          embeddingDimensions: embedding.length,
        });
        await this.entityRepository.updateEmbeddingStatus(entity_id, 'ready');
      },
      {
        service: this.serviceName,
        operation: 'storeEmbedding',
      }
    );
  }

  /**
   * Queue embedding generation for an entity
   *
   * Called automatically on entity create/update
   */
  async queueEntityEmbedding(
    entity: Entity,
    priority = 0
  ): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => {
        // Check if entity has embeddable content
        if (!hasEmbeddableContent(entity)) {
          return '';
        }

        // Mark entity as pending
        await this.updateEmbeddingStatus(entity.id, 'pending');

        // Build text and enqueue
        const text = buildEmbeddingText(entity);
        const requestId = this.queue.enqueue({
          entityId: entity.id,
          entityType: entity.type,
          text,
          priority,
        });

        // Set up result handler to store embedding
        this.queue.getResult(requestId).then(async (result) => {
          if (result.success && result.data?.embedding) {
            await this.storeEmbedding(entity.id, result.data.embedding);
          } else {
            await this.updateEmbeddingStatus(entity.id, 'failed');
            await this.recordEmbeddingError(
              entity.id,
              entity.type,
              result.error || 'Unknown error'
            );
          }
        });

        return requestId;
      },
      {
        service: this.serviceName,
        operation: 'queueEntityEmbedding',
      }
    );
  }

  /**
   * Queue embedding for entity update (with change detection)
   *
   * Only re-generates embedding if key fields changed
   */
  async queueEntityUpdate(
    oldEntity: Entity,
    newEntity: Entity,
    priority = 0
  ): Promise<ServiceResult<string | null>> {
    return safeExecute(
      async () => {
        const changeResult = detectEmbeddingChange(oldEntity, newEntity);

        if (!changeResult.requiresReembedding) {
          return null;
        }

        // Queue re-embedding
        const result = await this.queueEntityEmbedding(newEntity, priority);
        return result.success ? result.data || null : null;
      },
      {
        service: this.serviceName,
        operation: 'queueEntityUpdate',
      }
    );
  }

  /**
   * Queue batch of entities for embedding
   */
  async queueBatch(
    entities: Entity[],
    basePriority = 0
  ): Promise<ServiceResult<string[]>> {
    return safeExecute(
      async () => {
        const requestIds: string[] = [];

        for (const entity of entities) {
          if (hasEmbeddableContent(entity)) {
            const text = buildEmbeddingText(entity);
            const requestId = this.queue.enqueue({
              entityId: entity.id,
              entityType: entity.type,
              text,
              priority: basePriority,
            });
            requestIds.push(requestId);

            // Set up result handler
            this.queue.getResult(requestId).then(async (result) => {
              if (result.success && result.data?.embedding) {
                await this.storeEmbedding(entity.id, result.data.embedding);
              } else {
                await this.updateEmbeddingStatus(entity.id, 'failed');
              }
            });
          }
        }

        return requestIds;
      },
      {
        service: this.serviceName,
        operation: 'queueBatch',
      }
    );
  }

  /**
   * Get embedding queue status
   */
  getQueueStatus(): EmbeddingQueueStatus {
    return this.queue.getStatus();
  }

  /**
   * Get position of request in queue
   */
  getQueuePosition(requestId: string): number {
    return this.queue.getPosition(requestId);
  }

  /**
   * Get result of an embedding request
   */
  getResult(requestId: string): Promise<ServiceResult<EmbeddingResult>> {
    return this.queue.getResult(requestId);
  }

  /**
   * Cancel an embedding request
   */
  cancelRequest(requestId: string): boolean {
    return this.queue.cancel(requestId);
  }

  /**
   * Add a progress listener
   */
  addProgressListener(listener: EmbeddingProgressListener): void {
    this.queue.addProgressListener(listener);
  }

  /**
   * Remove a progress listener
   */
  removeProgressListener(listener: EmbeddingProgressListener): void {
    this.queue.removeProgressListener(listener);
  }

  /**
   * Update embedding status in database
   */
  private async updateEmbeddingStatus(
    entityId: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ): Promise<void> {
    await this.entityRepository.updateEmbeddingStatus(entityId, status);
  }

  /**
   * Record embedding error for debugging
   */
  private async recordEmbeddingError(
    entityId: string,
    entityType: string,
    errorMessage: string
  ): Promise<void> {
    try {
      await this.entityRepository.trackEmbeddingError(entityId, entityType, {
        message: errorMessage,
      });
    } catch {
      // Ignore error recording failures
    }
  }

  /**
   * Find entities that need embeddings (none, pending, or failed status)
   */
  async findEntitiesNeedingEmbeddings(
    options: {
      entityTypes?: string[];
      limit?: number;
      includeRetries?: boolean;
    } = {}
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const { entityTypes, limit, includeRetries } = options;
        return this.entityRepository.findNeedingEmbeddings({
          entityTypes,
          limit,
          includeRetries,
        });
      },
      {
        service: this.serviceName,
        operation: 'findEntitiesNeedingEmbeddings',
      }
    );
  }

  /**
   * Backfill embeddings for existing entities
   *
   * Finds entities without embeddings and queues them for generation.
   * This is a one-time operation typically run on startup or via admin action.
   */
  async backfillEmbeddings(
    options: {
      entityTypes?: string[];
      batchSize?: number;
      maxTotal?: number;
      priority?: number;
    } = {}
  ): Promise<ServiceResult<{ queued: number; skipped: number }>> {
    return safeExecute(
      async () => {
        const {
          entityTypes = ['Contact', 'Company'],
          batchSize = 50,
          maxTotal = 500,
          priority = -1, // Low priority for backfill
        } = options;

        let totalQueued = 0;
        let totalSkipped = 0;

        while (totalQueued + totalSkipped < maxTotal) {
          // Find next batch of entities
          const entitiesResult = await this.findEntitiesNeedingEmbeddings({
            entityTypes,
            limit: Math.min(batchSize, maxTotal - totalQueued - totalSkipped),
            includeRetries: false, // Don't retry failed ones in backfill
          });

          if (!entitiesResult.success || !entitiesResult.data?.length) {
            break;
          }

          const entities = entitiesResult.data;

          // Queue each entity
          for (const entity of entities) {
            if (hasEmbeddableContent(entity)) {
              const text = buildEmbeddingText(entity);
              try {
                const requestId = this.queue.enqueue({
                  entityId: entity.id,
                  entityType: entity.type,
                  text,
                  priority,
                });
                totalQueued++;

                // Set up result handler
                this.queue
                  .getResult(requestId)
                  .then(async (result) => {
                    if (result.success && result.data?.embedding) {
                      await this.storeEmbedding(
                        entity.id,
                        result.data.embedding
                      );
                    } else {
                      await this.updateEmbeddingStatus(entity.id, 'failed');
                    }
                  })
                  .catch(() => {
                    // Ignore individual failures
                  });
              } catch {
                // Queue full or other error
                totalSkipped++;
              }
            } else {
              totalSkipped++;
            }
          }

          // If we got fewer than requested, we're done
          if (entities.length < batchSize) {
            break;
          }
        }

        return { queued: totalQueued, skipped: totalSkipped };
      },
      {
        service: this.serviceName,
        operation: 'backfillEmbeddings',
      }
    );
  }

  /**
   * Get embedding coverage statistics
   */
  async getEmbeddingCoverage(
    entityTypes: string[] = ['Contact', 'Company']
  ): Promise<
    ServiceResult<{
      total: number;
      withEmbeddings: number;
      pending: number;
      failed: number;
      none: number;
      coverage: number;
    }>
  > {
    return safeExecute(
      async () => {
        const counts =
          await this.entityRepository.getEmbeddingCoverage(entityTypes);
        const total = counts.total || 0;
        const withEmbeddings = counts.withEmbeddings || 0;

        return {
          ...counts,
          total,
          withEmbeddings,
          coverage: total > 0 ? (withEmbeddings / total) * 100 : 0,
        };
      },
      {
        service: this.serviceName,
        operation: 'getEmbeddingCoverage',
      }
    );
  }

  /**
   * Generate simple embedding for fallback/demo purposes
   * In production, use proper embedding models via TransformersService
   */
  private async generateSimpleEmbedding(
    text: string,
    dimensions: number
  ): Promise<Float32Array> {
    // Simple TF-IDF-like embedding (for demo purposes)
    // In production, use proper embedding models
    const words = text
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 0);
    const embedding = new Float32Array(dimensions);

    for (let i = 0; i < words.length && i < dimensions; i++) {
      // Simple hash-based feature
      let hash = 0;
      for (let j = 0; j < words[i].length; j++) {
        hash = ((hash << 5) - hash + words[i].charCodeAt(j)) & 0xffffffff;
      }
      embedding[i % dimensions] = (hash % 1000) / 1000;
    }

    // Normalize
    const magnitude = Math.sqrt(
      embedding.reduce((sum, val) => sum + val * val, 0)
    );
    if (magnitude > 0) {
      for (let i = 0; i < dimensions; i++) {
        embedding[i] /= magnitude;
      }
    }

    return embedding;
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
