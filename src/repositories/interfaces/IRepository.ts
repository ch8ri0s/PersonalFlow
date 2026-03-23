// SPDX-License-Identifier: EUPL-1.2
/**
 * Base Repository Interface
 * Provides common CRUD operations for all repository implementations
 */

export interface IRepository<
  T,
  TCreateData = Partial<T>,
  TUpdateData = Partial<T>,
> {
  /**
   * Create a new entity
   */
  create(data: TCreateData): Promise<T>;

  /**
   * Create multiple entities in a transaction
   */
  createMany(data: TCreateData[]): Promise<T[]>;

  /**
   * Find entity by ID
   */
  findById(id: string): Promise<T | null>;

  /**
   * Find entities by IDs
   */
  findByIds(ids: string[]): Promise<T[]>;

  /**
   * Find all entities with optional filtering and pagination
   */
  findAll(options?: {
    limit?: number;
    offset?: number;
    orderBy?: string;
    orderDirection?: 'ASC' | 'DESC';
    where?: Record<string, any>;
  }): Promise<T[]>;

  /**
   * Find one entity by criteria
   */
  findOne(criteria: Record<string, any>): Promise<T | null>;

  /**
   * Find entities by criteria
   */
  findBy(
    criteria: Record<string, any>,
    options?: {
      limit?: number;
      offset?: number;
      orderBy?: string;
      orderDirection?: 'ASC' | 'DESC';
    }
  ): Promise<T[]>;

  /**
   * Update entity by ID
   */
  update(id: string, data: TUpdateData): Promise<T | null>;

  /**
   * Update multiple entities by criteria
   */
  updateBy(criteria: Record<string, any>, data: TUpdateData): Promise<number>;

  /**
   * Delete entity by ID (soft delete)
   */
  delete(id: string): Promise<boolean>;

  /**
   * Delete entities by criteria (soft delete)
   */
  deleteBy(criteria: Record<string, any>): Promise<number>;

  /**
   * Count entities by criteria
   */
  count(criteria?: Record<string, any>): Promise<number>;

  /**
   * Check if entity exists
   */
  exists(id: string): Promise<boolean>;

  /**
   * Execute raw SQL query (escape hatch for complex queries)
   */
  rawQuery<R = any>(sql: string, params?: any[]): Promise<R[]>;

  /**
   * Execute raw SQL query returning single result
   */
  rawQueryOne<R = any>(sql: string, params?: any[]): Promise<R | null>;

  /**
   * Execute transaction
   */
  transaction<R>(callback: () => Promise<R>): Promise<R>;

  /**
   * Get performance metrics
   */
  getPerformanceMetrics(): any;

  /**
   * Reset performance metrics
   */
  resetPerformanceMetrics(): void;
}
