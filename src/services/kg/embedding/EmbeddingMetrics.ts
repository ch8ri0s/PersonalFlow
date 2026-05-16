// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedding metrics and tracking helpers
 */

import type { IEntityRepository } from '../../../repositories/interfaces/IEntityRepository';
import type { EntityType, Entity } from '../EntityService.types';
import { logger } from '../../../utils/logger';

export async function getEmbeddingMetrics(
  entityRepository: IEntityRepository
): Promise<{
  totalGenerated: number;
  totalFailed: number;
  failureRate: number;
  pendingCount: number;
}> {
  try {
    return await entityRepository.getEmbeddingMetrics();
  } catch (error) {
    logger.error('Failed to get embedding metrics', error as Error);
    return {
      totalGenerated: 0,
      totalFailed: 0,
      failureRate: 0,
      pendingCount: 0,
    };
  }
}

export async function getFailedEmbeddings(
  entityRepository: IEntityRepository,
  limit = 100
): Promise<Entity[]> {
  try {
    const repoEntities = await entityRepository.getFailedEmbeddings(limit);
    return repoEntities.map((e) => ({
      ...e,
      deleted_at: null,
    })) as unknown as Entity[];
  } catch (error) {
    logger.error('Failed to get failed embeddings', error as Error);
    return [];
  }
}

export async function updateEmbeddingStatus(
  entityRepository: IEntityRepository,
  entityId: string,
  status: 'none' | 'pending' | 'ready' | 'failed'
): Promise<void> {
  try {
    await entityRepository.updateEmbeddingStatus(entityId, status);
    logger.debug('Embedding status updated', { entityId, status });
  } catch (error) {
    logger.error('Failed to update embedding status', {
      error:
        error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(error),
      entityId,
      status,
    });
  }
}

export async function trackEmbeddingError(
  entityRepository: IEntityRepository,
  entityId: string,
  entityType: EntityType,
  error: Error
): Promise<void> {
  try {
    await entityRepository.trackEmbeddingError(entityId, entityType, {
      message: error.message,
      stack: error.stack,
    });
    logger.debug('Embedding error tracked via repository', {
      entityId,
      entityType,
    });
  } catch (trackError) {
    logger.error('Failed to track embedding error', {
      error: trackError as Error,
      entityId,
      entityType,
      originalError: error.message,
    });
  }
}

export async function retryFailedEmbeddings(
  failedEntities: Entity[],
  queueEmbeddingGeneration: (entity: Entity, priority: 'low') => Promise<void>
): Promise<{ attempted: number; succeeded: number; failed: number }> {
  const result = { attempted: failedEntities.length, succeeded: 0, failed: 0 };
  logger.info('Retrying failed embeddings', { count: failedEntities.length });
  for (const entity of failedEntities) {
    try {
      await queueEmbeddingGeneration(entity, 'low');
      result.succeeded++;
    } catch (error) {
      logger.error('Failed to queue embedding retry', {
        error: error as Error,
        entityId: entity.id,
      });
      result.failed++;
    }
  }
  logger.info('Failed embeddings retry completed', result);
  return result;
}
