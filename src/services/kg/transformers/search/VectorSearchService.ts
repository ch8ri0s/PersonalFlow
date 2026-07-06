// SPDX-License-Identifier: EUPL-1.2
/**
 * Cosine-similarity vector search across all entity embeddings stored in
 * SQLite as raw BLOBs. Reads the full set of embedded entities up front
 * (typical: low thousands), computes similarity in JS, filters by
 * threshold, and returns the top-k hits sorted descending.
 *
 * Note: this is the in-memory reference implementation. For larger graphs
 * the search subsystem provides ANN-backed alternatives in
 * `services/kg/search/`.
 */
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import type { EntityRepository } from '../../../../repositories/EntityRepository';

const SERVICE_NAME = 'TransformersService';

interface SimilarityHit {
  entityId: string;
  similarity: number;
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  normA = Math.sqrt(normA);
  normB = Math.sqrt(normB);

  if (normA === 0 || normB === 0) return 0;

  return dotProduct / (normA * normB);
}

export class VectorSearchService {
  constructor(private readonly entityRepo: EntityRepository) {}

  async findSimilar(
    embedding: Float32Array,
    limit: number = 10,
    threshold: number = 0.7
  ): Promise<ServiceResult<SimilarityHit[]>> {
    return safeExecute(
      async () => {
        const entities = this.entityRepo.findWithEmbeddings();
        const results: SimilarityHit[] = [];

        for (const entity of entities) {
          if (!entity.embedding) continue;

          const storedEmbedding = new Float32Array(
            entity.embedding.buffer.slice(
              entity.embedding.byteOffset,
              entity.embedding.byteOffset + entity.embedding.byteLength
            )
          );

          const similarity = cosineSimilarity(embedding, storedEmbedding);

          if (similarity >= threshold) {
            results.push({
              entityId: entity.id,
              similarity,
            });
          }
        }

        results.sort((a, b) => b.similarity - a.similarity);
        return results.slice(0, limit);
      },
      {
        service: SERVICE_NAME,
        operation: 'findSimilar',
      }
    );
  }
}
