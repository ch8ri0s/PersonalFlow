// SPDX-License-Identifier: EUPL-1.2
/**
 * Vector Repository Interface
 * Abstraction layer for vector search operations
 * Supports multiple backend implementations (sqlite-vec, vectorlite, LanceDB)
 */

/**
 * Vector search result with similarity score
 */
export interface VectorSearchResult {
  id: string;
  /**
   * Cosine similarity in [0, 1]. Formula: 1 − distance/2
   * where distance is sqlite-vec cosine distance ∈ [0, 2].
   * 1 = identical, 0 = maximally dissimilar.
   */
  similarity: number;
  /**
   * @deprecated Cosine distance ∈ [0, 2]. Available for one release for
   * backward compat. Do not derive thresholds from this value — use similarity.
   */
  distance?: number;
}

/**
 * Options for vector search operations
 */
export interface VectorSearchOptions {
  /** Maximum number of results to return */
  limit?: number;

  /**
   * Inclusive lower bound on cosine similarity in [0, 1].
   * Converted internally to a distance threshold: 2*(1−threshold).
   * Preferred over distanceThreshold.
   */
  similarityThreshold?: number;

  /**
   * @deprecated Use similarityThreshold. Will be removed in the next major release.
   * Cosine distance upper bound ∈ [0, 2].
   */
  distanceThreshold?: number;

  /** Entity type filter (e.g., 'Contact', 'Company') */
  entityType?: string;

  /** Additional metadata filters */
  metadata?: Record<string, any>;
}

/**
 * Options for batch indexing operations
 */
export interface BatchIndexOptions {
  /** Batch size for chunked processing */
  batchSize?: number;

  /** Progress callback for long-running operations */
  onProgress?: (processed: number, total: number) => void;
}

/**
 * Performance metrics for vector operations
 */
export interface VectorPerformanceMetrics {
  totalSearches: number;
  totalIndexed: number;
  averageSearchTimeMs: number;
  averageIndexTimeMs: number;
  cacheHitRate?: number;
}

/**
 * Vector Repository Interface
 * Provides vector similarity search and indexing operations
 */
export interface IVectorRepository {
  /**
   * Search for similar vectors
   * Returns entities ordered by similarity (most similar first)
   *
   * @param embedding - Query embedding vector (Float32Array)
   * @param options - Search options (limit, threshold, filters)
   * @returns Array of search results with similarity scores
   */
  searchSimilar(
    embedding: Float32Array,
    options?: VectorSearchOptions
  ): Promise<VectorSearchResult[]>;

  /**
   * Find potential duplicates for a given embedding
   * Uses lower distance threshold to identify near-duplicates
   *
   * @param embedding - Query embedding vector
   * @param threshold - Distance threshold for duplicate detection (default: 0.1)
   * @returns Array of entity IDs that may be duplicates
   */
  findDuplicates(
    embedding: Float32Array,
    threshold?: number
  ): Promise<string[]>;

  /**
   * Index a single entity's embedding
   * Stores or updates the vector index for the entity
   *
   * @param id - Entity ID
   * @param embedding - Entity embedding vector
   * @param metadata - Optional metadata for filtering
   */
  indexEmbedding(
    id: string,
    embedding: Float32Array,
    metadata?: Record<string, any>
  ): Promise<void>;

  /**
   * Batch index multiple embeddings
   * More efficient than indexing one by one
   *
   * @param items - Array of items to index
   * @param options - Batch processing options
   */
  batchIndex(
    items: Array<{
      id: string;
      embedding: Float32Array;
      metadata?: Record<string, any>;
    }>,
    options?: BatchIndexOptions
  ): Promise<void>;

  /**
   * Remove entity from vector index
   *
   * @param id - Entity ID to remove
   */
  deleteIndex(id: string): Promise<void>;

  /**
   * Remove multiple entities from vector index
   *
   * @param ids - Array of entity IDs to remove
   */
  batchDelete(ids: string[]): Promise<void>;

  /**
   * Rebuild entire vector index from scratch
   * Useful for index corruption or schema changes
   *
   * @param options - Rebuild options
   */
  rebuildIndex(options?: BatchIndexOptions): Promise<void>;

  /**
   * Get count of indexed vectors
   */
  getIndexedCount(): Promise<number>;

  /**
   * Check if entity is indexed
   *
   * @param id - Entity ID
   */
  isIndexed(id: string): Promise<boolean>;

  /**
   * Get performance metrics for vector operations
   */
  getPerformanceMetrics(): VectorPerformanceMetrics;

  /**
   * Reset performance metrics
   */
  resetPerformanceMetrics(): void;

  /**
   * Health check for vector repository
   * Returns true if vector operations are functional
   */
  healthCheck(): Promise<boolean>;

  /**
   * Get information about the vector repository implementation
   */
  getInfo(): {
    implementation: string;
    version: string;
    supportsANN: boolean; // Approximate Nearest Neighbors
    supportsBinaryQuantization: boolean;
    supportsMetadataFiltering: boolean;
  };
}
