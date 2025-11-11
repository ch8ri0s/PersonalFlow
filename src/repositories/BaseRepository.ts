/**
 * Base Repository Implementation
 * Provides common database operations with prepared statement caching and performance monitoring
 */

import { LRUCache } from 'lru-cache';
import type { DatabaseService } from '../types/services';
import { logger } from '../utils/logger';
import {
  PerformanceMonitor,
  monitoredExecute,
} from '../utils/performanceMonitor';
import { IRepository } from './interfaces/IRepository';
import { SecurityValidator, SecurityError } from '../utils/securityValidation';

export abstract class BaseRepository<
  T,
  TCreateData = Partial<T>,
  TUpdateData = Partial<T>,
> implements IRepository<T, TCreateData, TUpdateData>
{
  protected db: DatabaseService;
  protected tableName: string;
  protected stmtCache: LRUCache<string, any>;
  protected performanceMonitor: PerformanceMonitor;

  constructor(db: DatabaseService, tableName: string) {
    this.db = db;
    this.tableName = tableName;
    this.stmtCache = new LRUCache<string, any>({
      max: 100, // Cache up to 100 prepared statements
      ttl: 1000 * 60 * 30, // 30 minute TTL
    });
    this.performanceMonitor = new PerformanceMonitor();
  }

  /**
   * Get cached prepared statement
   */
  protected prepare(sql: string): any {
    // Normalize SQL by trimming whitespace and replacing multiple spaces with single space
    const normalizedSql = sql.trim().replace(/\s+/g, ' ');

    if (!this.stmtCache.has(normalizedSql)) {
      const stmt = (this.db as any).db.prepare(normalizedSql);
      this.stmtCache.set(normalizedSql, stmt);
    }
    return this.stmtCache.get(normalizedSql)!;
  }

  /**
   * Clear statement cache
   */
  protected clearCache(): void {
    this.stmtCache.clear();
  }

  /**
   * Execute query with performance monitoring
   */
  protected executeQuery<R = any>(sql: string, params: any[] = []): R[] {
    return monitoredExecute(
      sql,
      () => {
        const stmt = this.prepare(sql);
        return stmt.all(...params);
      },
      params
    );
  }

  /**
   * Execute single query with performance monitoring
   */
  protected executeQueryOne<R = any>(
    sql: string,
    params: any[] = []
  ): R | null {
    return monitoredExecute(
      sql,
      () => {
        const stmt = this.prepare(sql);
        return stmt.get(...params) || null;
      },
      params
    );
  }

  /**
   * Execute statement (INSERT/UPDATE/DELETE) with performance monitoring
   */
  protected executeStatement(
    sql: string,
    params: any[] = []
  ): { changes: number; lastInsertRowid: number } {
    return monitoredExecute(
      sql,
      () => {
        const stmt = this.prepare(sql);
        return stmt.run(...params);
      },
      params
    );
  }

  /**
   * Build WHERE clause from criteria object with column name validation
   * SECURITY: Validates all column names to prevent SQL injection
   */
  protected buildWhereClause(criteria: Record<string, any>): {
    clause: string;
    params: any[];
  } {
    if (!criteria || Object.keys(criteria).length === 0) {
      return { clause: '', params: [] };
    }

    const conditions: string[] = [];
    const params: any[] = [];

    Object.entries(criteria).forEach(([key, value]) => {
      // SECURITY: Validate column name to prevent SQL injection
      try {
        SecurityValidator.validateColumnName(key);
      } catch (error) {
        throw new SecurityError(`Invalid column name in WHERE clause: ${key}`, {
          column: key,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }

      if (value === null) {
        conditions.push(`${key} IS NULL`);
      } else if (value === undefined) {
        // Skip undefined values
        return;
      } else if (Array.isArray(value)) {
        // FIXED: Handle empty arrays to prevent invalid SQL
        if (value.length === 0) {
          logger.warn(`Empty array for column ${key}, treating as false condition`, {
            column: key,
            operation: 'buildWhereClause',
          });
          conditions.push('1 = 0'); // Always false, safe SQL
          return;
        }
        conditions.push(`${key} IN (${value.map(() => '?').join(', ')})`);
        params.push(...value);
      } else {
        conditions.push(`${key} = ?`);
        // Convert boolean to number for SQLite (0/1)
        params.push(typeof value === 'boolean' ? (value ? 1 : 0) : value);
      }
    });

    return {
      clause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
      params,
    };
  }

  /**
   * Build ORDER BY clause with column name validation
   * SECURITY: Validates column name and sort direction to prevent SQL injection
   */
  protected buildOrderByClause(
    orderBy?: string,
    orderDirection: 'ASC' | 'DESC' = 'ASC'
  ): string {
    if (!orderBy) return '';

    // SECURITY: Validate column name to prevent SQL injection
    try {
      SecurityValidator.validateColumnName(orderBy);
    } catch (error) {
      logger.warn(`Invalid ORDER BY column: ${orderBy}`, {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw new SecurityError(`Invalid ORDER BY column: ${orderBy}`, {
        column: orderBy,
      });
    }

    // SECURITY: Validate sort direction
    try {
      SecurityValidator.validateSortDirection(orderDirection);
    } catch {
      throw new SecurityError(`Invalid sort direction: ${orderDirection}`, {
        direction: orderDirection,
      });
    }

    return `ORDER BY ${orderBy} ${orderDirection}`;
  }

  /**
   * Build LIMIT/OFFSET clause
   */
  protected buildLimitClause(
    limit?: number,
    offset?: number
  ): { clause: string; params: any[] } {
    const parts: string[] = [];
    const params: any[] = [];

    if (limit !== undefined && limit > 0) {
      parts.push('LIMIT ?');
      params.push(limit);
    }

    if (offset !== undefined && offset > 0) {
      parts.push('OFFSET ?');
      params.push(offset);
    }

    return {
      clause: parts.join(' '),
      params,
    };
  }

  // Abstract methods that must be implemented by concrete repositories
  abstract create(data: TCreateData): Promise<T>;
  abstract createMany(data: TCreateData[]): Promise<T[]>;
  abstract findById(id: string): Promise<T | null>;
  abstract findByIds(ids: string[]): Promise<T[]>;
  abstract update(id: string, data: TUpdateData): Promise<T | null>;
  abstract delete(id: string): Promise<boolean>;

  // Default implementations that can be overridden
  async findAll(options?: {
    limit?: number;
    offset?: number;
    orderBy?: string;
    orderDirection?: 'ASC' | 'DESC';
    where?: Record<string, any>;
  }): Promise<T[]> {
    const whereClause = this.buildWhereClause(options?.where || {});
    const orderByClause = this.buildOrderByClause(
      options?.orderBy,
      options?.orderDirection
    );
    const limitClause = this.buildLimitClause(options?.limit, options?.offset);

    const sql = `
      SELECT * FROM ${this.tableName}
      ${whereClause.clause}
      ${orderByClause}
      ${limitClause.clause}
    `.trim();

    const params = [...whereClause.params, ...limitClause.params];

    return this.executeQuery<T>(sql, params);
  }

  async findOne(criteria: Record<string, any>): Promise<T | null> {
    const whereClause = this.buildWhereClause(criteria);

    const sql = `
      SELECT * FROM ${this.tableName}
      ${whereClause.clause}
      LIMIT 1
    `;

    return this.executeQueryOne<T>(sql, whereClause.params);
  }

  async findBy(
    criteria: Record<string, any>,
    options?: {
      limit?: number;
      offset?: number;
      orderBy?: string;
      orderDirection?: 'ASC' | 'DESC';
    }
  ): Promise<T[]> {
    const whereClause = this.buildWhereClause(criteria);
    const orderByClause = this.buildOrderByClause(
      options?.orderBy,
      options?.orderDirection
    );
    const limitClause = this.buildLimitClause(options?.limit, options?.offset);

    const sql = `
      SELECT * FROM ${this.tableName}
      ${whereClause.clause}
      ${orderByClause}
      ${limitClause.clause}
    `.trim();

    const params = [...whereClause.params, ...limitClause.params];

    return this.executeQuery<T>(sql, params);
  }

  async updateBy(
    criteria: Record<string, any>,
    data: TUpdateData
  ): Promise<number> {
    const whereClause = this.buildWhereClause(criteria);

    if (!whereClause.clause) {
      throw new Error('Update without WHERE clause is not allowed');
    }

    const updateFields = Object.keys(data as Record<string, any>);
    if (updateFields.length === 0) {
      return 0;
    }

    // SECURITY: Validate all column names in SET clause
    for (const field of updateFields) {
      try {
        SecurityValidator.validateColumnName(field);
      } catch (error) {
        throw new SecurityError(
          `Invalid column name in UPDATE SET clause: ${field}`,
          {
            column: field,
            error: error instanceof Error ? error.message : 'Unknown error',
          }
        );
      }
    }

    const setClause = updateFields.map((field) => `${field} = ?`).join(', ');
    const updateParams = Object.values(data as Record<string, any>);

    // SECURITY: Validate table name
    try {
      SecurityValidator.validateTableName(this.tableName);
    } catch {
      throw new SecurityError(`Invalid table name: ${this.tableName}`, {
        table: this.tableName,
      });
    }

    const sql = `
      UPDATE ${this.tableName}
      SET ${setClause}, updated_at = CURRENT_TIMESTAMP
      ${whereClause.clause}
    `;

    const params = [...updateParams, ...whereClause.params];
    const result = this.executeStatement(sql, params);

    return result.changes;
  }

  async deleteBy(criteria: Record<string, any>): Promise<number> {
    const whereClause = this.buildWhereClause(criteria);

    if (!whereClause.clause) {
      throw new Error('Delete without WHERE clause is not allowed');
    }

    const sql = `
      DELETE FROM ${this.tableName}
      ${whereClause.clause}
    `;

    const result = this.executeStatement(sql, whereClause.params);
    return result.changes;
  }

  async count(criteria?: Record<string, any>): Promise<number> {
    const whereClause = this.buildWhereClause(criteria || {});

    const sql = `
      SELECT COUNT(*) as count FROM ${this.tableName}
      ${whereClause.clause}
    `;

    const result = this.executeQueryOne<{ count: number }>(
      sql,
      whereClause.params
    );
    return result?.count || 0;
  }

  async exists(id: string): Promise<boolean> {
    const sql = `SELECT 1 FROM ${this.tableName} WHERE id = ? LIMIT 1`;
    const result = this.executeQueryOne(sql, [id]);
    return result !== null;
  }

  async rawQuery<R = any>(sql: string, params: any[] = []): Promise<R[]> {
    return this.executeQuery<R>(sql, params);
  }

  async rawQueryOne<R = any>(
    sql: string,
    params: any[] = []
  ): Promise<R | null> {
    return this.executeQueryOne<R>(sql, params);
  }

  /**
   * Execute operations within a transaction boundary
   * Uses the database service's transaction support with automatic rollback on error
   *
   * IMPORTANT: Callback must be synchronous for proper atomicity guarantees
   * better-sqlite3 requires synchronous callbacks for transactions
   *
   * @param callback - Synchronous function to execute within transaction
   * @returns Result of the callback
   * @throws Re-throws any error from callback after rollback
   */
  transaction<R>(callback: () => R): R {
    // Use the database service's withTransaction for proper nested transaction support
    return (this.db as any).withTransaction(callback);
  }

  /**
   * Execute a batch of synchronous operations within a single transaction
   * Useful for batch creates, updates, or deletes
   *
   * @param operations - Array of synchronous functions to execute
   * @returns Array of results from each operation
   */
  transactionBatch<R>(operations: Array<() => R>): R[] {
    return this.transaction(() => {
      const results: R[] = [];
      for (const operation of operations) {
        results.push(operation());
      }
      return results;
    });
  }

  /**
   * Legacy async transaction method - DEPRECATED
   *
   * @deprecated This method is fundamentally broken due to async gaps in transaction.
   * Use the synchronous transaction() method instead or convert operations to sync.
   *
   * This method is kept temporarily for backwards compatibility but will be removed.
   * Any async operations between BEGIN and COMMIT allow other operations to interleave,
   * breaking atomicity guarantees.
   */
  async transactionAsync<R>(callback: () => Promise<R>): Promise<R> {
    logger.warn(
      'transactionAsync is deprecated and unsafe - use synchronous transaction() instead'
    );

    const db = (this.db as any).db;
    db.prepare('BEGIN').run();

    try {
      const result = await callback();
      db.prepare('COMMIT').run();
      return result;
    } catch (error) {
      db.prepare('ROLLBACK').run();
      throw error;
    }
  }

  /**
   * Get performance metrics for this repository
   */
  getPerformanceMetrics() {
    return this.performanceMonitor.exportMetrics();
  }

  /**
   * Reset performance metrics
   */
  resetPerformanceMetrics() {
    this.performanceMonitor.reset();
  }
}
