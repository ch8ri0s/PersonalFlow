// SPDX-License-Identifier: EUPL-1.2
/**
 * Repository Manager
 * Provides centralized access to all repositories with dependency injection
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { EntityRepository } from './EntityRepository';
import { RelationRepository } from './RelationRepository';
import { EntityEmbeddingRepository } from './entity/EntityEmbeddingRepository';
import { SqliteVecRepository } from './vector/SqliteVecRepository';
import { IEntityRepository } from './interfaces/IEntityRepository';
import { IRelationRepository } from './interfaces/IRelationRepository';
import { IVectorRepository } from './interfaces/IVectorRepository';
import { logger } from '../utils/logger';

export class RepositoryManager {
  private db: IDatabaseAccess;
  private entityRepository?: IEntityRepository;
  private relationRepository?: IRelationRepository;
  private vectorRepository?: IVectorRepository;
  private initialized = false;

  constructor(db: IDatabaseAccess) {
    this.db = db;
  }

  /**
   * Initialize all repositories
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Ensure database is connected
      if (!this.db.isConnected()) {
        await this.db.initialize();
      }

      // Initialize repositories
      this.entityRepository = new EntityRepository(this.db);
      this.relationRepository = new RelationRepository(this.db);

      // Vector search: instantiate only when the sqlite-vec extension is
      // loaded AND the vec_entities virtual table exists (migration
      // 20260520000000 applied). Either being absent — an older platform
      // without the native extension, or a DB that hasn't migrated yet — is
      // a graceful degrade: getVectorRepository() stays null and callers
      // (SemanticSearchService, DuplicateSearchService) fall back to FTS.
      if (this.isVectorSearchAvailable()) {
        this.vectorRepository = new SqliteVecRepository(this.db);

        // One-time (idempotent) catch-up backfill so upgrading users don't
        // wait for their embeddings to be rewritten before semantic search
        // returns results. Safe to run on every startup — only inserts
        // entity_ids not already present in vec_entities.
        const { inserted, skipped } = new EntityEmbeddingRepository(
          this.db
        ).backfillVecEntities();
        logger.info('Vector search repository initialized', {
          backfilled: inserted,
          skipped,
        });
      } else {
        logger.info(
          'Vector search unavailable (extension not loaded or vec_entities missing) — semantic search will use FTS fallback'
        );
      }

      this.initialized = true;
      logger.info('RepositoryManager initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize RepositoryManager:', error as Error);
      throw error;
    }
  }

  /**
   * Vector search is available only when both the sqlite-vec extension is
   * loaded (vec_version() resolves) AND the vec_entities virtual table
   * exists (created by migration 20260520000000). Uses the raw better-sqlite3
   * handle directly (rather than the async IDatabaseAccess convenience
   * methods) so this check works against any IDatabaseAccess implementation
   * that exposes `.db`, including lightweight test doubles.
   */
  private isVectorSearchAvailable(): boolean {
    try {
      const rawDb = this.db.db;
      rawDb.prepare('SELECT vec_version() AS v').get();
      const table = rawDb
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'vec_entities'"
        )
        .get();
      return !!table;
    } catch {
      return false;
    }
  }

  /**
   * Get entity repository
   */
  getEntityRepository(): IEntityRepository {
    this.ensureInitialized();
    if (!this.entityRepository) {
      throw new Error('EntityRepository not initialized');
    }
    return this.entityRepository;
  }

  /**
   * Get relation repository
   */
  getRelationRepository(): IRelationRepository {
    this.ensureInitialized();
    if (!this.relationRepository) {
      throw new Error('RelationRepository not initialized');
    }
    return this.relationRepository;
  }

  /**
   * Get vector repository
   * Returns null if vector search is not available (graceful degradation)
   */
  getVectorRepository(): IVectorRepository | null {
    this.ensureInitialized();
    return this.vectorRepository || null;
  }

  /**
   * Get all performance metrics from repositories
   */
  getAllPerformanceMetrics() {
    const metrics: Record<string, any> = {};

    if (this.entityRepository) {
      metrics.entity = this.entityRepository.getPerformanceMetrics();
    }

    if (this.relationRepository) {
      metrics.relation = this.relationRepository.getPerformanceMetrics();
    }

    if (this.vectorRepository) {
      metrics.vector = this.vectorRepository.getPerformanceMetrics();
    }

    return metrics;
  }

  /**
   * Reset all performance metrics
   */
  resetAllPerformanceMetrics(): void {
    if (this.entityRepository) {
      this.entityRepository.resetPerformanceMetrics();
    }

    if (this.relationRepository) {
      this.relationRepository.resetPerformanceMetrics();
    }

    if (this.vectorRepository) {
      this.vectorRepository.resetPerformanceMetrics();
    }
  }

  /**
   * Check if manager is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Shutdown all repositories
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    this.entityRepository = undefined;
    this.relationRepository = undefined;
    this.vectorRepository = undefined;
    logger.info('RepositoryManager shutdown completed');
  }

  /**
   * Ensure manager is initialized
   */
  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error(
        'RepositoryManager not initialized. Call initialize() first.'
      );
    }
  }
}
