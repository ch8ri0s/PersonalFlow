// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity event handlers for embedding generation
 */

import type { Entity, EntityType } from '../EntityService.types';
import { logger } from '../../../utils/logger';

/** Context object bundling embedding service callbacks to reduce parameter count */
export interface EmbeddingContext {
  isAvailable: boolean;
  shouldGenerateEmbedding: (type: EntityType) => boolean;
  updateEmbeddingStatus: (
    id: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ) => Promise<void>;
  queueEmbeddingGeneration: (
    entity: Entity,
    priority?: 'high' | 'low' | 'normal'
  ) => Promise<void>;
  trackEmbeddingError: (
    id: string,
    type: EntityType,
    error: Error
  ) => Promise<void>;
  hasSearchableFieldsChanged?: (
    old: Entity,
    newProps: Record<string, any>
  ) => boolean;
}

export async function handleEntityCreated(
  entity: Entity,
  ctx: EmbeddingContext
): Promise<void> {
  if (!ctx.isAvailable || !ctx.shouldGenerateEmbedding(entity.type)) {
    logger.debug('Skipping embedding generation', {
      entityId: entity.id,
      entityType: entity.type,
      reason: !ctx.isAvailable ? 'service_unavailable' : 'type_not_embeddable',
    });
    return;
  }

  try {
    await ctx.updateEmbeddingStatus(entity.id, 'pending');
    const queueItemId = await ctx.queueEmbeddingGeneration(entity, 'normal');
    logger.info('Entity queued for embedding generation', {
      entityId: entity.id,
      entityType: entity.type,
      queueItemId,
    });
  } catch (error) {
    await ctx.trackEmbeddingError(entity.id, entity.type, error as Error);
    await ctx.updateEmbeddingStatus(entity.id, 'failed');
    logger.error('Failed to queue embedding for created entity', {
      error: error as Error,
      entityId: entity.id,
      entityType: entity.type,
    });
  }
}

export async function handleEntityUpdated(
  entity: Entity,
  oldEntity: Entity,
  ctx: EmbeddingContext
): Promise<void> {
  if (!ctx.isAvailable || !ctx.shouldGenerateEmbedding(entity.type)) {
    return;
  }

  if (!ctx.hasSearchableFieldsChanged) {
    logger.warn('hasSearchableFieldsChanged not provided in context');
    return;
  }

  const fieldsChanged = ctx.hasSearchableFieldsChanged(
    oldEntity,
    entity.properties || {}
  );
  if (!fieldsChanged) {
    logger.debug(
      'Skipping embedding regeneration - no searchable fields changed',
      {
        entityId: entity.id,
        entityType: entity.type,
      }
    );
    return;
  }

  try {
    await ctx.updateEmbeddingStatus(entity.id, 'pending');
    const queueItemId = await ctx.queueEmbeddingGeneration(entity, 'normal');
    logger.info('Entity queued for embedding regeneration', {
      entityId: entity.id,
      entityType: entity.type,
      queueItemId,
      reason: 'searchable_fields_changed',
    });
  } catch (error) {
    await ctx.trackEmbeddingError(entity.id, entity.type, error as Error);
    await ctx.updateEmbeddingStatus(entity.id, 'failed');
    logger.error('Failed to queue embedding for updated entity', {
      error: error as Error,
      entityId: entity.id,
      entityType: entity.type,
    });
  }
}
