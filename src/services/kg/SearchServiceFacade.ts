// SPDX-License-Identifier: EUPL-1.2
/**
 * SearchServiceFacade
 * Provides backward compatibility for existing SearchService consumers
 * Delegates to specialized search services using the facade pattern
 */
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Entity, EntityType } from './EntityService.types';
import type {
  EntityQuery,
  HybridSearchOptions,
  HybridSearchResult,
  SearchService,
  SemanticSearchServiceResult,
} from './SearchService.types';
import type { RequestContext } from '../../types/RequestContext';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import type { TransformersService } from './TransformersService';
import type { IVectorRepository } from '../../repositories/interfaces/IVectorRepository';
import type { OpikService } from './integrations/OpikService';
import { safeExecute } from '../../utils/modernErrorHandling';
import { ContactPhoneRepository } from '../../repositories/ContactPhoneRepository';
import { ContactEmailRepository } from '../../repositories/ContactEmailRepository';
import {
  ContactLookupService,
  type FindContactsByPhoneOptions,
  type SearchContactsOptions,
} from './search/ContactLookupService';
import { IntroPathService } from './search/IntroPathService';
import { IntroPathRepository } from '../../repositories/relation/IntroPathRepository';
import type { IntroPathQuery, IntroPathsResult } from './SearchService.types';

// Import specialized services
import {
  FullTextSearchService,
  SemanticSearchService,
  DuplicateSearchService,
  NetworkSearchService,
  EntitySearchService,
  HybridSearchService,
} from './search';

// Import types from specialized services
import type {
  SearchOptions,
  SemanticSearchOptions,
  SearchResult,
} from './search/SemanticSearchService';
import type { DuplicateSearchOptions } from './search/DuplicateSearchService';

import type {
  EntityNetwork,
  ConnectionDegreeStats,
  DegreeConnectionResult,
  DegreeConnectionOptions,
  PathResult,
} from './search/NetworkSearchService';

// Re-export VectorService types for compatibility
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

// Re-export all types for backward compatibility
export type {
  SearchOptions,
  SemanticSearchOptions,
  DuplicateSearchOptions,
  SearchResult,
  EntityNetwork,
  ConnectionDegreeStats,
  DegreeConnectionResult,
  DegreeConnectionOptions,
  PathResult,
  HybridSearchOptions,
  HybridSearchResult,
};

/**
 * SearchServiceFacade delegates all operations to specialized services
 * Maintains 100% backward compatibility with existing SearchService API
 */
export class SearchServiceFacade extends BaseService implements SearchService {
  private readonly fullTextSearchService: FullTextSearchService;
  private readonly semanticSearchService: SemanticSearchService;
  private readonly duplicateSearchService: DuplicateSearchService;
  private readonly networkSearchService: NetworkSearchService;
  private readonly entitySearchService: EntitySearchService;
  private readonly hybridSearchService: HybridSearchService;
  private readonly contactLookupService: ContactLookupService;
  private readonly introPathService: IntroPathService;

  constructor(
    db: IDatabaseAccess,
    vectorService?: VectorService,
    opikService?: OpikService,
    transformersService?: TransformersService,
    vectorRepository?: IVectorRepository
  ) {
    super('SearchServiceFacade', db as any);

    // Initialize specialized services
    this.fullTextSearchService = new FullTextSearchService(db);
    this.semanticSearchService = new SemanticSearchService(
      db,
      transformersService,
      vectorRepository
    );
    this.duplicateSearchService = new DuplicateSearchService(
      db,
      transformersService,
      vectorRepository,
      opikService
    );
    this.networkSearchService = new NetworkSearchService(db);
    this.entitySearchService = new EntitySearchService(db);
    this.hybridSearchService = new HybridSearchService(
      db,
      this.fullTextSearchService,
      this.semanticSearchService
    );
    this.contactLookupService = new ContactLookupService({
      phones: new ContactPhoneRepository(db),
      emails: new ContactEmailRepository(db),
      textSearch: this.fullTextSearchService,
    });
    this.introPathService = new IntroPathService(new IntroPathRepository(db));
  }

  protected async initializeService(): Promise<void> {
    // Initialize all specialized services
    await this.fullTextSearchService.initialize();
    await this.semanticSearchService.initialize();
    await this.duplicateSearchService.initialize();
    await this.networkSearchService.initialize();
    await this.entitySearchService.initialize();
    await this.hybridSearchService.initialize();
  }

  /**
   * Clear prepared statement cache
   */
  clearStatementCache(): void {
    this.entitySearchService.clearStatementCache();
    this.fullTextSearchService.clearStatementCache();
  }

  /**
   * Universal search across all entities in the Knowledge Graph
   * Delegates to EntitySearchService
   */
  async search(
    options: SearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    return this.entitySearchService.search(options, context);
  }

  /**
   * Wire the embeddings stack into semantic (and so hybrid) search once it
   * exists (Story 91.3). Duplicate search stays unwired on purpose.
   */
  setSemanticDependencies(
    transformersService: TransformersService,
    vectorRepository?: IVectorRepository
  ): void {
    this.semanticSearchService.setVectorDependencies(
      transformersService,
      vectorRepository
    );
  }

  /**
   * Semantic search using vector embeddings
   * Delegates to SemanticSearchService
   */
  async semanticSearch(
    options: SemanticSearchOptions,
    context?: RequestContext
  ): Promise<SemanticSearchServiceResult<SearchResult[]>> {
    return this.semanticSearchService.semanticSearch(options, context);
  }

  /**
   * Hybrid search: fuses FTS5 (BM25) and vector candidates via RRF, applies a
   * name-match boost, and reranks with Maximal Marginal Relevance for diversity.
   * Delegates to HybridSearchService.
   */
  async hybridSearch(
    options: HybridSearchOptions,
    context?: RequestContext,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<HybridSearchResult[]>> {
    return agent_scope
      ? this.hybridSearchService.hybridSearch(options, context, agent_scope)
      : this.hybridSearchService.hybridSearch(options, context);
  }

  /**
   * Find entities by exact property match
   * Delegates to EntitySearchService
   */
  async findByProperty(
    entity_type: EntityType,
    property_path: string,
    value: any,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    return this.entitySearchService.findByProperty(
      entity_type,
      property_path,
      value,
      context
    );
  }

  /**
   * Find entities by email address
   * Delegates to EntitySearchService
   */
  async findByEmail(
    email: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    return this.entitySearchService.findByEmail(email, context);
  }

  /**
   * Find entities by phone number
   * Delegates to EntitySearchService
   */
  async findByPhone(
    phone: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    return this.entitySearchService.findByPhone(phone, context);
  }

  /**
   * Find companies by email domain
   * Delegates to EntitySearchService
   */
  async findCompanyByDomain(domain: string): Promise<ServiceResult<Entity[]>> {
    return this.entitySearchService.findCompanyByDomain(domain);
  }

  /**
   * Find potential duplicate entities using fuzzy matching and vector similarity
   * Delegates to DuplicateSearchService
   */
  async findDuplicates(
    options: DuplicateSearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    return this.duplicateSearchService.findDuplicates(options, context);
  }

  /**
   * Get full network around an entity (with connected entities)
   * Delegates to NetworkSearchService
   */
  async getEntityNetwork(
    entityId: string,
    depth: number = 2,
    relationTypes?: string[]
  ): Promise<ServiceResult<EntityNetwork>> {
    return this.networkSearchService.getEntityNetwork(
      entityId,
      depth,
      relationTypes
    );
  }

  /**
   * Full-text search using SQLite FTS5
   * Delegates to FullTextSearchService
   */
  async fullTextSearch(
    query: string,
    entityTypes?: EntityType[]
  ): Promise<ServiceResult<SearchResult[]>> {
    return this.fullTextSearchService.fullTextSearch(query, entityTypes);
  }

  /**
   * Story 90.4: contacts whose phone contains the query's phone run, in any
   * format (no model). Delegates to ContactLookupService.
   */
  async findContactsByPhone(
    query: string,
    options: FindContactsByPhoneOptions
  ): Promise<ServiceResult<SearchResult[]>> {
    return safeExecute(
      () => this.contactLookupService.findContactsByPhone(query, options),
      { service: this.serviceName, operation: 'findContactsByPhone' }
    );
  }

  /**
   * Story 90.4: the contacts search box — text leg ∪ phone leg, deterministic
   * (no model). Delegates to ContactLookupService.
   */
  async searchContacts(
    query: string,
    options: SearchContactsOptions
  ): Promise<ServiceResult<SearchResult[]>> {
    return safeExecute(
      () => this.contactLookupService.searchContacts(query, options),
      { service: this.serviceName, operation: 'searchContacts' }
    );
  }

  /**
   * Search entities using EntityQuery interface
   * Delegates to EntitySearchService
   */
  async searchEntities(
    query: EntityQuery,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    return this.entitySearchService.searchEntities(query, context);
  }

  /**
   * Search entities by name - compatibility method for ContactServiceFacade
   * Delegates to EntitySearchService
   */
  async searchByName(
    name: string,
    entityType?: EntityType
  ): Promise<ServiceResult<Entity[]>> {
    return this.entitySearchService.searchByName(name, entityType);
  }

  /**
   * Search by exact first + last name (case-insensitive)
   * Delegates to EntitySearchService
   */
  async searchByExactName(
    firstName: string,
    lastName: string,
    entityType?: EntityType
  ): Promise<ServiceResult<Entity[]>> {
    return this.entitySearchService.searchByExactName(
      firstName,
      lastName,
      entityType
    );
  }

  /**
   * Find duplicates using vector similarity
   * Delegates to DuplicateSearchService
   * (This was a private method in original SearchService, exposed here for completeness)
   */
  async findVectorDuplicates(
    entityType: EntityType,
    properties: Record<string, any>,
    threshold: number,
    maxResults: number
  ): Promise<SearchResult[]> {
    return this.duplicateSearchService.findVectorDuplicates(
      entityType,
      properties,
      threshold,
      maxResults
    );
  }

  /**
   * Specialized contact duplicate detection
   * Delegates to DuplicateSearchService
   * (This was a private method in original SearchService, exposed here for completeness)
   */
  async findDuplicateContacts(
    contactData: Record<string, any>,
    threshold: number,
    maxResults: number
  ): Promise<SearchResult[]> {
    return this.duplicateSearchService.findDuplicateContacts(
      contactData,
      threshold,
      maxResults
    );
  }

  /**
   * Create searchable text from entity properties for embedding generation
   * Delegates to SemanticSearchService
   */
  createSearchTextFromProperties(
    entityType: EntityType,
    properties: Record<string, any>
  ): string {
    return this.semanticSearchService.createSearchTextFromProperties(
      entityType,
      properties
    );
  }

  /**
   * Identify which fields match between two entities
   * Delegates to SemanticSearchService
   */
  identifyMatchingFields(
    props1: Record<string, any>,
    props2: Record<string, any>
  ): string[] {
    return this.semanticSearchService.identifyMatchingFields(props1, props2);
  }

  /**
   * Vector-based semantic search implementation
   * Delegates to SemanticSearchService
   */
  async vectorSemanticSearch(
    options: SemanticSearchOptions
  ): Promise<SearchResult[]> {
    return this.semanticSearchService.vectorSemanticSearch(options);
  }

  /**
   * Story 95.4 — the best intro path to `to_entity_id` (`IntroPathService`),
   * in the `PathResult` shape.
   */
  async findPath(query: IntroPathQuery): Promise<ServiceResult<PathResult>> {
    return safeExecute(() => this.introPathService.findBestPath(query), {
      service: this.serviceName,
      operation: 'findPath',
    });
  }

  /**
   * Story 95.4 — up to 5 ranked intro paths to `to_entity_id` from the
   * contacts marked "I know them" (or from `from_entity_id`).
   */
  async findAllPaths(
    query: IntroPathQuery
  ): Promise<ServiceResult<IntroPathsResult>> {
    return safeExecute(() => this.introPathService.findPaths(query), {
      service: this.serviceName,
      operation: 'findAllPaths',
    });
  }

  /**
   * Get counts for 1st, 2nd, and 3rd degree connections (Story 3.6 AC #1)
   * Delegates to NetworkSearchService
   *
   * @param entityId - The source entity UUID
   * @returns Connection counts by degree
   */
  async getConnectionDegrees(
    entityId: string
  ): Promise<ServiceResult<ConnectionDegreeStats>> {
    return this.networkSearchService.getConnectionDegrees(entityId);
  }

  /**
   * Get connections at a specific degree with "via" intermediary information
   * (Story 3.6 AC #2, #3, #4)
   * Delegates to NetworkSearchService
   *
   * @param entityId - The source entity UUID
   * @param degree - The degree of separation (2 or 3)
   * @param options - Pagination options (limit, offset)
   * @returns Paginated connections with via entity info
   */
  async getConnectionsByDegree(
    entityId: string,
    degree: 2 | 3,
    options: DegreeConnectionOptions
  ): Promise<ServiceResult<DegreeConnectionResult>> {
    return this.networkSearchService.getConnectionsByDegree(
      entityId,
      degree,
      options
    );
  }
}
