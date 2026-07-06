// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedding generation helper functions
 * Extracted to reduce EntityEmbeddingService file size
 */

import type { Entity, EntityType } from '../EntityService.types';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { EmbeddingGenerationResult } from '../EntityEmbeddingService';
import { logger } from '../../../utils/logger';

export function validateEmbeddingGeneration(
  entity: Entity,
  isAvailable: boolean,
  shouldGenerateEmbedding: (type: EntityType) => boolean
): ServiceResult<EmbeddingGenerationResult> | null {
  const result = {
    entityId: entity.id,
    success: false,
    embeddingGenerated: false,
  };
  if (!isAvailable) {
    logger.debug('Embedding services not available, skipping', {
      entityId: entity.id,
      entityType: entity.type,
    });
    return {
      success: true,
      data: { ...result, success: true, embeddingGenerated: false },
    };
  }
  if (!shouldGenerateEmbedding(entity.type)) {
    logger.debug('Entity type does not require embedding', {
      entityId: entity.id,
      entityType: entity.type,
    });
    return {
      success: true,
      data: { ...result, success: true, embeddingGenerated: false },
    };
  }
  return null;
}

export function validateEmbeddingText(
  text: string,
  entity: Entity
): ServiceResult<EmbeddingGenerationResult> | null {
  if (!text || text.length < 3) {
    logger.warn('Insufficient text for embedding generation', {
      entityId: entity.id,
      entityType: entity.type,
      textLength: text.length,
    });
    return {
      success: true,
      data: { entityId: entity.id, success: true, embeddingGenerated: false },
    };
  }
  return null;
}

export function handleEmbeddingFailure(
  result: EmbeddingGenerationResult,
  entity: Entity,
  error?: string
): ServiceResult<EmbeddingGenerationResult> {
  logger.warn('Failed to generate embedding', { entityId: entity.id, error });
  return {
    success: false,
    error: error || 'Failed to generate embedding',
    data: { ...result, error },
  };
}

export function handleEmbeddingError(
  result: EmbeddingGenerationResult,
  entity: Entity,
  error: Error
): ServiceResult<EmbeddingGenerationResult> {
  logger.error('Error generating embedding', {
    error: error.message,
    entityId: entity.id,
    entityType: entity.type,
  });
  return {
    success: false,
    error: error.message,
    data: { ...result, error: error.message },
  };
}

export async function storeEmbeddingBuffer(
  entity: Entity,
  embedding: Float32Array,
  provider: {
    readonly modelId: string;
    readonly modelVersion: string;
    readonly dimensions: number;
  },
  entityRepository: {
    updateEmbeddingFull: (
      id: string,
      data: {
        embedding: Buffer;
        embeddingModel: string;
        embeddingVersion: string;
        embeddingDimensions: number;
      }
    ) => boolean;
  }
): Promise<void> {
  const buffer = Buffer.from(embedding.buffer as ArrayBuffer);
  const updated = entityRepository.updateEmbeddingFull(entity.id, {
    embedding: buffer,
    embeddingModel: provider.modelId,
    embeddingVersion: provider.modelVersion,
    embeddingDimensions: provider.dimensions,
  });
  if (!updated)
    logger.warn('Failed to update embedding in database', {
      entityId: entity.id,
    });
  entity.embedding = buffer;
}
