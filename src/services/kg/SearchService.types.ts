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
