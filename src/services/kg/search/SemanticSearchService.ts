// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity, EntityType } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import { logger } from '../../../utils/logger';
import type { RequestContext } from '../../../types/RequestContext';
import type { TransformersService } from '../TransformersService';
import type { IVectorRepository } from '../../../repositories/interfaces/IVectorRepository';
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

export interface SemanticSearchOptions extends SearchOptions {
  use_embeddings?: boolean;
  similarity_threshold?: number;
}

export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number;
  relations?: Relation[];
  highlights?: string[];
}

/**
 * SemanticSearchService
 * Handles vector-based semantic search operations using embeddings
 */
export class SemanticSearchService extends BaseService {
  private transformersService?: TransformersService;
  private vectorRepository?: IVectorRepository;

  constructor(
    db: DatabaseService,
    transformersService?: TransformersService,
    vectorRepository?: IVectorRepository
  ) {
    super('SemanticSearchService', db);
    this.transformersService = transformersService;
    this.vectorRepository = vectorRepository;
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed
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
      service: 'SemanticSearchService',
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
        if (
          options.use_embeddings &&
          this.transformersService &&
          this.vectorRepository
        ) {
          const results = await this.vectorSemanticSearch(options);
          const duration = performance.now() - startTime;

          trackSearchOperation('semantic', results.length, duration);

          logService.info('Semantic search completed', reqContext, {
            service: 'SemanticSearchService',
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

        // No embedding services available
        logger.warn(
          'Semantic search requested but embedding services not available'
        );
        return [];
      },
      'semanticSearch',
      reqContext
    );
  }

  /**
   * Vector-based semantic search implementation
   */
  async vectorSemanticSearch(
    options: SemanticSearchOptions
  ): Promise<SearchResult[]> {
    // Check if required services are available
    if (!this.transformersService || !this.vectorRepository) {
      logger.warn(
        'Vector search dependencies not available, returning empty results'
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
      const results = await this.hydrateVectorResults(vectorResults, options);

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
   * Hydrate vector search results into full SearchResult objects
   */
  private async hydrateVectorResults(
    vectorResults: Array<{ id: string; similarity?: number }>,
    options: SemanticSearchOptions
  ): Promise<SearchResult[]> {
    if (vectorResults.length === 0) return [];

    const ids = vectorResults.map((r) => r.id);
    const entity_map = this.batchFetchEntities(ids);
    const relations_map = options.include_relations
      ? this.batchFetchRelations(ids, entity_map)
      : undefined;

    const results: SearchResult[] = [];
    for (const vectorResult of vectorResults) {
      const entity = entity_map.get(vectorResult.id);
      if (!entity) {
        logger.warn('Entity not found for vector result', {
          id: vectorResult.id,
        });
        continue;
      }
      if (!this.matchesEntityTypeFilter(entity, options.entity_types)) {
        continue;
      }
      results.push({
        entity,
        similarity: vectorResult.similarity ?? 0,
        score: (vectorResult.similarity ?? 0) * 100,
        relations: relations_map?.get(entity.id),
      });
    }

    return results;
  }

  private batchFetchEntities(ids: string[]): Map<string, Entity> {
    const placeholders = ids.map(() => '?').join(',');
    const stmt = this.db!.db.prepare(
      `SELECT * FROM entities WHERE id IN (${placeholders}) AND is_current = 1`
    );
    const rows = stmt.all(...ids) as any[];
    return new Map(rows.map((row) => [row.id, this.rowToEntity(row)]));
  }

  private batchFetchRelations(
    ids: string[],
    entity_map: Map<string, Entity>
  ): Map<string, Relation[]> {
    const placeholders = ids.map(() => '?').join(',');
    const stmt = this.db!.db.prepare(`
      SELECT * FROM relations
      WHERE (from_entity_id IN (${placeholders}) OR to_entity_id IN (${placeholders}))
        AND is_current = 1
      ORDER BY strength DESC
    `);
    const rows = stmt.all(...ids, ...ids) as any[];
    const map = new Map<string, Relation[]>();
    for (const row of rows) {
      const rel = this.rowToRelation(row);
      for (const id of [
        row.from_entity_id as string,
        row.to_entity_id as string,
      ]) {
        if (!entity_map.has(id)) continue;
        if (!map.has(id)) map.set(id, []);
        map.get(id)!.push(rel);
      }
    }
    return map;
  }

  /**
   * Check if entity matches the type filter
   */
  private matchesEntityTypeFilter(
    entity: Entity,
    entityTypes?: EntityType[]
  ): boolean {
    if (!entityTypes || entityTypes.length === 0) {
      return true;
    }
    return entityTypes.includes(entity.type as EntityType);
  }

  /**
   * Build a SearchResult from an entity with optional relations
   */
  private async buildSearchResult(
    entity: Entity,
    similarity: number | undefined,
    includeRelations?: boolean
  ): Promise<SearchResult> {
    const relations = includeRelations
      ? await this.getEntityRelations(entity.id)
      : undefined;

    return {
      entity,
      similarity: similarity ?? 0,
      score: (similarity ?? 0) * 100, // Convert to 0-100 scale
      relations,
    };
  }

  /**
   * Strategy map for extracting searchable fields from entity types
   */
  private readonly searchTextStrategies: Record<string, string[]> = {
    Contact: ['first_name', 'last_name', 'job_title', 'company', 'bio'],
    Company: ['name', 'description', 'industry', 'location'],
  };

  /**
   * Create searchable text from entity properties for embedding generation
   */
  createSearchTextFromProperties(
    entityType: EntityType,
    properties: Record<string, any>
  ): string {
    const fields = this.searchTextStrategies[entityType];

    if (fields) {
      return this.extractFieldValues(properties, fields);
    }

    // Generic approach for other entity types
    return this.extractGenericValues(properties);
  }

  /**
   * Extract values from specific fields
   */
  private extractFieldValues(
    properties: Record<string, any>,
    fields: string[]
  ): string {
    return fields
      .map((field) => properties[field])
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  /**
   * Extract generic string values from properties
   */
  private extractGenericValues(properties: Record<string, any>): string {
    const parts: string[] = [];

    if (properties.name) {
      parts.push(properties.name);
    }

    for (const value of Object.values(properties)) {
      if (typeof value === 'string' && value.length > 0 && value.length < 200) {
        parts.push(value);
      }
    }

    return parts.join(' ').trim();
  }

  /**
   * Identify which fields match between two entities
   */
  identifyMatchingFields(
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
   * Helper to get entity by ID
   */
  private async getEntityById(entityId: string): Promise<Entity | null> {
    const stmt = this.db!.db.prepare(`
      SELECT * FROM entities WHERE id = ? AND is_current = 1
    `);
    const row = stmt.get(entityId) as any;
    return row ? this.rowToEntity(row) : null;
  }

  /**
   * Helper to get entity relations
   */
  private async getEntityRelations(entityId: string): Promise<Relation[]> {
    const stmt = this.db!.db.prepare(`
      SELECT * FROM relations
      WHERE (from_entity_id = ? OR to_entity_id = ?)
        AND is_current = 1
      ORDER BY strength DESC
      LIMIT 10
    `);
    const rows = stmt.all(entityId, entityId) as any[];
    return rows.map(this.rowToRelation);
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
}
