// SPDX-License-Identifier: EUPL-1.2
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
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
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
    'linkedin_url',
    'company',
    'headline',
    'profile_photo_url',
    'company_logo_url',
    'source',
    'provider',
    'status',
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

  // Maps sortable field names to SQL expressions for JSON properties
  private readonly SORT_FIELD_MAP: Record<string, string> = {
    industry: "json_extract(properties, '$.industry')",
    website: "json_extract(properties, '$.website')",
    location: "json_extract(properties, '$.location')",
    job_title: "json_extract(properties, '$.job_title')",
    company_name: "json_extract(properties, '$.company_name')",
  };

  constructor(db: IDatabaseAccess) {
    super('EntityQueryBuilder', db as any);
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

        const rawRows = this.executeQuery<Entity>(query, whereParams);

        // Parse JSON properties - executeQuery returns raw rows with properties as JSON string
        const entities = rawRows.map((row) => ({
          ...row,
          properties:
            typeof row.properties === 'string'
              ? JSON.parse(row.properties || '{}')
              : row.properties || {},
        }));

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
  // eslint-disable-next-line sonarjs/cognitive-complexity -- Complex filtering logic requires multiple conditions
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

    const sql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return { sql, params };
  }

  private buildOrderClause(options?: EntityQueryOptions): string {
    if (!options?.order_by || !this.validateOrderColumn(options.order_by)) {
      return 'ORDER BY created_at DESC';
    }

    const dir = (options.order_direction ?? 'DESC').toUpperCase();
    const direction = dir === 'ASC' ? 'ASC' : 'DESC';
    const sortExpr = this.SORT_FIELD_MAP[options.order_by] ?? options.order_by;
    return `ORDER BY ${sortExpr} ${direction}`;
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
    return (
      this.ALLOWED_ORDER_COLUMNS.has(column) || column in this.SORT_FIELD_MAP
    );
  }

  clearCache(): void {
    this.statementCache.clear();
  }

  getCacheStats(): { size: number } {
    return { size: this.statementCache.size };
  }

  /**
   * Get navigation info for an entity (previous and next IDs)
   * Optimized for cursor-based navigation without loading all entities
   */
  async getEntityNavigation(
    currentId: string,
    entityType?: EntityType
  ): Promise<
    ServiceResult<{
      previousId?: string;
      nextId?: string;
      currentPosition?: number;
      totalItems?: number;
    }>
  > {
    return safeExecute(
      async () => {
        // Get current entity to determine its type if not provided
        let type = entityType;
        if (!type) {
          const stmt = this.db.db.prepare(
            'SELECT type FROM entities WHERE id = ?'
          );
          const currentRow = stmt.get(currentId) as any;
          if (!currentRow) {
            return { previousId: undefined, nextId: undefined };
          }
          type = currentRow.type;
        }

        // Get previous entity ID (ordered by created_at DESC, then by id for consistency)
        const prevStmt = this.db.db.prepare(`
          SELECT id FROM entities
          WHERE type = ?
            AND is_current = 1
            AND (created_at < (SELECT created_at FROM entities WHERE id = ?)
                 OR (created_at = (SELECT created_at FROM entities WHERE id = ?) AND id < ?))
          ORDER BY created_at DESC, id DESC
          LIMIT 1
        `);

        const prevRow = prevStmt.get(
          type,
          currentId,
          currentId,
          currentId
        ) as any;
        const previousId = prevRow?.id;

        // Get next entity ID (ordered by created_at ASC, then by id for consistency)
        const nextStmt = this.db.db.prepare(`
          SELECT id FROM entities
          WHERE type = ?
            AND is_current = 1
            AND (created_at > (SELECT created_at FROM entities WHERE id = ?)
                 OR (created_at = (SELECT created_at FROM entities WHERE id = ?) AND id > ?))
          ORDER BY created_at ASC, id ASC
          LIMIT 1
        `);

        const nextRow = nextStmt.get(
          type,
          currentId,
          currentId,
          currentId
        ) as any;
        const nextId = nextRow?.id;

        // Count total entities and current position in a single query
        const positionStmt = this.db.db.prepare(`
          SELECT
            COUNT(*) AS total,
            SUM(CASE
              WHEN created_at < (SELECT created_at FROM entities WHERE id = ?)
                OR (created_at = (SELECT created_at FROM entities WHERE id = ?) AND id < ?)
              THEN 1 ELSE 0 END) AS position_before
          FROM entities
          WHERE type = ? AND is_current = 1
        `);

        const positionRow = positionStmt.get(
          currentId,
          currentId,
          currentId,
          type
        ) as any;
        const totalItems = positionRow?.total ?? undefined;
        const currentPosition =
          positionRow != null
            ? (positionRow.position_before ?? 0) + 1
            : undefined;

        return {
          previousId,
          nextId,
          currentPosition,
          totalItems,
        };
      },
      {
        operation: 'getEntityNavigation',
        context: 'EntityQueryBuilder',
      }
    );
  }
}
