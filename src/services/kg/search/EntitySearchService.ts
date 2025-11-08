/* eslint-disable max-lines-per-function -- Search methods require extensive logic for multiple search strategies */
/* eslint-disable security/detect-object-injection -- Dynamic property access required for flexible search across entity properties */
/* global performance */
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { EntityQuery } from '../../../types/knowledgeGraph';
import type { Entity, EntityType } from '../EntityService.types';
import type { Relation } from '../RelationshipService';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { RequestContext } from '../../../types/RequestContext';
import { trackSearchOperation } from '../../../utils/metrics';
import { logService } from '../../../utils/logging';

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

export interface CompanyDashboardOptions {
  search?: string;
  industry?: string;
  limit?: number;
  offset?: number;
  orderBy?: 'name' | 'contact_count' | 'created_at';
  orderDirection?: 'ASC' | 'DESC';
}

export interface CompanyDashboardItem {
  // Core company fields
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;

  // Aggregated metrics
  contact_count: number;

  // Metadata
  created_at: string;
  updated_at: string;
}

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

  /**
   * Get or create a prepared statement with caching
   * @param sql SQL query string (used as cache key)
   * @returns Prepared statement
   */
  private prepare(sql: string): any {
    // Normalize SQL for consistent caching (remove extra whitespace)
    const normalizedSql = sql.replace(/\s+/g, ' ').trim();

    if (!this.stmtCache.has(normalizedSql)) {
      const stmt = this.db.db.prepare(normalizedSql);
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

    // Log search operation start
    logService.debug('Performing keyword search', reqContext, {
      service: 'EntitySearchService',
      operation: 'search',
      metadata: {
        queryLength: options.query.length,
        entityTypes: options.entity_types,
        limit: options.limit || 50,
      },
    });

    const startTime = performance.now();

    return this.withRetryAndContext(
      async () => {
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
          AND (
            e.name LIKE ? OR
            json_extract(e.properties, '$') LIKE ?
          )
      `;

        const params: any[] = [
          `%${query}%`, // name exact match bonus
          `%${query}%`, // properties match bonus
          confidence_threshold,
          `%${query}%`, // name search
          `%${query}%`, // properties search
        ];

        // Filter by entity types if specified
        if (entity_types && entity_types.length > 0) {
          sql += ` AND e.type IN (${entity_types.map(() => '?').join(',')})`;
          params.push(...entity_types);
        }

        sql += ` ORDER BY score DESC, e.name ASC`;

        if (limit) {
          sql += ` LIMIT ?`;
          params.push(limit);
        }

        if (offset) {
          sql += ` OFFSET ?`;
          params.push(offset);
        }

        const stmt = this.prepare(sql);
        const rows = stmt.all(...params) as any[];

        const results: SearchResult[] = [];

        for (const row of rows) {
          const entity = this.rowToEntity(row);
          const searchResult: SearchResult = {
            entity,
            score: row.score,
          };

          // Include relations if requested
          if (options.include_relations) {
            const relationSql = `
            SELECT * FROM relations
            WHERE (from_entity_id = ? OR to_entity_id = ?)
              AND is_current = 1
            ORDER BY strength DESC
            LIMIT 10
          `;
            const relationRows = this.db.db
              .prepare(relationSql)
              .all(entity.id, entity.id) as any[];
            searchResult.relations = relationRows.map(this.rowToRelation);
          }

          results.push(searchResult);
        }

        const duration = performance.now() - startTime;

        // Track search operation metrics
        trackSearchOperation('keyword', results.length, duration);

        // Log search completion
        logService.info('Keyword search completed', reqContext, {
          service: 'EntitySearchService',
          operation: 'search',
          performance: { duration },
          metadata: {
            queryLength: options.query.length,
            resultCount: results.length,
          },
        });

        return results;
      },
      'search',
      reqContext
    );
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
        // CRITICAL WORKAROUND: better-sqlite3-multiple-ciphers has a bug where WHERE type = ?
        // returns wrong entities. We must filter manually in JavaScript.

        // Build SQL query without type filter (will be applied manually)
        let baseSQL = `SELECT * FROM entities WHERE is_current = 1`;
        const baseParams: any[] = [];

        // Add non-type filters to SQL
        if (query.name_contains) {
          baseSQL += ` AND name LIKE ?`;
          baseParams.push(`%${query.name_contains}%`);
        }
        if (query.confidence_min !== undefined) {
          baseSQL += ` AND confidence >= ?`;
          baseParams.push(query.confidence_min);
        }
        if (query.source) {
          const sources = Array.isArray(query.source)
            ? query.source
            : [query.source];
          baseSQL += ` AND source IN (${sources.map(() => '?').join(',')})`;
          baseParams.push(...sources);
        }
        if (query.has_observations !== undefined) {
          if (query.has_observations) {
            baseSQL += ` AND EXISTS (SELECT 1 FROM observations WHERE entity_id = entities.id)`;
          } else {
            baseSQL += ` AND NOT EXISTS (SELECT 1 FROM observations WHERE entity_id = entities.id)`;
          }
        }

        // Add ordering
        if (query.order_by && this.validateOrderColumn(query.order_by)) {
          const direction =
            query.order_direction &&
            this.validateOrderDirection(query.order_direction)
              ? query.order_direction
              : 'DESC';
          baseSQL += ` ORDER BY ${query.order_by} ${direction}`;
        } else {
          baseSQL += ` ORDER BY created_at DESC`;
        }

        const stmt = this.db.db.prepare(baseSQL);
        let rows = stmt.all(...baseParams) as any[];

        // MANUAL TYPE FILTER (workaround for bug)
        if (query.type) {
          const types = Array.isArray(query.type) ? query.type : [query.type];
          rows = rows.filter((row: any) => types.includes(row.type));
        }

        // Manual pagination (after filtering)
        if (query.limit) {
          const offset = query.offset || 0;
          rows = rows.slice(offset, offset + query.limit);
        }

        // Convert rows to Entity objects
        return rows.map((row) => this.rowToEntity(row));
      },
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
        // Validate and sanitize property_path to prevent SQL injection
        const sanitizedPath = property_path.replace(/[^a-zA-Z0-9_.-]/g, '');
        if (sanitizedPath !== property_path) {
          throw new Error('Invalid property path: contains illegal characters');
        }

        // CRITICAL FIX: There appears to be a bug in better-sqlite3-multiple-ciphers
        // where the WHERE clause with multiple conditions doesn't work correctly.
        // We need to filter results manually to ensure correctness.

        // First, get all entities of the specified type
        const typeFilterSql = `
          SELECT * FROM entities
          WHERE type = ?
            AND is_current = 1
          ORDER BY created_at DESC
        `;

        const stmt = this.db.db.prepare(typeFilterSql);
        const allOfType = stmt.all(entity_type) as any[];

        // Then filter by the JSON property value in JavaScript
        const rows = allOfType.filter((row: any) => {
          try {
            const properties =
              typeof row.properties === 'string'
                ? JSON.parse(row.properties)
                : row.properties;

            // Navigate the property path
            const pathParts = sanitizedPath.split('.');
            let currentValue: any = properties;

            for (const part of pathParts) {
              if (currentValue === null || currentValue === undefined) {
                return false;
              }

              currentValue = currentValue[part];
            }

            // Check if the value matches
            return currentValue === value;
          } catch {
            return false;
          }
        });

        return rows.map(this.rowToEntity);
      },
      'findByProperty',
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
        // Normalize phone number for search (remove formatting)
        const normalizedPhone = phone.replace(/\D/g, '');

        const phoneEntities = await this.findByProperty(
          'Phone' as EntityType,
          'number',
          phone,
          reqContext
        );
        const contactsWithPhone = await this.findByProperty(
          'Contact' as EntityType,
          'phone',
          phone,
          reqContext
        );

        // Also search by normalized phone
        let normalizedResults: Entity[] = [];
        if (normalizedPhone !== phone) {
          const normalizedPhoneEntities = await this.findByProperty(
            'Phone' as EntityType,
            'number',
            normalizedPhone,
            reqContext
          );
          const normalizedContactsWithPhone = await this.findByProperty(
            'Contact' as EntityType,
            'phone',
            normalizedPhone,
            reqContext
          );
          normalizedResults = [
            ...(normalizedPhoneEntities.data || []),
            ...(normalizedContactsWithPhone.data || []),
          ];
        }

        const allEntities = [
          ...(phoneEntities.data || []),
          ...(contactsWithPhone.data || []),
          ...normalizedResults,
        ];

        // Remove duplicates
        return allEntities.filter(
          (entity, index, self) =>
            // eslint-disable-next-line max-nested-callbacks -- Standard deduplication pattern with filter+findIndex
            index === self.findIndex((e) => e.id === entity.id)
        );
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
        // Build optimized query with aggregation
        let sql = `
          SELECT
            e.id,
            e.name,
            e.properties,
            e.created_at,
            e.updated_at,
            COUNT(DISTINCT CASE
              WHEN r.relation_type = 'works_at' AND r.is_current = 1
              THEN r.from_entity_id
            END) as contact_count
          FROM entities e
          LEFT JOIN relations r ON r.to_entity_id = e.id
          WHERE e.type = 'Company'
            AND e.is_current = 1
        `;

        const params: any[] = [];

        // Apply search filter
        if (options.search) {
          sql += ` AND e.name LIKE ?`;
          params.push(`%${options.search}%`);
        }

        // Apply industry filter
        if (options.industry) {
          sql += ` AND json_extract(e.properties, '$.industry') = ?`;
          params.push(options.industry);
        }

        // Group by company
        sql += ` GROUP BY e.id`;

        // Apply ordering
        const orderBy = options.orderBy || 'name';
        const orderDirection = options.orderDirection || 'ASC';

        if (orderBy === 'contact_count') {
          sql += ` ORDER BY contact_count ${orderDirection}`;
        } else if (this.validateOrderColumn(orderBy)) {
          sql += ` ORDER BY e.${orderBy} ${orderDirection}`;
        } else {
          sql += ` ORDER BY e.name ASC`;
        }

        // Apply pagination
        const limit = options.limit || 50;
        const offset = options.offset || 0;
        sql += ` LIMIT ? OFFSET ?`;
        params.push(limit, offset);

        // Execute query with prepared statement
        const stmt = this.prepare(sql);
        const rows = stmt.all(...params) as any[];

        // Transform results to typed dashboard items
        const companies: CompanyDashboardItem[] = rows.map((row) => {
          const properties = JSON.parse(row.properties || '{}');

          return {
            id: row.id,
            name: row.name,
            domain: properties.domain,
            industry: properties.industry,
            sector: properties.sector,
            website: properties.website,
            location: properties.location,
            contact_count: row.contact_count || 0,
            created_at: row.created_at,
            updated_at: row.updated_at,
          };
        });

        return companies;
      },
      {
        service: this.serviceName,
        operation: 'getCompanyDashboard',
      }
    );
  }

  private rowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: JSON.parse(row.properties || '{}'),
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      encrypted_properties: row.encrypted_properties,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }

  private rowToRelation(row: any): Relation {
    const properties = row.properties ? JSON.parse(row.properties) : {};

    return {
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      relation_type: row.relation_type,
      properties,
      strength: properties.strength,
      confidence: row.confidence,
      source: row.source,
      source_metadata: properties.source_metadata,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
    };
  }
}