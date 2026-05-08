// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedding Backfill Service (Story 45.5 / Epic 45)
 *
 * Scans Contact and Company entities lacking an embedding and enqueues
 * them via EntityEmbeddingService.queueEmbeddingGeneration so the existing
 * 3-worker / 10-rps queue does the work. Runs once on app start.
 *
 * Idempotent across restarts: once an entity is enqueued, its
 * embedding_status flips to 'pending' (via queueEmbeddingGeneration's
 * caller chain — see {@link EmbeddingBackfillService.enqueueOne}). The
 * paginated query in EntityRepository.findWithoutEmbeddings excludes
 * pending/ready/failed entities, so the loop terminates naturally as
 * each chunk drains the eligible set.
 *
 * Story 4.1a backfills are NOT auto-retried (status='failed' is excluded)
 * to avoid retry storms on a broken model.
 *
 * UI is never blocked: backfill yields between chunks via
 * {@link interChunkDelayMs} and uses 'low' priority so foreground
 * create/update events from EntityServiceFacade win the queue.
 */
import { logger } from '../../../utils/logger';
import type { Entity, EntityType } from '../EntityService.types';
import type { IEntityRepository } from '../../../repositories/interfaces/IEntityRepository';

export type { EntityEmbeddingService } from '../EntityEmbeddingService';

/**
 * Minimal subscriber surface that the backfill needs from
 * EntityEmbeddingService. Narrow interface so future EntityEmbeddingService
 * refactors trip the compiler at this single call site instead of silently
 * breaking the backfill.
 */
export interface EmbeddingEnqueuer {
  isAvailable(): boolean;
  shouldGenerateEmbedding(type: EntityType): boolean;
  updateEmbeddingStatus(
    id: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ): Promise<void>;
  queueEmbeddingGeneration(
    entity: Entity,
    priority?: 'high' | 'normal' | 'low'
  ): Promise<void>;
}

const BACKFILL_TYPES: readonly EntityType[] = ['Contact', 'Company'] as const;
const DEFAULT_CHUNK_SIZE = 100;
const DEFAULT_INTER_CHUNK_DELAY_MS = 50;
const PROGRESS_LOG_INTERVAL = 50;

export interface BackfillStats {
  queued: number;
  skipped: number;
  byType: Record<string, { queued: number; skipped: number }>;
}

export class EmbeddingBackfillService {
  constructor(
    private readonly entityRepository: IEntityRepository,
    private readonly embeddingService: EmbeddingEnqueuer,
    private readonly chunkSize: number = DEFAULT_CHUNK_SIZE,
    private readonly interChunkDelayMs: number = DEFAULT_INTER_CHUNK_DELAY_MS
  ) {}

  /**
   * Backfill embeddings for all eligible Contact and Company entities.
   * Safe to call multiple times — idempotent via the embedding_status
   * filter in EntityRepository.findWithoutEmbeddings.
   *
   * Returns synchronously after enqueueing — actual embedding generation
   * happens on the EntityEmbeddingService worker pool. The returned
   * promise resolves once all enqueueing is complete.
   */
  async backfillAll(): Promise<BackfillStats> {
    if (!this.embeddingService.isAvailable()) {
      logger.info('Embedding backfill skipped — service unavailable');
      return { queued: 0, skipped: 0, byType: {} };
    }

    const stats: BackfillStats = { queued: 0, skipped: 0, byType: {} };
    const startedAt = Date.now();

    for (const entityType of BACKFILL_TYPES) {
      const typeStats = await this.backfillType(entityType);
      stats.byType[entityType] = typeStats;
      stats.queued += typeStats.queued;
      stats.skipped += typeStats.skipped;
    }

    logger.info('Embedding backfill complete', {
      ...stats,
      durationMs: Date.now() - startedAt,
    });
    return stats;
  }

  private async backfillType(
    type: EntityType
  ): Promise<{ queued: number; skipped: number }> {
    let queued = 0;
    let skipped = 0;

    while (true) {
      const batch = await this.entityRepository.findWithoutEmbeddings(
        type,
        this.chunkSize
      );
      if (batch.length === 0) break;

      for (const entity of batch) {
        // IEntityRepository.Entity has narrower types than canonical Entity
        // (type: string vs EntityType union; no deleted_at). At runtime
        // findWithoutEmbeddings is filtered to BACKFILL_TYPES so the cast
        // is safe. Full type alignment is tracked separately.
        const wasQueued = await this.enqueueOne(entity as unknown as Entity);
        if (wasQueued) {
          queued += 1;
          if (queued % PROGRESS_LOG_INTERVAL === 0) {
            logger.info('Embedding backfill progress', {
              type,
              queuedSoFar: queued,
            });
          }
        } else {
          skipped += 1;
        }
      }

      if (this.interChunkDelayMs > 0) {
        await sleep(this.interChunkDelayMs);
      }
    }

    return { queued, skipped };
  }

  private async enqueueOne(entity: Entity): Promise<boolean> {
    if (!this.embeddingService.shouldGenerateEmbedding(entity.type)) {
      return false;
    }
    try {
      // Mirror the handleEntityCreated sequence used by Story 45.3's
      // event listener: pending status BEFORE enqueue so a concurrent
      // findWithoutEmbeddings call excludes this entity from the next
      // chunk (idempotency seal).
      await this.embeddingService.updateEmbeddingStatus(entity.id, 'pending');
      await this.embeddingService.queueEmbeddingGeneration(entity, 'low');
      return true;
    } catch (error) {
      logger.warn('Embedding backfill failed to enqueue entity', {
        entityId: entity.id,
        entityType: entity.type,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
