// SPDX-License-Identifier: EUPL-1.2
import { isHiddenEntityType } from '../../../types/kg/hiddenKinds';
import { BaseService } from '../../BaseService';
import type { SemanticSearchServiceResult } from '../SearchService.types';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import type { Entity, EntityType } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import { logger } from '../../../utils/logger';
import type { RequestContext } from '../../../types/RequestContext';
import type { TransformersService } from '../TransformersService';
import type { IVectorRepository } from '../../../repositories/interfaces/IVectorRepository';
import { trackSearchOperation } from '../../../utils/metrics';
import { logService } from '../../../utils/logging';
import { EntityRepository } from '../../../repositories/EntityRepository';
import { RelationRepository } from '../../../repositories/RelationRepository';

/**
 * The vector index filters on a single type. With several requested types,
 * ask it unfiltered and let hydration keep the requested ones
 * (matchesEntityTypeFilter): filtering on the first type alone dropped every
 * Company from the command palette's Contact + Company search.
 */
function indexTypeFilter(
  entityTypes: EntityType[] | undefined
): EntityType | undefined {
  return entityTypes?.length === 1 ? entityTypes[0] : undefined;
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

export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number;
  relations?: Relation[];
  highlights?: string[];
}

/**
 * Story 72.5: how many times a scoped vector search widens its window
 * (2x, 4x, … the page) to fill a page past hidden hits.
 */
const SCOPED_VECTOR_MAX_ROUNDS = 5;

/**
 * SemanticSearchService
 * Handles vector-based semantic search operations using embeddings
 */
export class SemanticSearchService extends BaseService {
  // Not readonly: production builds the search facade before the
  // embeddings stack exists and injects it later (setVectorDependencies).
  private transformersService?: TransformersService;
  private vectorRepository?: IVectorRepository;
  private readonly entityRepository: EntityRepository;
  private readonly relationRepository: RelationRepository;

  constructor(
    db: IDatabaseAccess,
    transformersService?: TransformersService,
    vectorRepository?: IVectorRepository
  ) {
    super('SemanticSearchService', db as any);
    this.transformersService = transformersService;
    this.vectorRepository = vectorRepository;
    this.entityRepository = new EntityRepository(db);
    this.relationRepository = new RelationRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  /**
   * Inject the embeddings stack after construction (Story 91.3). The search
   * facade is built in core-services, before intelligence-services creates
   * TransformersService, so without this call production semantic search
   * never ran vectors and always answered [].
   */
  setVectorDependencies(
    transformersService: TransformersService,
    vectorRepository?: IVectorRepository
  ): void {
    this.transformersService = transformersService;
    this.vectorRepository = vectorRepository;
  }

  /**
   * Semantic search using vector embeddings
   */
  async semanticSearch(
    options: SemanticSearchOptions,
    context?: RequestContext,
    agent_scope?: AgentReadScope
  ): Promise<SemanticSearchServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('semanticSearch');

    // Story 91.3 (FR-L21): vector search needs the embeddings model on disk.
    // Checked by file presence BEFORE any embed() — embedding a query with
    // the model absent would start a download. Not retried: a missing model
    // is a state, not a transient failure.
    if (
      options.use_embeddings &&
      this.transformersService &&
      this.vectorRepository &&
      !this.transformersService.isEmbeddingModelPresent()
    ) {
      logService.info(
        'Semantic search not ready: embeddings model absent',
        reqContext,
        {
          service: 'SemanticSearchService',
          operation: 'semanticSearch',
        }
      );
      return {
        success: false,
        error:
          'Semantic search is not ready: the embeddings model is not on disk',
        errorCode: 'SEMANTIC_SEARCH_NOT_READY',
      };
    }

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
          const results = await this.vectorSemanticSearch(options, agent_scope);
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
    options: SemanticSearchOptions,
    agent_scope?: AgentReadScope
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

      // 2-3. Search for similar entities, then hydrate them. Story 72.5:
      // when scoped, hidden hits are dropped at hydration, so the index is
      // asked again with a doubled window until the page is full or the
      // index has nothing more (bounded rounds).
      const limit = options.limit || 20;
      let window = agent_scope ? limit * 2 : limit;
      let results: SearchResult[] = [];
      for (let round = 0; round < SCOPED_VECTOR_MAX_ROUNDS; round++) {
        const vectorResults = await this.vectorRepository.searchSimilar(
          queryEmbedding,
          {
            limit: window,
            similarityThreshold: options.similarity_threshold,
            entityType: indexTypeFilter(options.entity_types),
          }
        );
        results = await this.hydrateVectorResults(
          vectorResults,
          options,
          agent_scope
        );
        const exhausted = vectorResults.length < window;
        if (!agent_scope || results.length >= limit || exhausted) break;
        window *= 2;
      }
      if (agent_scope) results = results.slice(0, limit);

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
    options: SemanticSearchOptions,
    agent_scope?: AgentReadScope
  ): Promise<SearchResult[]> {
    if (vectorResults.length === 0) return [];

    const ids = vectorResults.map((r) => r.id);
    const entity_map = this.batchFetchEntities(ids, agent_scope);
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

  private batchFetchEntities(
    ids: string[],
    agent_scope?: AgentReadScope
  ): Map<string, Entity> {
    // Story 72.5 (D2): scoped hits also drop contacts whose company is hidden.
    const entities = agent_scope
      ? this.entityRepository.batchGetAgentCompanyVisible(ids, agent_scope)
      : this.entityRepository.batchGetByIds(ids);
    return new Map(entities.map((entity) => [entity.id, entity]));
  }

  private batchFetchRelations(
    ids: string[],
    entity_map: Map<string, Entity>
  ): Map<string, Relation[]> {
    const allRelations =
      this.relationRepository.batchGetRelationsForEntities(ids);
    // Filter to only include entries for entities in the entity_map
    const filtered = new Map<string, Relation[]>();
    for (const [id, relations] of allRelations) {
      if (entity_map.has(id)) {
        filtered.set(id, relations);
      }
    }
    return filtered;
  }

  /**
   * Check if entity matches the type filter
   */
  private matchesEntityTypeFilter(
    entity: Entity,
    entityTypes?: EntityType[]
  ): boolean {
    if (isHiddenEntityType(entity.type)) {
      return false;
    }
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
    return this.entityRepository.findById(entityId);
  }

  /**
   * Helper to get entity relations
   */
  private async getEntityRelations(entityId: string): Promise<Relation[]> {
    const relations = this.relationRepository.getEntityRelationsByDirection(
      entityId,
      'both'
    );
    // Original had ORDER BY strength DESC LIMIT 10
    return relations.slice(0, 10);
  }
}
