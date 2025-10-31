/**
 * EntityQueryBuilder - SQL Query Construction for Knowledge Graph
 *
 * Responsibilities:
 * - Build complex WHERE clauses from filters
 * - JSON property filtering with security validation
 * - Pagination and sorting
 * - Prepared statement caching
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { DatabaseService, ServiceResult } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type {
  Entity,
  EntityType,
  EntityQueryFilter,
  EntityQueryOptions,
  EntityQueryResult,
} from '../../../types/kg';

export class EntityQueryBuilder extends BaseServiceDB {
  private statementCache: Map<string, any> = new Map();

  // Security allowlists
  private readonly ALLOWED_JSON_PATHS = new Set([
    'first_name',
    'last_name',
    'email',
    'phone',
    'company_name',
    'job_title',
    'bio',
    'location',
    'website',
    'industry',
    'address',
    'title',
    'start_time',
    'end_time',
    'description',
    'key',
    'value',
    'category',
  ]);

  private readonly ALLOWED_ORDER_COLUMNS = new Set([
    'id',
    'type',
    'name',
    'created_at',
    'updated_at',
    'confidence',
    'is_current',
  ]);

  constructor(db: DatabaseService) {
    super('EntityQueryBuilder', db);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Build and execute entity query
   */
  async buildEntityQuery(
    filters: EntityQueryFilter,
    options?: EntityQueryOptions
  ): Promise<ServiceResult<EntityQueryResult>> {
    return safeExecute(
      async () => {
        const { sql: whereClause, params: whereParams } =
          this.buildWhereClause(filters);

        const orderClause = this.buildOrderClause(options);
        const limitClause = this.buildLimitClause(options);

        const query = `
          SELECT * FROM entities
          ${whereClause}
          ${orderClause}
          ${limitClause}
        `;

        const entities = this.executeQuery<Entity>(query, whereParams);

        const countResult = await this.countEntities(filters);
        const total = countResult.success ? (countResult.data ?? 0) : 0;

        return {
          entities,
          total,
          limit: options?.limit ?? entities.length,
          offset: options?.offset ?? 0,
        };
      },
      {
        service: this.serviceName,
        operation: 'buildEntityQuery',
      }
    );
  }

  /**
   * Count entities matching filters
   */
  async countEntities(
    filters: EntityQueryFilter
  ): Promise<ServiceResult<number>> {
    return safeExecute(
      async () => {
        const { sql: whereClause, params: whereParams } =
          this.buildWhereClause(filters);

        const query = `SELECT COUNT(*) as count FROM entities ${whereClause}`;
        const result = this.executeQuery<{ count: number }>(query, whereParams);
        return result[0]?.count ?? 0;
      },
      {
        service: this.serviceName,
        operation: 'countEntities',
      }
    );
  }

  /**
   * Build WHERE clause from filters
   */
  private buildWhereClause(filters: EntityQueryFilter): {
    sql: string;
    params: any[];
  } {
    const conditions: string[] = [];
    const params: any[] = [];

    conditions.push('is_current = 1');
    conditions.push('deleted_at IS NULL');

    if (filters.type) {
      if (Array.isArray(filters.type)) {
        const placeholders = filters.type.map(() => '?').join(', ');
        conditions.push(`type IN (${placeholders})`);
        params.push(...filters.type);
      } else {
        conditions.push('type = ?');
        params.push(filters.type);
      }
    }

    if (filters.properties) {
      for (const [key, value] of Object.entries(filters.properties)) {
        if (!this.validateJsonPath(key)) continue;

        if (value === null) {
          conditions.push(`json_extract(properties, '$.${key}') IS NULL`);
        } else if (typeof value === 'string' && value.includes('%')) {
          conditions.push(`json_extract(properties, '$.${key}') LIKE ?`);
          params.push(value);
        } else {
          conditions.push(`json_extract(properties, '$.${key}') = ?`);
          params.push(value);
        }
      }
    }

    if (filters.created_after) {
      conditions.push('created_at >= ?');
      params.push(filters.created_after.toISOString());
    }

    if (filters.created_before) {
      conditions.push('created_at <= ?');
      params.push(filters.created_before.toISOString());
    }

    if (filters.confidence_min !== undefined) {
      conditions.push('confidence >= ?');
      params.push(filters.confidence_min);
    }

    if (filters.confidence_max !== undefined) {
      conditions.push('confidence <= ?');
      params.push(filters.confidence_max);
    }

    const sql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return { sql, params };
  }

  private buildOrderClause(options?: EntityQueryOptions): string {
    if (!options?.order_by || !this.validateOrderColumn(options.order_by)) {
      return 'ORDER BY created_at DESC';
    }

    const direction = options.order_direction ?? 'DESC';
    return `ORDER BY ${options.order_by} ${direction}`;
  }

  private buildLimitClause(options?: EntityQueryOptions): string {
    if (!options?.limit) return '';

    const limit = options.limit;
    const offset = options.offset ?? 0;
    return `LIMIT ${limit} OFFSET ${offset}`;
  }

  private validateJsonPath(path: string): boolean {
    const basePath = path.replace(/\[\d+\]/g, '');
    return this.ALLOWED_JSON_PATHS.has(basePath);
  }

  private validateOrderColumn(column: string): boolean {
    return this.ALLOWED_ORDER_COLUMNS.has(column);
  }

  clearCache(): void {
    this.statementCache.clear();
  }

  getCacheStats(): { size: number } {
    return { size: this.statementCache.size };
  }
}
