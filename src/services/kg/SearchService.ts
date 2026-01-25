/* eslint-disable max-lines -- Search service requires comprehensive search functionality including vector search, deduplication, and network traversal */
/* eslint-disable sonarjs/cognitive-complexity -- Complex search algorithms with multiple strategies inherently have higher cognitive complexity */
/* eslint-disable complexity -- Search methods require multiple conditional branches for different entity types and search strategies */
/* eslint-disable max-lines-per-function -- Search methods require extensive logic for multiple search strategies */

import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';
import type { EntityQuery } from '../../types/knowledgeGraph';
import { logger } from '../../utils/logger';

import { safeExecute } from '../../utils/modernErrorHandling';
import type { Entity, EntityType } from './EntityService.types';
import type { Relation } from './RelationshipService.types';
import type { OpikService } from './integrations/OpikService';
import { RequestContext } from '../../types/RequestContext';
import type { TransformersService } from './TransformersService';
import type { IVectorRepository } from '../../repositories/interfaces/IVectorRepository';

// Import metrics and logging
import { trackSearchOperation } from '../../utils/metrics';
import { logService, structuredLogger } from '../../utils/logging';
// VectorService types (to be replaced by TransformersService)
export interface VectorSearchResult {
  entityId: string;
  similarity: number;
  metadata?: any;
}

export interface VectorSearchOptions {
  query?: string;
  embedding?: Float32Array;
  limit?: number;
  threshold?: number;
}

export interface VectorService {
  searchSimilar: (
    options: VectorSearchOptions
  ) => Promise<ServiceResult<VectorSearchResult[]>>;
}

export interface SearchOptions {
  query: string;
  entity_types?: EntityType[];
  limit?: number;
  offset?: number;
  include_relations?: boolean;
  confidence_threshold?: number;
}

export interface SemanticSearchOptions extends SearchOptions {
  use_embeddings?: boolean;
  similarity_threshold?: number;
}

export interface DuplicateSearchOptions {
  entity_type: EntityType;
  properties: Record<string, any>;
  similarity_threshold?: number;
  max_results?: number;
}

export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number;
  relations?: Relation[];
  highlights?: string[];
}

export interface EntityNetwork {
  central_entity: Entity;
  connected_entities: Entity[];
  relations: Relation[];
  depth: number;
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

export class SearchService extends BaseService {
  private vectorService?: VectorService;
  private opikService?: OpikService;
  private transformersService?: TransformersService;
  private vectorRepository?: IVectorRepository;
  private stmtCache: Map<string, any> = new Map();
  private allowedOrderColumns: Set<string> = new Set([
    'name',
    'type',
    'created_at',
    'updated_at',
    'confidence',
  ]);
  private allowedOrderDirections: Set<string> = new Set(['ASC', 'DESC']);

  constructor(
    db: DatabaseService,
    vectorService?: VectorService,
    opikService?: OpikService,
    transformersService?: TransformersService,
    vectorRepository?: IVectorRepository
  ) {
    super('SearchService', db);
    this.vectorService = vectorService;
    this.opikService = opikService;
    this.transformersService = transformersService;
    this.vectorRepository = vectorRepository;
  }

  protected async initializeService(): Promise<void> {
    // Initialize FTS5 virtual table for full-text search
    // Wrapped in try-catch to ensure initialization never fails
    try {
      await this.initializeFTS();
    } catch (error) {
      // FTS initialization is optional - service can work without it
      logger.warn(
        'FTS initialization failed, continuing without FTS:',
        error as Record<string, any>
      );
    }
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

    // Log search operation start
    logService.debug('Performing keyword search', reqContext, {
      service: 'SearchService',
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
            const relationRows = this.db!.db.prepare(relationSql).all(
              entity.id,
              entity.id
            ) as any[];
            searchResult.relations = relationRows.map(this.rowToRelation);
          }

          results.push(searchResult);
        }

        const duration = performance.now() - startTime;

        // Track search operation metrics
        trackSearchOperation('keyword', results.length, duration);

        // Log search completion
        logService.info('Keyword search completed', reqContext, {
          service: 'SearchService',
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
   * Semantic search using vector embeddings
   */
  async semanticSearch(
    options: SemanticSearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('semanticSearch');

    // Log semantic search operation
    logService.debug('Performing semantic search', reqContext, {
      service: 'SearchService',
      operation: 'semanticSearch',
      metadata: {
        queryLength: options.query.length,
        useEmbeddings: options.use_embeddings || false,
        threshold: options.similarity_threshold || 0.7,
      },
    });

    const startTime = performance.now();

    return this.withRetryAndContext(
      async () => {
        // Use vector search if available and requested
        if (options.use_embeddings && this.vectorService) {
          const results = await this.vectorSemanticSearch(options);
          const duration = performance.now() - startTime;

          trackSearchOperation('semantic', results.length, duration);

          logService.info('Semantic search completed', reqContext, {
            service: 'SearchService',
            operation: 'semanticSearch',
            performance: { duration },
            metadata: {
              resultCount: results.length,
              avgRelevance:
                results.length > 0
                  ? results.reduce((sum, r) => sum + (r.similarity || 0), 0) /
                    results.length
                  : 0,
            },
          });

          return results;
        }

        // Fall back to regular search
        const searchResult = await this.search(options, reqContext);
        const duration = performance.now() - startTime;

        trackSearchOperation(
          'semantic',
          searchResult.data?.length || 0,
          duration
        );

        return searchResult.data || [];
      },
      'semanticSearch',
      reqContext
    );
  }

  /**
   * Vector-based semantic search implementation
   */
  private async vectorSemanticSearch(
    options: SemanticSearchOptions
  ): Promise<SearchResult[]> {
    // Check if required services are available
    if (!this.transformersService || !this.vectorRepository) {
      logger.warn(
        'Vector search dependencies not available, falling back to keyword search'
      );
      return [];
    }

    try {
      // 1. Generate query embedding using TransformersService
      const embeddingResult = await this.transformersService.generateEmbedding(
        options.query
      );

      if (!embeddingResult.success || !embeddingResult.data) {
        logger.warn('Failed to generate embedding for query', {
          query: options.query,
        });
        return [];
      }

      const queryEmbedding = embeddingResult.data.embedding;

      // 2. Search for similar entities using VectorRepository
      const vectorResults = await this.vectorRepository.searchSimilar(
        queryEmbedding,
        {
          limit: options.limit || 20,
          distanceThreshold: options.similarity_threshold
            ? 1 / options.similarity_threshold - 1
            : undefined,
          entityType: options.entity_types?.[0], // Use first type if multiple specified
        }
      );

      // 3. Hydrate entities and build SearchResult objects
      const results: SearchResult[] = [];

      for (const vectorResult of vectorResults) {
        const entity = await this.getEntityById(vectorResult.id);

        if (!entity) {
          logger.warn('Entity not found for vector result', {
            id: vectorResult.id,
          });
          continue;
        }

        // Filter by entity type if multiple types specified
        if (options.entity_types && options.entity_types.length > 0) {
          if (!options.entity_types.includes(entity.type as EntityType)) {
            continue;
          }
        }

        // Include relations if requested
        let relations: Relation[] | undefined;
        if (options.include_relations) {
          relations = await this.getEntityRelations(entity.id);
        }

        results.push({
          entity,
          similarity: vectorResult.similarity ?? 0,
          score: (vectorResult.similarity ?? 0) * 100, // Convert to 0-100 scale
          relations,
        });
      }

      logger.info('Vector semantic search completed', {
        query: options.query,
        resultCount: results.length,
        avgSimilarity:
          results.length > 0
            ? results.reduce((sum, r) => sum + (r.similarity || 0), 0) /
              results.length
            : 0,
      });

      return results;
    } catch (error) {
      logger.error('Vector semantic search failed', error as Error);
      return [];
    }
  }

  /**
   * Helper to get entity by ID
   */
  private async getEntityById(entityId: string): Promise<Entity | null> {
    const stmt = this.prepare(`
      SELECT * FROM entities WHERE id = ? AND is_current = 1
    `);
    const row = stmt.get(entityId) as any;
    return row ? this.rowToEntity(row) : null;
  }

  /**
   * Helper to get entity relations
   */
  private async getEntityRelations(entityId: string): Promise<Relation[]> {
    const stmt = this.prepare(`
      SELECT * FROM relations
      WHERE (from_entity_id = ? OR to_entity_id = ?)
        AND is_current = 1
      ORDER BY strength DESC
      LIMIT 10
    `);
    const rows = stmt.all(entityId, entityId) as any[];
    return rows.map(this.rowToRelation);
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

        const stmt = this.db!.db.prepare(typeFilterSql);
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
   * Find potential duplicate entities using fuzzy matching and vector similarity
   */

  async findDuplicates(
    options: DuplicateSearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('findDuplicates');

    // Log duplicate detection start
    logService.debug('Finding duplicate entities', reqContext, {
      service: 'SearchService',
      operation: 'findDuplicates',
      metadata: {
        entityType: options.entity_type,
        threshold: options.similarity_threshold || 0.7,
      },
    });

    const perfStartTime = performance.now();

    return this.withRetryAndContext(
      async () => {
        const {
          entity_type,
          properties,
          similarity_threshold = 0.7,
          max_results = 10,
        } = options;

        // Start Opik trace for duplicate detection
        const traceId = await this.opikService?.startTrace(
          'duplicate_detection',
          {
            entity_type,
            similarity_threshold,
            max_results,
            has_vector_service: !!this.vectorService,
          }
        );

        const startTime = Date.now();

        try {
          // Try vector-based duplicate detection first if available
          if (this.vectorService) {
            const spanId = await this.opikService?.startSpan(
              traceId!,
              'vector_search'
            );

            const vectorDuplicates = await this.findVectorDuplicates(
              entity_type,
              properties,
              similarity_threshold,
              max_results
            );

            await this.opikService?.endSpan(spanId!);

            if (vectorDuplicates.length > 0) {
              const duration = Date.now() - startTime;
              await this.opikService?.trackSearchOperation(
                'duplicate_detection_vector',
                { entity_type, properties },
                vectorDuplicates.length,
                duration
              );
              await this.opikService?.endTrace(traceId!, {
                method: 'vector',
                result_count: vectorDuplicates.length,
              });
              return vectorDuplicates;
            }
          }

          const results: SearchResult[] = [];

          // For Contact entities, use specialized duplicate detection
          if (entity_type === 'Contact') {
            const spanId = await this.opikService?.startSpan(
              traceId!,
              'fuzzy_matching_contact'
            );

            const contactResults = await this.findDuplicateContacts(
              properties,
              similarity_threshold,
              max_results
            );

            await this.opikService?.endSpan(spanId!);

            const duration = Date.now() - startTime;
            await this.opikService?.trackSearchOperation(
              'duplicate_detection_fuzzy_contact',
              { entity_type, properties },
              contactResults.length,
              duration
            );
            await this.opikService?.endTrace(traceId!, {
              method: 'fuzzy_contact',
              result_count: contactResults.length,
            });

            return contactResults;
          }

          // For other entities, use property-based matching
          const spanId = await this.opikService?.startSpan(
            traceId!,
            'fuzzy_matching_generic'
          );

          const searchTerms = Object.values(properties).join(' ');
          const searchResults = await this.search({
            query: searchTerms,
            entity_types: [entity_type],
            limit: max_results * 2, // Get more results to filter
          });

          if (searchResults.data) {
            for (const result of searchResults.data) {
              const similarity = this.calculateSimilarity(
                properties,
                result.entity.properties || {}
              );
              if (similarity >= similarity_threshold) {
                results.push({
                  ...result,
                  similarity,
                });
              }
            }
          }

          // Sort by similarity score descending
          results.sort((a, b) => (b.similarity || 0) - (a.similarity || 0));

          await this.opikService?.endSpan(spanId!);

          const duration = Date.now() - startTime;
          await this.opikService?.trackSearchOperation(
            'duplicate_detection_fuzzy_generic',
            { entity_type, properties },
            results.length,
            duration
          );
          await this.opikService?.endTrace(traceId!, {
            method: 'fuzzy_generic',
            result_count: results.length,
          });

          const perfDuration = performance.now() - perfStartTime;

          // Track duplicate detection
          trackSearchOperation('duplicate', results.length, perfDuration);

          // Log with appropriate level based on results
          const logLevel =
            results.length > 0 ? logService.warn : logService.debug;
          logLevel('Duplicate detection completed', reqContext, {
            service: 'SearchService',
            operation: 'findDuplicates',
            performance: { duration: perfDuration },
            metadata: {
              entityType: entity_type,
              duplicatesFound: results.length,
              requiresReview: results.length > 0,
            },
          });

          return results.slice(0, max_results);
        } catch (error) {
          // End trace with error
          await this.opikService?.endTrace(
            traceId!,
            undefined,
            (error as Error).message
          );

          structuredLogger.error('Duplicate detection failed', reqContext, {
            error: error as Error,
            service: 'SearchService',
            operation: 'findDuplicates',
            context: {
              entityType: entity_type,
            },
          });

          throw error;
        }
      },
      'findDuplicates',
      reqContext
    );
  }

  /**
   * Find duplicates using vector similarity
   */
  private async findVectorDuplicates(
    entityType: EntityType,
    properties: Record<string, any>,
    threshold: number,
    maxResults: number
  ): Promise<SearchResult[]> {
    // Check if required services are available
    if (!this.transformersService || !this.vectorRepository) {
      logger.warn('Vector duplicate detection dependencies not available');
      return [];
    }

    try {
      // 1. Create searchable text from entity properties
      const searchText = this.createSearchTextFromProperties(
        entityType,
        properties
      );

      if (!searchText) {
        logger.warn('Could not create search text for duplicate detection', {
          entityType,
          properties,
        });
        return [];
      }

      // 2. Generate embedding for the entity
      const embeddingResult =
        await this.transformersService.generateEmbedding(searchText);

      if (!embeddingResult.success || !embeddingResult.data) {
        logger.warn('Failed to generate embedding for duplicate detection', {
          entityType,
        });
        return [];
      }

      const queryEmbedding = embeddingResult.data.embedding;

      // 3. Search for similar entities using VectorRepository
      // Convert similarity threshold to distance threshold
      // similarity = 1 / (1 + distance)
      // distance = (1 / similarity) - 1
      const distanceThreshold = threshold > 0 ? 1 / threshold - 1 : undefined;

      const vectorResults = await this.vectorRepository.searchSimilar(
        queryEmbedding,
        {
          limit: maxResults * 2, // Get more results to filter by type
          distanceThreshold,
          entityType, // Filter by entity type
        }
      );

      // 4. Hydrate entities and build SearchResult objects
      const results: SearchResult[] = [];

      for (const vectorResult of vectorResults) {
        const entity = await this.getEntityById(vectorResult.id);

        if (!entity) {
          continue;
        }

        // Ensure entity type matches
        if (entity.type !== entityType) {
          continue;
        }

        // Check if similarity meets threshold
        const similarity = vectorResult.similarity ?? 0;
        if (similarity >= threshold) {
          // Identify which fields match
          const matchingFields = this.identifyMatchingFields(
            properties,
            entity.properties || {}
          );

          results.push({
            entity,
            similarity,
            score: similarity * 100,
            highlights: matchingFields,
          });
        }
      }

      logger.info('Vector duplicate detection completed', {
        entityType,
        resultCount: results.length,
        avgSimilarity:
          results.length > 0
            ? results.reduce((sum, r) => sum + (r.similarity || 0), 0) /
              results.length
            : 0,
      });

      // Sort by similarity descending and return top results
      return results
        .sort((a, b) => (b.similarity || 0) - (a.similarity || 0))
        .slice(0, maxResults);
    } catch (error) {
      logger.error('Vector duplicate detection failed', error as Error);
      return [];
    }
  }

  /**
   * Create searchable text from entity properties for embedding generation
   */
  private createSearchTextFromProperties(
    entityType: EntityType,
    properties: Record<string, any>
  ): string {
    // Build text representation based on entity type
    const parts: string[] = [];

    if (entityType === 'Contact') {
      if (properties.first_name) parts.push(properties.first_name);
      if (properties.last_name) parts.push(properties.last_name);
      if (properties.job_title) parts.push(properties.job_title);
      if (properties.company) parts.push(properties.company);
      if (properties.bio) parts.push(properties.bio);
    } else if (entityType === 'Company') {
      if (properties.name) parts.push(properties.name);
      if (properties.description) parts.push(properties.description);
      if (properties.industry) parts.push(properties.industry);
      if (properties.location) parts.push(properties.location);
    } else {
      // Generic approach for other entity types
      if (properties.name) parts.push(properties.name);
      Object.values(properties).forEach((value) => {
        if (
          typeof value === 'string' &&
          value.length > 0 &&
          value.length < 200
        ) {
          parts.push(value);
        }
      });
    }

    return parts.join(' ').trim();
  }

  /**
   * Identify which fields match between two entities
   */
  private identifyMatchingFields(
    props1: Record<string, any>,
    props2: Record<string, any>
  ): string[] {
    const matches: string[] = [];

    for (const key of Object.keys(props1)) {
      if (props2[key] && props1[key] === props2[key]) {
        matches.push(key);
      }
    }

    return matches;
  }

  /**
   * Specialized contact duplicate detection
   */
  private async findDuplicateContacts(
    contactData: Record<string, any>,
    threshold: number,
    maxResults: number
  ): Promise<SearchResult[]> {
    const duplicates: SearchResult[] = [];

    // Search by exact email match - handle both singular and array formats
    // Array format: emails: [{ address: 'john@example.com', is_primary: true }]
    // Singular format: email: 'john@example.com'
    const emailsToSearch: string[] = [];
    if (contactData.emails && Array.isArray(contactData.emails)) {
      // Extract email addresses from array of objects
      emailsToSearch.push(
        ...contactData.emails.map((e: any) => e.address).filter(Boolean)
      );
    } else if (contactData.email) {
      emailsToSearch.push(contactData.email);
    }

    for (const email of emailsToSearch) {
      logger.debug('[findDuplicateContacts] Searching for email:', { email });
      const emailMatches = await this.findByEmail(email);
      logger.debug('[findDuplicateContacts] Found email entities:', {
        count: emailMatches.data?.length || 0,
      });

      if (emailMatches.data) {
        for (const emailEntity of emailMatches.data) {
          logger.debug('[findDuplicateContacts] Email entity:', {
            id: emailEntity.id,
            type: emailEntity.type,
          });

          // Email entities found - now find the Contact entities that have these emails
          // Search for has_email relations pointing to this Email entity
          const relationSql = `
            SELECT * FROM relations
            WHERE to_entity_id = ?
              AND relation_type = 'has_email'
              AND is_current = 1
          `;
          const relations = this.db!.db.prepare(relationSql).all(
            emailEntity.id
          ) as any[];
          logger.debug('[findDuplicateContacts] Found has_email relations:', {
            count: relations.length,
          });

          // For each relation, get the Contact entity
          for (const relation of relations) {
            logger.debug('[findDuplicateContacts] Relation from_entity_id:', {
              from_entity_id: relation.from_entity_id,
            });
            const contactEntity = await this.getEntityById(
              relation.from_entity_id
            );
            logger.debug('[findDuplicateContacts] Contact entity:', {
              entity: contactEntity
                ? { id: contactEntity.id, type: contactEntity.type }
                : 'null',
            });

            if (
              contactEntity &&
              contactEntity.type === 'Contact' &&
              !duplicates.find((d) => d.entity.id === contactEntity.id)
            ) {
              logger.debug(
                '[findDuplicateContacts] Adding contact as duplicate'
              );
              duplicates.push({
                entity: contactEntity,
                similarity: 1.0,
                highlights: ['email'],
              });
            }
          }
        }
      }
    }

    // Search by exact phone match - handle both singular and array formats
    // Array format: phones: [{ number: '+44 20 7946 0958', is_primary: true }]
    // Singular format: phone: '+44 20 7946 0958'
    const phonesToSearch: string[] = [];
    if (contactData.phones && Array.isArray(contactData.phones)) {
      // Extract phone numbers from array of objects
      phonesToSearch.push(
        ...contactData.phones.map((p: any) => p.number).filter(Boolean)
      );
    } else if (contactData.phone) {
      phonesToSearch.push(contactData.phone);
    }

    for (const phone of phonesToSearch) {
      const phoneMatches = await this.findByPhone(phone);
      if (phoneMatches.data) {
        for (const phoneEntity of phoneMatches.data) {
          // Phone entities found - now find the Contact entities that have these phones
          // Search for has_phone relations pointing to this Phone entity
          const relationSql = `
            SELECT * FROM relations
            WHERE to_entity_id = ?
              AND relation_type = 'has_phone'
              AND is_current = 1
          `;
          const relations = this.db!.db.prepare(relationSql).all(
            phoneEntity.id
          ) as any[];

          // For each relation, get the Contact entity
          for (const relation of relations) {
            const contactEntity = await this.getEntityById(
              relation.from_entity_id
            );
            if (
              contactEntity &&
              contactEntity.type === 'Contact' &&
              !duplicates.find((d) => d.entity.id === contactEntity.id)
            ) {
              duplicates.push({
                entity: contactEntity,
                similarity: 1.0,
                highlights: ['phone'],
              });
            }
          }
        }
      }
    }

    // Search by name similarity
    if (contactData.first_name && contactData.last_name) {
      const nameQuery = `${contactData.first_name} ${contactData.last_name}`;
      const nameMatches = await this.search({
        query: nameQuery,
        entity_types: ['Contact'],
        limit: maxResults,
      });

      if (nameMatches.data) {
        for (const match of nameMatches.data) {
          // Skip if already found by email/phone
          if (duplicates.find((d) => d.entity.id === match.entity.id)) {
            continue;
          }

          const similarity = this.calculateContactSimilarity(
            contactData,
            match.entity.properties || {}
          );
          if (similarity >= threshold) {
            duplicates.push({
              entity: match.entity,
              similarity,
              highlights: ['name'],
            });
          }
        }
      }
    }

    // Sort by similarity and return top results
    return duplicates
      .sort((a, b) => (b.similarity || 0) - (a.similarity || 0))
      .slice(0, maxResults);
  }

  /**
   * Get full network around an entity (with connected entities)
   */
  async getEntityNetwork(
    entityId: string,
    depth: number = 2,
    relationTypes?: string[]
  ): Promise<ServiceResult<EntityNetwork>> {
    return safeExecute(
      async () => {
        // Get the central entity
        const entitySql = `SELECT * FROM entities WHERE id = ? AND is_current = 1`;
        const centralEntity = this.db!.db.prepare(entitySql).get(
          entityId
        ) as any;

        if (!centralEntity) {
          throw new Error(`Entity ${entityId} not found`);
        }

        const connectedEntities: Entity[] = [];
        const relations: Relation[] = [];
        const visited = new Set<string>([entityId]);
        const queue: { id: string; currentDepth: number }[] = [
          { id: entityId, currentDepth: 0 },
        ];

        while (queue.length > 0) {
          const { id, currentDepth } = queue.shift()!;

          if (currentDepth >= depth) continue;

          // Get all relations for this entity
          let relationSql = `
          SELECT * FROM relations
          WHERE (from_entity_id = ? OR to_entity_id = ?)
            AND is_current = 1
        `;
          const relationParams: any[] = [id, id];

          if (relationTypes && relationTypes.length > 0) {
            relationSql += ` AND relation_type IN (${relationTypes.map(() => '?').join(',')})`;
            relationParams.push(...relationTypes);
          }

          const entityRelations = this.db!.db.prepare(relationSql).all(
            ...relationParams
          ) as any[];

          for (const relationRow of entityRelations) {
            const relation = this.rowToRelation(relationRow);
            relations.push(relation);

            // Add connected entity to queue if not visited
            const connectedId =
              relation.from_entity_id === id
                ? relation.to_entity_id
                : relation.from_entity_id;

            if (!visited.has(connectedId)) {
              visited.add(connectedId);
              queue.push({ id: connectedId, currentDepth: currentDepth + 1 });

              // Get the connected entity details
              const connectedEntityRow = this.db!.db.prepare(entitySql).get(
                connectedId
              ) as any;
              if (connectedEntityRow) {
                connectedEntities.push(this.rowToEntity(connectedEntityRow));
              }
            }
          }
        }

        return {
          central_entity: this.rowToEntity(centralEntity),
          connected_entities: connectedEntities,
          relations,
          depth,
        };
      },
      {
        service: this.serviceName,
        operation: 'findDuplicateContacts',
      }
    );
  }

  /**
   * Full-text search using SQLite FTS5
   */
  async fullTextSearch(
    query: string,
    entityTypes?: EntityType[]
  ): Promise<ServiceResult<SearchResult[]>> {
    return safeExecute(
      async () => {
        // Check if FTS table exists and is populated
        const ftsExists = this.db!.db.prepare(
          `
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='entities_fts'
      `
        ).get();

        if (!ftsExists) {
          // Fall back to regular search if FTS not available
          const searchResult = await this.search({
            query,
            entity_types: entityTypes,
          });
          return searchResult.data || [];
        }

        let sql = `
        SELECT e.*, f.rank
        FROM entities_fts f
        JOIN entities e ON e.id = f.rowid
        WHERE entities_fts MATCH ?
          AND e.is_current = 1
      `;

        const params: any[] = [query];

        if (entityTypes && entityTypes.length > 0) {
          sql += ` AND e.type IN (${entityTypes.map(() => '?').join(',')})`;
          params.push(...entityTypes);
        }

        sql += ` ORDER BY f.rank`;

        const stmt = this.prepare(sql);
        const rows = stmt.all(...params) as any[];

        return rows.map((row) => ({
          entity: this.rowToEntity(row),
          score: row.rank,
        }));
      },
      {
        service: this.serviceName,
        operation: 'fullTextSearch',
      }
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

        const stmt = this.db!.db.prepare(baseSQL);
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

  // Helper methods

  private async initializeFTS(): Promise<void> {
    try {
      // Verify database is ready
      if (!this.db || !this.db.isConnected()) {
        logger.warn('Database not connected, skipping FTS initialization');

        return;
      }

      // Create FTS5 virtual table for full-text search
      // Note: FTS5 requires entities table to have INTEGER PRIMARY KEY or rowid
      this.db!.db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
          id UNINDEXED,
          name,
          properties,
          content='entities',
          content_rowid='rowid'
        )
      `);

      // Create triggers to keep FTS in sync
      this.db!.db.exec(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_insert AFTER INSERT ON entities BEGIN
          INSERT INTO entities_fts(rowid, id, name, properties)
          VALUES (new.rowid, new.id, new.name, new.properties);
        END
      `);

      this.db!.db.exec(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_delete AFTER DELETE ON entities BEGIN
          INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
          VALUES ('delete', old.rowid, old.id, old.name, old.properties);
        END
      `);

      this.db!.db.exec(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_update AFTER UPDATE ON entities BEGIN
          INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
          VALUES ('delete', old.rowid, old.id, old.name, old.properties);
          INSERT INTO entities_fts(rowid, id, name, properties)
          VALUES (new.rowid, new.id, new.name, new.properties);
        END
      `);

      // Populate FTS table if empty
      // Use a safer query that handles missing rowid gracefully
      const ftsCountResult = this.db!.db.prepare(
        `SELECT COUNT(*) as count FROM entities_fts`
      ).get() as any;

      if (ftsCountResult && ftsCountResult.count === 0) {
        // Only populate if entities table has rowid column
        try {
          this.db!.db.exec(`
            INSERT INTO entities_fts(rowid, id, name, properties)
            SELECT rowid, id, name, properties FROM entities WHERE is_current = 1
          `);
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
        } catch (_populateError) {
          // If rowid doesn't exist, FTS won't work - that's okay
          logger.warn(
            'FTS population skipped: entities table may not have rowid column'
          );
        }
      }

      logger.info('FTS5 full-text search initialized successfully');
    } catch (error) {
      // FTS is optional - if it fails, service continues without FTS
      logger.warn(
        'FTS initialization failed, falling back to regular search:',
        error as Record<string, any>
      );
    }
  }

  private calculateSimilarity(
    obj1: Record<string, any>,
    obj2: Record<string, any>
  ): number {
    const keys1 = new Set(Object.keys(obj1));
    const keys2 = new Set(Object.keys(obj2));
    const allKeys = new Set([...keys1, ...keys2]);

    let matches = 0;
    let total = 0;

    for (const key of allKeys) {
      total++;
      const val1 = obj1[key];
      const val2 = obj2[key];

      if (val1 && val2) {
        if (typeof val1 === 'string' && typeof val2 === 'string') {
          const similarity = this.stringSimilarity(
            val1.toLowerCase(),
            val2.toLowerCase()
          );
          matches += similarity;
        } else if (val1 === val2) {
          matches += 1;
        }
      }
    }

    return total > 0 ? matches / total : 0;
  }

  private calculateContactSimilarity(
    contact1: Record<string, any>,
    contact2: Record<string, any>
  ): number {
    let score = 0;
    let factors = 0;

    // Name similarity (high weight)
    if (contact1.first_name && contact2.first_name) {
      score +=
        this.stringSimilarity(
          contact1.first_name.toLowerCase(),
          contact2.first_name.toLowerCase()
        ) * 0.4;
      factors += 0.4;
    }

    if (contact1.last_name && contact2.last_name) {
      score +=
        this.stringSimilarity(
          contact1.last_name.toLowerCase(),
          contact2.last_name.toLowerCase()
        ) * 0.4;
      factors += 0.4;
    }

    // Email similarity (exact match)
    if (contact1.email && contact2.email) {
      score +=
        (contact1.email.toLowerCase() === contact2.email.toLowerCase()
          ? 1
          : 0) * 0.3;
      factors += 0.3;
    }

    // Company similarity
    if (contact1.company && contact2.company) {
      score +=
        this.stringSimilarity(
          contact1.company.toLowerCase(),
          contact2.company.toLowerCase()
        ) * 0.2;
      factors += 0.2;
    }

    return factors > 0 ? score / factors : 0;
  }

  private stringSimilarity(str1: string, str2: string): number {
    // Simple Levenshtein distance-based similarity
    const maxLength = Math.max(str1.length, str2.length);
    if (maxLength === 0) return 1;

    const distance = this.levenshteinDistance(str1, str2);
    return (maxLength - distance) / maxLength;
  }

  private levenshteinDistance(str1: string, str2: string): number {
    const matrix: number[][] = [];

    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1, // substitution
            matrix[i][j - 1] + 1, // insertion
            matrix[i - 1][j] + 1 // deletion
          );
        }
      }
    }

    return matrix[str2.length][str1.length];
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
      valid_from: row.valid_from,
      valid_to: row.valid_to,
      is_current: row.is_current,
      created_at: row.created_at,
      updated_at: row.updated_at,
      deleted_at: row.deleted_at || null,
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

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
