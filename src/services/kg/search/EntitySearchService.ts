// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { EntityQuery } from '../../../types/knowledgeGraph';
import type { Entity, EntityType } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { RequestContext } from '../../../types/RequestContext';
import { trackSearchOperation } from '../../../utils/metrics';
import { logService } from '../../../utils/logging';
import { RowTransformers } from './helpers/RowTransformers';
import { EntitySearchHelpers } from './helpers/EntitySearchHelpers';
import {
  CompanyDashboardHelper,
  type CompanyDashboardOptions,
  type CompanyDashboardItem,
} from './helpers/CompanyDashboardHelper';

export interface SearchOptions {
  query: string;
  entity_types?: EntityType[];
  limit?: number;
  offset?: number;
  include_relations?: boolean;
  confidence_threshold?: number;
}

export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number;
  relations?: Relation[];
  highlights?: string[];
}

export type { CompanyDashboardOptions, CompanyDashboardItem };

/**
 * EntitySearchService
 * Handles entity-specific search operations and queries
 */
export class EntitySearchService extends BaseService {
  private stmtCache: Map<string, any> = new Map();
  private allowedOrderColumns: Set<string> = new Set([
    'name',
    'type',
    'created_at',
    'updated_at',
    'confidence',
  ]);
  private allowedOrderDirections: Set<string> = new Set(['ASC', 'DESC']);

  constructor(db: DatabaseService) {
    super('EntitySearchService', db);
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  /**
   * Get or create a prepared statement with caching
   * @param sql SQL query string (used as cache key)
   * @returns Prepared statement
   */
  private prepare(sql: string): any {
    // Normalize SQL for consistent caching (remove extra whitespace)
    const normalizedSql = sql.replace(/\s+/g, ' ').trim();

    if (!this.stmtCache.has(normalizedSql)) {
      const stmt = this.db!.db.prepare(normalizedSql);
      this.stmtCache.set(normalizedSql, stmt);
    }
    return this.stmtCache.get(normalizedSql)!;
  }

  /**
   * Clear prepared statement cache
   */
  clearStatementCache(): void {
    this.stmtCache.clear();
  }

  /**
   * Validate ORDER BY column against allowlist
   * @param column Column name to validate
   * @returns true if allowed, false otherwise
   */
  private validateOrderColumn(column: string): boolean {
    return this.allowedOrderColumns.has(column);
  }

  /**
   * Validate ORDER BY direction against allowlist
   * @param direction Direction to validate
   * @returns true if allowed, false otherwise
   */
  private validateOrderDirection(direction: string): boolean {
    return this.allowedOrderDirections.has(direction.toUpperCase());
  }

  /**
   * Universal search across all entities in the Knowledge Graph
   */
  async search(
    options: SearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('search');
    this.logSearchStart(options, reqContext);

    const startTime = performance.now();

    return this.withRetryAndContext(
      async () => {
        const rows = this.executeSearchQuery(options);
        const results = await this.buildSearchResults(rows, options);

        this.logSearchCompletion(
          options,
          results,
          performance.now() - startTime,
          reqContext
        );

        return results;
      },
      'search',
      reqContext
    );
  }

  private logSearchStart(
    options: SearchOptions,
    context: RequestContext
  ): void {
    logService.debug('Performing keyword search', context, {
      service: 'EntitySearchService',
      operation: 'search',
      metadata: {
        queryLength: options.query.length,
        entityTypes: options.entity_types,
        limit: options.limit || 50,
      },
    });
  }

  private executeSearchQuery(options: SearchOptions): any[] {
    const {
      query,
      entity_types,
      limit = 50,
      offset = 0,
      confidence_threshold = 0.1,
    } = options;

    let sql = `
      SELECT DISTINCT e.*,
             CASE
               WHEN e.name LIKE ? THEN 10
               WHEN json_extract(e.properties, '$') LIKE ? THEN 5
               ELSE 1
             END as score
      FROM entities e
      WHERE e.is_current = 1
        AND e.confidence >= ?
        AND (e.name LIKE ? OR json_extract(e.properties, '$') LIKE ?)
    `;

    const params: any[] = [
      `%${query}%`,
      `%${query}%`,
      confidence_threshold,
      `%${query}%`,
      `%${query}%`,
    ];

    if (entity_types && entity_types.length > 0) {
      sql += ` AND e.type IN (${entity_types.map(() => '?').join(',')})`;
      params.push(...entity_types);
    }

    sql += ` ORDER BY score DESC, e.name ASC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const stmt = this.prepare(sql);
    return stmt.all(...params) as any[];
  }

  private async buildSearchResults(
    rows: any[],
    options: SearchOptions
  ): Promise<SearchResult[]> {
    const results: SearchResult[] = [];

    for (const row of rows) {
      const entity = RowTransformers.rowToEntity(row);
      const searchResult: SearchResult = {
        entity,
        score: row.score,
      };

      if (options.include_relations) {
        searchResult.relations = await this.fetchEntityRelations(entity.id);
      }

      results.push(searchResult);
    }

    return results;
  }

  private async fetchEntityRelations(entityId: string): Promise<Relation[]> {
    const relationSql = `
      SELECT * FROM relations
      WHERE (from_entity_id = ? OR to_entity_id = ?)
        AND is_current = 1
      ORDER BY strength DESC
      LIMIT 10
    `;
    const relationRows = this.db!.db.prepare(relationSql).all(
      entityId,
      entityId
    ) as any[];

    return relationRows.map(RowTransformers.rowToRelation);
  }

  private logSearchCompletion(
    options: SearchOptions,
    results: SearchResult[],
    duration: number,
    context: RequestContext
  ): void {
    trackSearchOperation('keyword', results.length, duration);
    logService.info('Keyword search completed', context, {
      service: 'EntitySearchService',
      operation: 'search',
      performance: { duration },
      metadata: {
        queryLength: options.query.length,
        resultCount: results.length,
      },
    });
  }

  /**
   * Search entities using EntityQuery interface
   * This method provides compatibility with the Knowledge Graph architecture
   */
  async searchEntities(
    query: EntityQuery,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    const reqContext = context || this.createDefaultContext('searchEntities');

    return this.withRetryAndContext(
      async () => {
        const { baseSQL, baseParams } = this.buildEntityQuerySQL(query);
        const stmt = this.db!.db.prepare(baseSQL);
        let rows = stmt.all(...baseParams) as any[];

        rows = this.applyManualFilters(query, rows);
        return rows.map((row) => RowTransformers.rowToEntity(row));
      },
      'searchEntities',
      reqContext
    );
  }

  private buildEntityQuerySQL(query: EntityQuery): {
    baseSQL: string;
    baseParams: any[];
  } {
    let baseSQL = `SELECT * FROM entities WHERE is_current = 1`;
    const baseParams: any[] = [];

    baseSQL = this.addNameFilter(query, baseSQL, baseParams);
    baseSQL = this.addConfidenceFilter(query, baseSQL, baseParams);
    baseSQL = this.addSourceFilter(query, baseSQL, baseParams);
    baseSQL = this.addObservationsFilter(query, baseSQL);
    baseSQL = this.addOrdering(query, baseSQL);

    return { baseSQL, baseParams };
  }

  private addNameFilter(
    query: EntityQuery,
    baseSQL: string,
    baseParams: any[]
  ): string {
    if (query.name_contains) {
      baseParams.push(`%${query.name_contains}%`);
      return baseSQL + ` AND name LIKE ?`;
    }
    return baseSQL;
  }

  private addConfidenceFilter(
    query: EntityQuery,
    baseSQL: string,
    baseParams: any[]
  ): string {
    if (query.confidence_min !== undefined) {
      baseParams.push(query.confidence_min);
      return baseSQL + ` AND confidence >= ?`;
    }
    return baseSQL;
  }

  private addSourceFilter(
    query: EntityQuery,
    baseSQL: string,
    baseParams: any[]
  ): string {
    if (query.source) {
      const sources = Array.isArray(query.source)
        ? query.source
        : [query.source];
      baseParams.push(...sources);
      return baseSQL + ` AND source IN (${sources.map(() => '?').join(',')})`;
    }
    return baseSQL;
  }

  private addObservationsFilter(query: EntityQuery, baseSQL: string): string {
    if (query.has_observations !== undefined) {
      if (query.has_observations) {
        return (
          baseSQL +
          ` AND EXISTS (SELECT 1 FROM observations WHERE entity_id = entities.id)`
        );
      }
      return (
        baseSQL +
        ` AND NOT EXISTS (SELECT 1 FROM observations WHERE entity_id = entities.id)`
      );
    }
    return baseSQL;
  }

  private addOrdering(query: EntityQuery, baseSQL: string): string {
    if (query.order_by && this.validateOrderColumn(query.order_by)) {
      const direction =
        query.order_direction &&
        this.validateOrderDirection(query.order_direction)
          ? query.order_direction
          : 'DESC';
      return baseSQL + ` ORDER BY ${query.order_by} ${direction}`;
    }
    return baseSQL + ` ORDER BY created_at DESC`;
  }

  private applyManualFilters(query: EntityQuery, rows: any[]): any[] {
    // CRITICAL WORKAROUND: better-sqlite3-multiple-ciphers has a bug where WHERE type = ?
    // returns wrong entities. We must filter manually in JavaScript.
    if (query.type) {
      const types = Array.isArray(query.type) ? query.type : [query.type];
      rows = rows.filter((row: any) => types.includes(row.type));
    }

    // Manual pagination (after filtering)
    if (query.limit) {
      const offset = query.offset || 0;
      rows = rows.slice(offset, offset + query.limit);
    }

    return rows;
  }

  /**
   * Search entities by name - compatibility method for ContactServiceFacade
   */
  async searchByName(
    name: string,
    entityType?: EntityType
  ): Promise<ServiceResult<Entity[]>> {
    return this.searchEntities({
      name_contains: name,
      type: entityType,
      limit: 100,
    });
  }

  /**
   * Find entities by exact property match
   */
  async findByProperty(
    entity_type: EntityType,
    property_path: string,
    value: any,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    const reqContext = context || this.createDefaultContext('findByProperty');

    return this.withRetryAndContext(
      async () => {
        const sanitizedPath =
          EntitySearchHelpers.validatePropertyPath(property_path);
        const allOfType = this.fetchEntitiesByType(entity_type);
        const rows = this.filterByPropertyValue(
          allOfType,
          sanitizedPath,
          value
        );

        return rows.map(RowTransformers.rowToEntity);
      },
      'findByProperty',
      reqContext
    );
  }

  /**
   * Search for entities by exact first + last name (case-insensitive, trimmed).
   */
  async searchByExactName(
    firstName: string,
    lastName: string,
    entityType: EntityType = 'Contact',
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    const reqContext =
      context || this.createDefaultContext('searchByExactName');

    return this.withRetryAndContext(
      async () => {
        const sql = `
          SELECT * FROM entities
          WHERE type = ?
            AND is_current = 1
            AND LOWER(json_extract(properties, '$.first_name')) = LOWER(?)
            AND LOWER(json_extract(properties, '$.last_name')) = LOWER(?)
          ORDER BY created_at DESC
        `;
        const stmt = this.prepare(sql);
        const rows = stmt.all(
          entityType,
          firstName.trim(),
          lastName.trim()
        ) as any[];
        return rows.map(RowTransformers.rowToEntity);
      },
      'searchByExactName',
      reqContext
    );
  }

  private fetchEntitiesByType(entityType: EntityType): any[] {
    const typeFilterSql = `
      SELECT * FROM entities
      WHERE type = ?
        AND is_current = 1
      ORDER BY created_at DESC
    `;

    const stmt = this.db!.db.prepare(typeFilterSql);
    return stmt.all(entityType) as any[];
  }

  private filterByPropertyValue(
    rows: any[],
    propertyPath: string,
    value: any
  ): any[] {
    return rows.filter((row: any) => {
      try {
        const properties =
          typeof row.properties === 'string'
            ? JSON.parse(row.properties)
            : row.properties;

        const actualValue = EntitySearchHelpers.navigatePropertyPath(
          properties,
          propertyPath
        );
        return actualValue === value;
      } catch {
        return false;
      }
    });
  }

  /**
   * Find entities by email address
   */
  async findByEmail(
    email: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    const reqContext = context || this.createDefaultContext('findByEmail');

    return this.withRetryAndContext(
      async () => {
        // Search ONLY Email entities (arrays-only structure)
        // Contact emails are stored as dedicated Email entities with has_email relations
        const emailEntities = await this.findByProperty(
          'Email',
          'address',
          email,
          reqContext
        );

        return emailEntities.data || [];
      },
      'findByEmail',
      reqContext
    );
  }

  /**
   * Find entities by phone number
   */
  async findByPhone(
    phone: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    const reqContext = context || this.createDefaultContext('findByPhone');

    return this.withRetryAndContext(
      async () => {
        const normalizedPhone = phone.replace(/\D/g, '');

        const originalResults = await EntitySearchHelpers.findPhoneEntities(
          phone,
          reqContext,
          this.findByProperty.bind(this)
        );
        const normalizedResults =
          await EntitySearchHelpers.findNormalizedPhoneEntities(
            phone,
            normalizedPhone,
            reqContext,
            this.findByProperty.bind(this)
          );

        const allEntities = [...originalResults, ...normalizedResults];
        return EntitySearchHelpers.deduplicateEntities(allEntities);
      },
      'findByPhone',
      reqContext
    );
  }

  /**
   * Find companies by email domain
   * Enables company extraction from email addresses
   * @param domain - Email domain (e.g., "acme.com" from "john@acme.com")
   * @returns Companies matching the domain, excluding free email providers
   */
  async findCompanyByDomain(domain: string): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        // Skip free email providers
        const freeProviders = [
          'gmail.com',
          'outlook.com',
          'hotmail.com',
          'yahoo.com',
          'icloud.com',
          'protonmail.com',
          'aol.com',
          'mail.com',
        ];

        const normalizedDomain = domain.toLowerCase().trim();

        if (freeProviders.includes(normalizedDomain)) {
          logger.info('Skipping company search for free email provider', {
            domain: normalizedDomain,
          });
          return [];
        }

        // Search for companies with matching domain property
        const companies = await this.findByProperty(
          'Company' as EntityType,
          'domain',
          normalizedDomain
        );

        return companies.data || [];
      },
      {
        service: this.serviceName,
        operation: 'findCompanyByDomain',
      }
    );
  }

  /**
   * Get company dashboard data with aggregated metrics
   * Optimized single-query approach for dashboard display
   * Uses SQL JOIN and GROUP BY for maximum performance
   *
   * @param options - Filtering, pagination, and ordering options
   * @returns ServiceResult with CompanyDashboardItem array
   */
  async getCompanyDashboard(
    options: CompanyDashboardOptions = {}
  ): Promise<ServiceResult<CompanyDashboardItem[]>> {
    return safeExecute(
      async () => {
        const { sql, params } =
          CompanyDashboardHelper.buildDashboardSQL(options);

        const stmt = this.prepare(sql);
        const rows = stmt.all(...params) as any[];

        return CompanyDashboardHelper.transformToCompanyDashboardItems(rows);
      },
      {
        service: this.serviceName,
        operation: 'getCompanyDashboard',
      }
    );
  }
}
