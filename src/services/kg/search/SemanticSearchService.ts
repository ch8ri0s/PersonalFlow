/* eslint-disable max-lines-per-function -- Semantic search requires extensive logic for vector operations */
/* global performance */
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity, EntityType } from '../EntityService.types';
import type { Relation } from '../RelationshipService';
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
        if (options.use_embeddings && this.transformersService && this.vectorRepository) {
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
                  ? results.reduce((sum, r) => sum + (r.similarity || 0), 0) / results.length
                  : 0,
            },
          });

          return results;
        }

        // No embedding services available
        logger.warn('Semantic search requested but embedding services not available');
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
      logger.warn('Vector search dependencies not available, returning empty results');
      return [];
    }

    try {
      // 1. Generate query embedding using TransformersService
      const embeddingResult = await this.transformersService.generateEmbedding(options.query);

      if (!embeddingResult.success || !embeddingResult.data) {
        logger.warn('Failed to generate embedding for query', { query: options.query });
        return [];
      }

      const queryEmbedding = embeddingResult.data.embedding;

      // 2. Search for similar entities using VectorRepository
      const vectorResults = await this.vectorRepository.searchSimilar(queryEmbedding, {
        limit: options.limit || 20,
        distanceThreshold: options.similarity_threshold ? 1 / options.similarity_threshold - 1 : undefined,
        entityType: options.entity_types?.[0], // Use first type if multiple specified
      });

      // 3. Hydrate entities and build SearchResult objects
      const results: SearchResult[] = [];

      for (const vectorResult of vectorResults) {
        const entity = await this.getEntityById(vectorResult.id);

        if (!entity) {
          logger.warn('Entity not found for vector result', { id: vectorResult.id });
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
        avgSimilarity: results.length > 0
          ? results.reduce((sum, r) => sum + (r.similarity || 0), 0) / results.length
          : 0,
      });

      return results;
    } catch (error) {
      logger.error('Vector semantic search failed', error as Error);
      return [];
    }
  }

  /**
   * Create searchable text from entity properties for embedding generation
   */
  createSearchTextFromProperties(entityType: EntityType, properties: Record<string, any>): string {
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
        if (typeof value === 'string' && value.length > 0 && value.length < 200) {
          parts.push(value);
        }
      });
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
    const stmt = this.db.db.prepare(`
      SELECT * FROM entities WHERE id = ? AND is_current = 1
    `);
    const row = stmt.get(entityId) as any;
    return row ? this.rowToEntity(row) : null;
  }

  /**
   * Helper to get entity relations
   */
  private async getEntityRelations(entityId: string): Promise<Relation[]> {
    const stmt = this.db.db.prepare(`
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