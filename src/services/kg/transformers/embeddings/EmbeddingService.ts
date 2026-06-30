// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedding generation: single text, batched, and entity-aware
 * (which projects an Entity to searchable text and persists the
 * resulting vector through EntityRepository.updateEmbeddingFull).
 *
 * Batches use a fixed size of 32 to bound memory; each batch is one
 * forward pass through the embedding pipeline.
 */
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import type { Entity } from '../../EntityService.types';
import { entityToSearchableText } from '../../../../utils/entityTextUtils';
import type { EntityRepository } from '../../../../repositories/EntityRepository';
import type { EmbeddingResult } from '../TransformersFacade.types';
import type { TransformersPipelineManager } from '../pipeline/TransformersPipelineManager';

const SERVICE_NAME = 'TransformersService';
const BATCH_SIZE = 32;

export class EmbeddingService {
  constructor(
    private readonly pipelineManager: TransformersPipelineManager,
    private readonly entityRepo: EntityRepository
  ) {}

  async generateEmbedding(
    text: string
  ): Promise<ServiceResult<EmbeddingResult>> {
    return safeExecute(
      async () => {
        const pipeline = await this.pipelineManager.getEmbeddingPipeline();
        const output = await pipeline(text, {
          pooling: 'mean',
          normalize: true,
        });
        const embedding = new Float32Array(output.data);
        return {
          embedding,
          model: this.pipelineManager.getEmbeddingModelId(),
          dimensions: embedding.length,
        };
      },
      {
        service: SERVICE_NAME,
        operation: 'generateEmbedding',
      }
    );
  }

  async generateBatchEmbeddings(
    texts: string[]
  ): Promise<ServiceResult<EmbeddingResult[]>> {
    return safeExecute(
      async () => {
        const pipeline = await this.pipelineManager.getEmbeddingPipeline();
        const modelId = this.pipelineManager.getEmbeddingModelId();
        const results: EmbeddingResult[] = [];

        for (let i = 0; i < texts.length; i += BATCH_SIZE) {
          const batch = texts.slice(i, i + BATCH_SIZE);
          const output = await pipeline(batch, {
            pooling: 'mean',
            normalize: true,
          });

          // output.data is a flat Float32Array of shape [batchSize * dims]
          const dims = output.data.length / batch.length;
          for (let j = 0; j < batch.length; j++) {
            const embedding = new Float32Array(dims);
            const offset = j * dims;
            for (let k = 0; k < dims; k++) {
              embedding[k] = output.data[offset + k];
            }
            results.push({
              embedding,
              model: modelId,
              dimensions: dims,
            });
          }
        }

        return results;
      },
      {
        service: SERVICE_NAME,
        operation: 'generateBatchEmbeddings',
      }
    );
  }

  async generateEntityEmbedding(
    entity: Entity
  ): Promise<ServiceResult<EmbeddingResult>> {
    return safeExecute(
      async () => {
        const text = entityToSearchableText(entity);
        const result = await this.generateEmbedding(text);

        if (result.data) {
          this.storeEmbedding(entity.id, result.data);
        }

        return result.data!;
      },
      {
        service: SERVICE_NAME,
        operation: 'generateEntityEmbedding',
      }
    );
  }

  private storeEmbedding(
    entityId: string,
    embeddingResult: EmbeddingResult
  ): void {
    const buffer = Buffer.from(embeddingResult.embedding.buffer);
    this.entityRepo.updateEmbeddingFull(entityId, {
      embedding: buffer,
      embeddingModel: embeddingResult.model,
      embeddingVersion: '2.0',
      embeddingDimensions: embeddingResult.dimensions,
    });
  }
}
