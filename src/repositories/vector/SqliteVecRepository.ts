// SPDX-License-Identifier: EUPL-1.2
/**
 * SQLite Vector Repository
 * Implementation of IVectorRepository using sqlite-vec extension
 * Provides brute-force vector similarity search (O(n) complexity)
 *
 * Performance characteristics:
 * - 1K entities: ~5-10ms per query
 * - 10K entities: ~10-20ms per query
 * - 100K entities: ~50-100ms per query
 *
 * For datasets >50K entities, consider upgrading to vectorlite (HNSW indexing)
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type {
  IVectorRepository,
  VectorSearchResult,
  VectorSearchOptions,
  BatchIndexOptions,
  VectorPerformanceMetrics,
} from '../interfaces/IVectorRepository';
import { logger } from '../../utils/logger';

export class SqliteVecRepository implements IVectorRepository {
  private readonly db: IDatabaseAccess;
  private metrics: VectorPerformanceMetrics;

  constructor(db: IDatabaseAccess) {
    this.db = db;
    this.metrics = {
      totalSearches: 0,
      totalIndexed: 0,
      averageSearchTimeMs: 0,
      averageIndexTimeMs: 0,
    };
  }

  async searchSimilar(
    embedding: Float32Array,
    options?: VectorSearchOptions
  ): Promise<VectorSearchResult[]> {
    const startTime = performance.now();
    const limit = options?.limit ?? 20;

    // Resolve distance threshold: canonical similarityThreshold takes precedence.
    // Formula: cosine distance = 2*(1 − similarity), so similarity ≥ t ↔ distance ≤ 2*(1−t).
    const distanceThreshold =
      options?.similarityThreshold === undefined
        ? options?.distanceThreshold // NOSONAR — intentional backward-compat read of deprecated option
        : 2 * (1 - options.similarityThreshold);

    try {
      const embeddingBuffer = Buffer.from(embedding.buffer);

      // Over-fetch when filtering by entity type to compensate for JOIN filtering.
      const fetchK = options?.entityType ? limit * 3 : limit;

      let sql: string;
      const params: unknown[] = [];

      // Both branches JOIN entities and re-check e.is_current: the vec-side
      // is_current flag can lag behind an entity soft-delete (only embedding
      // writes resync it), and a deleted contact must never surface in
      // semantic search (S13). The join makes reads immune to index staleness.
      if (options?.entityType) {
        // CTE: KNN scan inside vec_entities (with is_current guard), then JOIN
        // with entities table to apply entity type filter.
        sql = `
          WITH knn AS (
            SELECT entity_id, distance
            FROM vec_entities
            WHERE embedding MATCH ? AND k = ? AND is_current = 1
          )
          SELECT k.entity_id, k.distance
          FROM knn k
          JOIN entities e ON k.entity_id = e.id
          WHERE e.type = ? AND e.is_current = 1
          ORDER BY k.distance
          LIMIT ?
        `;
        params.push(embeddingBuffer, fetchK, options.entityType, limit);
      } else {
        sql = `
          WITH knn AS (
            SELECT entity_id, distance
            FROM vec_entities
            WHERE embedding MATCH ? AND k = ? AND is_current = 1
          )
          SELECT k.entity_id, k.distance
          FROM knn k
          JOIN entities e ON k.entity_id = e.id
          WHERE e.is_current = 1
          ORDER BY k.distance
        `;
        params.push(embeddingBuffer, limit);
      }

      const rows = (await this.db.all(sql, params as any[])) as Array<{
        entity_id: string;
        distance: number;
      }>;

      const duration = performance.now() - startTime;
      this.updateSearchMetrics(duration);

      // Map rows → results; apply optional distance threshold as post-filter.
      const results: VectorSearchResult[] = [];
      for (const row of rows) {
        if (
          distanceThreshold !== undefined &&
          row.distance > distanceThreshold
        ) {
          continue;
        }
        results.push({
          id: row.entity_id,
          similarity: 1 - row.distance / 2, // cosine: sim = 1 − d/2, d ∈ [0,2]
          distance: row.distance, // @deprecated, kept for one release
        });
      }

      // §A8: log only metadata — no entity IDs, no embedding bytes.
      logger.debug('vec_entities KNN search', {
        resultCount: results.length,
        durationMs: Math.round(duration),
        path: 'vec_entities',
      });

      return results;
    } catch (error) {
      logger.error('Vector search failed', error as Error);
      throw error;
    }
  }

  async findDuplicates(
    embedding: Float32Array,
    threshold = 0.1
  ): Promise<string[]> {
    const results = await this.searchSimilar(embedding, {
      limit: 10,
      distanceThreshold: threshold,
    });
    return results.map((r) => r.id);
  }

  async indexEmbedding(
    _id: string,
    _embedding: Float32Array,
    _metadata?: Record<string, any>
  ): Promise<void> {
    // No-op for sqlite-vec brute-force search
    // Embeddings are stored directly in the entities table by EntityRepository
    // sqlite-vec does not require separate indexing - it uses direct BLOB storage
    this.metrics.totalIndexed++;
  }

  async batchIndex(
    items: Array<{
      id: string;
      embedding: Float32Array;
      metadata?: Record<string, any>;
    }>,
    options?: BatchIndexOptions
  ): Promise<void> {
    // No-op for sqlite-vec
    // Embeddings are already stored in the entities table
    this.metrics.totalIndexed += items.length;

    if (options?.onProgress) {
      options.onProgress(items.length, items.length);
    }
  }

  async deleteIndex(_id: string): Promise<void> {
    // No-op for sqlite-vec
    // Deletion is handled by EntityRepository (soft delete via is_current = 0)
  }

  async batchDelete(_ids: string[]): Promise<void> {
    // No-op for sqlite-vec
  }

  async rebuildIndex(_options?: BatchIndexOptions): Promise<void> {
    // No-op for sqlite-vec
    // There is no separate index to rebuild - uses direct BLOB storage
    logger.info(
      'rebuildIndex called, but sqlite-vec uses brute-force search (no index structure)'
    );
  }

  async getIndexedCount(): Promise<number> {
    try {
      const result = (await this.db.all(
        'SELECT COUNT(*) as count FROM entities WHERE embedding IS NOT NULL AND is_current = 1'
      )) as Array<{ count: number }>;
      return result[0]?.count || 0;
    } catch (error) {
      logger.error('Failed to get indexed count', error as Error);
      return 0;
    }
  }

  async isIndexed(id: string): Promise<boolean> {
    try {
      const result = (await this.db.all(
        'SELECT COUNT(*) as count FROM entities WHERE id = ? AND embedding IS NOT NULL',
        [id]
      )) as Array<{ count: number }>;
      return (result[0]?.count || 0) > 0;
    } catch (error) {
      logger.error('Failed to check if entity is indexed', error as Error);
      return false;
    }
  }

  getPerformanceMetrics(): VectorPerformanceMetrics {
    return { ...this.metrics };
  }

  resetPerformanceMetrics(): void {
    this.metrics = {
      totalSearches: 0,
      totalIndexed: 0,
      averageSearchTimeMs: 0,
      averageIndexTimeMs: 0,
    };
  }

  async healthCheck(): Promise<boolean> {
    try {
      // Check if sqlite-vec is loaded by calling vec_version()
      const result = (await this.db.all(
        'SELECT vec_version() as version'
      )) as Array<{ version: string }>;
      return !!result[0]?.version;
    } catch (error) {
      logger.warn('sqlite-vec health check failed', error as Error);
      return false;
    }
  }

  getInfo() {
    return {
      implementation: 'sqlite-vec',
      version: '0.1.7-alpha.2',
      supportsANN: false, // Brute-force only, ANN planned for future releases
      supportsBinaryQuantization: true, // sqlite-vec supports binary quantization
      supportsMetadataFiltering: true, // Can filter by entity type via SQL WHERE
    };
  }

  private updateSearchMetrics(durationMs: number): void {
    const { totalSearches, averageSearchTimeMs } = this.metrics;
    this.metrics.totalSearches = totalSearches + 1;
    this.metrics.averageSearchTimeMs =
      (averageSearchTimeMs * totalSearches + durationMs) / (totalSearches + 1);
  }
}
