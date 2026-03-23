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

import type { MainDatabaseService } from '../../main/db/MainDatabaseService';
import type {
  IVectorRepository,
  VectorSearchResult,
  VectorSearchOptions,
  BatchIndexOptions,
  VectorPerformanceMetrics,
} from '../interfaces/IVectorRepository';
import { logger } from '../../utils/logger';

export class SqliteVecRepository implements IVectorRepository {
  private db: MainDatabaseService;
  private metrics: VectorPerformanceMetrics;

  constructor(db: MainDatabaseService) {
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
    const limit = options?.limit || 20;
    const threshold = options?.distanceThreshold || Infinity;

    try {
      // Convert Float32Array to Buffer for better-sqlite3
      const embeddingBuffer = Buffer.from(embedding.buffer);

      // Build SQL query with vec_distance_l2
      let sql = `
        SELECT
          id,
          vec_distance_l2(embedding, ?) as distance
        FROM entities
        WHERE embedding IS NOT NULL
          AND is_current = 1
      `;

      const params: any[] = [embeddingBuffer];

      // Add entity type filter
      if (options?.entityType) {
        sql += ` AND type = ?`;
        params.push(options.entityType);
      }

      // Add distance threshold filter
      if (threshold < Infinity) {
        sql += ` AND vec_distance_l2(embedding, ?) < ?`;
        params.push(embeddingBuffer, threshold);
      }

      sql += ` ORDER BY distance ASC LIMIT ?`;
      params.push(limit);

      const results = (await this.db.query(sql, params)) as Array<{
        id: string;
        distance: number;
      }>;

      // Update metrics
      const duration = performance.now() - startTime;
      this.updateSearchMetrics(duration);

      return results.map((row) => ({
        id: row.id,
        distance: row.distance,
        similarity: 1 / (1 + row.distance), // Convert distance to similarity (0-1 scale)
      }));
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
      const result = (await this.db.query(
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
      const result = (await this.db.query(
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
      const result = (await this.db.query(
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
