// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityQuery } from '../SearchService.types';
import type { Entity, EntityType } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { RequestContext } from '../../../types/RequestContext';
import { trackSearchOperation } from '../../../utils/metrics';
import { logService } from '../../../utils/logging';
import { RowTransformers } from './helpers/RowTransformers';
import { EntitySearchHelpers } from './helpers/EntitySearchHelpers';
import { EntityQueryRepository } from '../../../repositories/entity/EntityQueryRepository';
import { RelationQueryRepository } from '../../../repositories/relation/RelationQueryRepository';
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
  // TODO(db-harmonize Phase 2): retire once findByProperty/searchByExactName/getCompanyDashboard migrate
  private stmtCache: Map<string, any> = new Map();
  private entityQueryRepo: EntityQueryRepository;
  private relationQueryRepo: RelationQueryRepository;

  constructor(db: IDatabaseAccess) {
    super('EntitySearchService', db as any);
    // Canonical repository access seam — both sub-repos accept the SAME
    // IDatabaseAccess passed in and extend BaseRepository, so the service no
    // longer touches `this.db.db.prepare` for these reads.
    this.entityQueryRepo = new EntityQueryRepository(db);
    this.relationQueryRepo = new RelationQueryRepository(db);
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
   * TODO(db-harmonize Phase 2): retire once findByProperty/searchByExactName/getCompanyDashboard migrate
   */
  clearStatementCache(): void {
    this.stmtCache.clear();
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

  private executeSearchQuery(
    options: SearchOptions
  ): Array<{ entity: Entity; score: number }> {
    return this.entityQueryRepo.searchScored(options);
  }

  private async buildSearchResults(
    rows: Array<{ entity: Entity; score: number }>,
    options: SearchOptions
  ): Promise<SearchResult[]> {
    const results: SearchResult[] = [];

    for (const { entity, score } of rows) {
      const searchResult: SearchResult = {
        entity,
        score,
      };

      if (options.include_relations) {
        searchResult.relations = await this.fetchEntityRelations(entity.id);
      }

      results.push(searchResult);
    }

    return results;
  }

  private async fetchEntityRelations(entityId: string): Promise<Relation[]> {
    return this.relationQueryRepo.findActiveForEntity(entityId);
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
      async () =>
        this.entityQueryRepo.searchByEntityQuery({
          ...query,
          // EntityQuery.source widens to (string|undefined)[]; the repo expects string[].
          // Drop any undefined entries (the array should never legitimately contain them).
          source: Array.isArray(query.source)
            ? query.source.filter((s): s is string => s !== undefined)
            : query.source,
        }),
      'searchEntities',
      reqContext
    );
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
        // SQLite json_extract returns 1/0 for booleans — coerce JS booleans
        const sql_value = typeof value === 'boolean' ? (value ? 1 : 0) : value;
        const sql = `
          SELECT * FROM entities
          WHERE type = ?
            AND is_current = 1
            AND json_extract(properties, ?) = ?
          ORDER BY created_at DESC
        `;
        const stmt = this.prepare(sql);
        const rows = stmt.all(
          entity_type,
          '$.' + sanitizedPath,
          sql_value
        ) as any[];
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
