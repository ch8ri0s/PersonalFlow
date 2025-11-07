/**
 * Repository Manager
 * Provides centralized access to all repositories with dependency injection
 */

import type { DatabaseService } from '../types/services';
import { EntityRepository } from './EntityRepository';
import { RelationRepository } from './RelationRepository';
import { SqliteVecRepository } from './vector/SqliteVecRepository';
import { IEntityRepository } from './interfaces/IEntityRepository';
import { IRelationRepository } from './interfaces/IRelationRepository';
import { IVectorRepository } from './interfaces/IVectorRepository';
import { logger } from '../utils/logger';

export class RepositoryManager {
  private db: DatabaseService;
  private entityRepository?: IEntityRepository;
  private relationRepository?: IRelationRepository;
  private vectorRepository?: IVectorRepository;
  private initialized = false;

  constructor(db: DatabaseService) {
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

      // Initialize vector repository if vector search is enabled
      // Check if database service has vector search support
      const hasVectorSearch = typeof (this.db as any).isVectorSearchEnabled === 'function'
        && (this.db as any).isVectorSearchEnabled();

      if (hasVectorSearch) {
        this.vectorRepository = new SqliteVecRepository(this.db as any);
        logger.info('Vector repository initialized successfully');
      } else {
        logger.info('Vector search not available, vector repository not initialized');
      }

      this.initialized = true;
      logger.info('RepositoryManager initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize RepositoryManager:', error as Error);
      throw error;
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
      throw new Error('RepositoryManager not initialized. Call initialize() first.');
    }
  }
}