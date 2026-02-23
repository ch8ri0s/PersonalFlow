// SPDX-License-Identifier: EUPL-1.2
/**
 * Type definitions for SearchService
 *
 * This file contains all type definitions used by SearchService and its specialized services.
 * Import these types for type-only imports to avoid circular dependencies.
 *
 * @module SearchService.types
 */

import type { ServiceResult } from '../../types/services';
import type { Entity, EntityType } from './EntityService.types';
import type { Relation } from './RelationshipService.types';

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

/**
 * SearchService Interface
 *
 * This interface defines all public methods of SearchService/SearchServiceFacade.
 * Import this for type annotations.
 */
export interface SearchService {
  // Initialization
  initialize(): Promise<void>;
  isInitialized(): boolean;

  // Full-text search
  fullTextSearch(
    query: string,
    options?: SearchOptions
  ): Promise<ServiceResult<SearchResult[]>>;

  // Semantic search
  semanticSearch(
    query: string,
    options?: SemanticSearchOptions
  ): Promise<ServiceResult<SearchResult[]>>;
  vectorSemanticSearch(
    embedding: Float32Array,
    options?: any
  ): Promise<ServiceResult<SearchResult[]>>;

  // Entity search
  search(
    query: string,
    options?: SearchOptions
  ): Promise<ServiceResult<Entity[]>>;
  searchEntities(
    query: string,
    options?: SearchOptions
  ): Promise<ServiceResult<Entity[]>>;
  searchByName(
    name: string,
    entityType?: EntityType
  ): Promise<ServiceResult<Entity[]>>;
  findByProperty(
    entityType: EntityType,
    property: string,
    value: any
  ): Promise<ServiceResult<Entity[]>>;
  findByEmail(email: string): Promise<ServiceResult<Entity | null>>;
  findByPhone(phone: string): Promise<ServiceResult<Entity | null>>;
  findCompanyByDomain(domain: string): Promise<ServiceResult<Entity | null>>;

  // Duplicate detection
  findDuplicates(
    options: DuplicateSearchOptions
  ): Promise<ServiceResult<SearchResult[]>>;
  findDuplicateContacts(
    contactData: Record<string, any>
  ): Promise<ServiceResult<SearchResult[]>>;
  findVectorDuplicates(
    entityId: string,
    threshold?: number
  ): Promise<ServiceResult<SearchResult[]>>;

  // Network search
  getEntityNetwork(
    entityId: string,
    depth?: number
  ): Promise<ServiceResult<EntityNetwork>>;
  getNetworkStats(entityId: string): Promise<
    ServiceResult<{
      totalConnections: number;
      connectionsByType: Record<string, number>;
      depth1Count: number;
      depth2Count: number;
    }>
  >;
  findPath(
    fromId: string,
    toId: string,
    maxDepth?: number
  ): Promise<ServiceResult<string[]>>;

  // Dashboard and aggregations
  getCompanyDashboard(
    options?: CompanyDashboardOptions
  ): Promise<ServiceResult<CompanyDashboardItem[]>>;
}
