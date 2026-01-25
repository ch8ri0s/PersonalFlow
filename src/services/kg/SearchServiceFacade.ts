/**
 * SearchServiceFacade
 * Provides backward compatibility for existing SearchService consumers
 * Delegates to specialized search services using the facade pattern
 */
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';
import type { Entity, EntityType } from './EntityService.types';
import type { EntityQuery } from '../../types/knowledgeGraph';
import type { RequestContext } from '../../types/RequestContext';
import type { TransformersService } from './TransformersService';
import type { IVectorRepository } from '../../repositories/interfaces/IVectorRepository';
import type { OpikService } from './integrations/OpikService';

// Import specialized services
import {
  FullTextSearchService,
  SemanticSearchService,
  DuplicateSearchService,
  NetworkSearchService,
  EntitySearchService,
} from './search';

// Import types from specialized services
import type {
  SearchOptions,
  SemanticSearchOptions,
  SearchResult,
} from './search/SemanticSearchService';

import type { DuplicateSearchOptions } from './search/DuplicateSearchService';

import type { EntityNetwork } from './search/NetworkSearchService';

import type {
  CompanyDashboardOptions,
  CompanyDashboardItem,
} from './search/EntitySearchService';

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
  CompanyDashboardOptions,
  CompanyDashboardItem,
};

/**
 * SearchServiceFacade delegates all operations to specialized services
 * Maintains 100% backward compatibility with existing SearchService API
 */
export class SearchServiceFacade extends BaseService {
  private fullTextSearchService: FullTextSearchService;
  private semanticSearchService: SemanticSearchService;
  private duplicateSearchService: DuplicateSearchService;
  private networkSearchService: NetworkSearchService;
  private entitySearchService: EntitySearchService;

  constructor(
    db: DatabaseService,
    vectorService?: VectorService,
    opikService?: OpikService,
    transformersService?: TransformersService,
    vectorRepository?: IVectorRepository
  ) {
    super('SearchServiceFacade', db);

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
  }

  protected async initializeService(): Promise<void> {
    // Initialize all specialized services
    await this.fullTextSearchService.initialize();
    await this.semanticSearchService.initialize();
    await this.duplicateSearchService.initialize();
    await this.networkSearchService.initialize();
    await this.entitySearchService.initialize();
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
   * Semantic search using vector embeddings
   * Delegates to SemanticSearchService
   */
  async semanticSearch(
    options: SemanticSearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    return this.semanticSearchService.semanticSearch(options, context);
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
   * Get company dashboard data with aggregated metrics
   * Delegates to EntitySearchService
   */
  async getCompanyDashboard(
    options: CompanyDashboardOptions = {}
  ): Promise<ServiceResult<CompanyDashboardItem[]>> {
    return this.entitySearchService.getCompanyDashboard(options);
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
   * Get the DuplicateSearchService instance for external use
   * Used by EntityCRUDService for duplicate detection during creation
   */
  getDuplicateSearchService(): DuplicateSearchService {
    return this.duplicateSearchService;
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
}
