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
import type { SearchServiceFacade } from './SearchServiceFacade';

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

export interface HybridSearchOptions {
  query: string;
  entity_types?: EntityType[];
  top_k?: number; // default 5
  candidate_multiplier?: number; // default 3
  rrf_k?: number; // default 60
  heading_boost?: number; // default 0.05
  mmr_lambda?: number; // default 0.7
  similarity_threshold?: number; // applied to vector candidates only
}

export interface HybridSearchResult<T = Entity> extends SearchResult<T> {
  score: number; // normalised to [0, 1]
  bm25_rank?: number; // 1-indexed; undefined if not in BM25 results
  vector_rank?: number; // 1-indexed; undefined if not in vector results
  boosted_terms?: string[]; // query terms that triggered name-match boost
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
 * Canonical SearchService type — aliases to the production facade.
 *
 * Earlier this file declared a separate `SearchService` interface that drifted
 * from `SearchServiceFacade`'s actual surface (missing `quickSearch`,
 * `getConnectionDegrees`, `getConnectionsByDegree`, `findAllPaths`; mismatched
 * arities on `searchByName`/`semanticSearch`/`fullTextSearch`/`findByEmail`/
 * `findByPhone`/`findDuplicates`; finder return types differed `Entity | null`
 * vs `Entity[]`).
 *
 * Aliasing eliminates the drift and makes the facade the single source of
 * truth, mirroring the `EntityService = EntityServiceFacade` alias landed in
 * Phase 1.3 (PR #266). Nothing implemented or mocked the prior interface.
 *
 * Import this for type annotations on `SearchService` references; the alias
 * preserves all existing `import { SearchService } from '...'` consumer paths.
 */
export type SearchService = SearchServiceFacade;

/**
 * EntityQuery — query DSL consumed by EntitySearchService.searchByQuery and
 * the SearchServiceFacade.searchByQuery passthrough. Relocated here from the
 * deleted `src/types/knowledgeGraph.ts` (Phase 6) so the search subsystem
 * owns its query shape.
 */
export interface EntityQuery {
  type?: string | string[];
  name_contains?: string;
  confidence_min?: number;
  source?: Entity['source'] | Entity['source'][];
  has_observations?: boolean;
  limit?: number;
  offset?: number;
  order_by?: 'name' | 'created_at' | 'updated_at' | 'confidence_score';
  order_direction?: 'ASC' | 'DESC';
}
