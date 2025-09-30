/**
 * Repository Manager
 * Provides centralized access to all repositories with dependency injection
 */

import type { DatabaseService } from '../types/services';
import { EntityRepository } from './EntityRepository';
import { IEntityRepository } from './interfaces/IEntityRepository';
import { IRelationRepository } from './interfaces/IRelationRepository';
import { logger } from '../utils/logger';

export class RepositoryManager {
  private db: DatabaseService;
  private entityRepository?: IEntityRepository;
  private relationRepository?: IRelationRepository;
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
      // TODO: Create RelationRepository when needed
      // this.relationRepository = new RelationRepository(this.db);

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
      throw new Error('RelationRepository not implemented yet');
    }
    return this.relationRepository;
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