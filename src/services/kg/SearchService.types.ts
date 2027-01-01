// SPDX-License-Identifier: EUPL-1.2
/**
 * Type definitions for SearchService
 *
 * This file contains all type definitions used by SearchService and its specialized services.
 * Import these types for type-only imports to avoid circular dependencies.
 *
 * @module SearchService.types
 */

import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { Entity, EntityType } from './EntityService.types';
import type { Relation } from './RelationshipService.types';
import type { RequestContext } from '../../types/RequestContext';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';

// ── Network / path / degree result types. Canonical home is this leaf module;
// the search services and repositories that produce them re-import from here.
export interface PathResult {
  path: string[];
  relations: Relation[];
  found: boolean;
}

/**
 * Story 95.4 — a "How can I reach this person?" query. Without
 * `from_entity_id` the origins are the contacts marked "I know them".
 */
export interface IntroPathQuery {
  to_entity_id: string;
  from_entity_id?: string;
  /** Most introductions per path (1–4, default 4). */
  max_depth?: number;
  /** Most paths returned (1–5, default 5). */
  max_paths?: number;
}

/** One ranked intro path, origin first, target last. */
export interface IntroPath {
  /** Entity ids; a shared-employer hop lists the company between two people. */
  path: string[];
  /** One relation per step: a shared-employer hop is two `works_at` rows. */
  relations: Relation[];
  /** Introductions on the path (a shared-employer hop counts once). */
  introductions: number;
  /** Sum of relation-type weights (lower is stronger). */
  weight: number;
}

export interface IntroPathsResult {
  paths: IntroPath[];
  found: boolean;
  /**
   * Candidates ranked before the top paths were kept. For a company: the
   * employees reached when the search stopped (one path each), capped at
   * 500 — not every reachable employee.
   */
  totalPathsFound: number;
  /** The person to ask first (origin of the best path), or null. */
  ask_first_id: string | null;
  /** The target is already known personally (or is the given origin). */
  already_known: boolean;
  /** Nobody is marked "I know them" (and no origin was given). */
  no_origins: boolean;
  /** Story 95.5 — what `to_entity_id` is: a contact or a company. */
  target_kind: 'contact' | 'company';
  /**
   * Company target: its current employees the user already knows, most
   * recently contacted first (empty last), then id. Empty for a contact.
   */
  known_employee_ids: string[];
  /** Company target with no current employee. */
  no_employees: boolean;
}

export interface ConnectionDegreeStats {
  degree1: number;
  degree2: number;
  degree3: number;
}

export interface DegreeConnection {
  entity: Entity;
  degree: 1 | 2 | 3;
  viaEntities: Entity[];
  viaRelations: string[];
}

export interface DegreeConnectionResult {
  connections: DegreeConnection[];
  total: number;
  hasMore: boolean;
}

export interface DegreeConnectionOptions {
  limit: number;
  offset: number;
}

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

/**
 * Story 91.3 (FR-L21): typed failure code of a semantic search.
 * `SEMANTIC_SEARCH_NOT_READY` = vector search was requested but the
 * embeddings model is not on disk yet; callers state it, never throw.
 */
export type SemanticSearchErrorCode = 'SEMANTIC_SEARCH_NOT_READY';

/** A semantic search result that may carry {@link SemanticSearchErrorCode}. */
export type SemanticSearchServiceResult<T> = ServiceResult<T> & {
  errorCode?: SemanticSearchErrorCode;
};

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

/** Story 90.4: options of `findContactsByPhone`. */
export interface ContactPhoneSearchOptions {
  limit: number;
  /** Extra region to read the query in; the system country is always tried. */
  default_country?: string;
  agent_scope?: AgentReadScope;
}

/** Story 90.4: options of `searchContacts` (text leg ∪ phone leg). */
export interface ContactSearchOptions {
  /** Types the text leg searches; the phone leg runs only when Contact is in. */
  entity_types?: EntityType[];
  limit: number;
  agent_scope?: AgentReadScope;
  /**
   * Story 90.6: `false` when the caller may not see phone numbers (an
   * assistant whose settings omit them): no phone leg, and a text hit is
   * kept only if it still matches with the contact's phone keys removed, so
   * a hit can never rest on a number. Default `true`.
   */
  match_phones?: boolean;
  /** As `match_phones`, for email addresses (no email leg, email keys removed). */
  match_emails?: boolean;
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

/**
 * SearchService — structural public contract for SearchServiceFacade.
 *
 * A hand-written interface (not a `= SearchServiceFacade` class alias) so this
 * module stays a dependency leaf and does not import the facade — that alias
 * was a load-bearing edge in a large services/repositories/types import cycle.
 * Drift is prevented structurally: `SearchServiceFacade implements
 * SearchService`, so the build fails if the facade stops satisfying it. The
 * interface is the subset of the facade surface typed consumers rely on.
 */
export interface SearchService {
  // Inherited from BaseService
  initialize(): Promise<void>;
  isInitialized(): boolean;
  getServiceName(): string;
  shutdown(): Promise<void>;

  clearStatementCache(): void;
  search(
    options: SearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>>;
  semanticSearch(
    options: SemanticSearchOptions,
    context?: RequestContext
  ): Promise<SemanticSearchServiceResult<SearchResult[]>>;
  hybridSearch(
    options: HybridSearchOptions,
    context?: RequestContext,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<HybridSearchResult[]>>;
  findByProperty(
    entity_type: EntityType,
    property_path: string,
    value: any,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>>;
  findByEmail(
    email: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>>;
  findByPhone(
    phone: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>>;
  findCompanyByDomain(domain: string): Promise<ServiceResult<Entity[]>>;
  findDuplicates(
    options: DuplicateSearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>>;
  getEntityNetwork(
    entityId: string,
    depth?: number,
    relationTypes?: string[]
  ): Promise<ServiceResult<EntityNetwork>>;
  fullTextSearch(
    query: string,
    entityTypes?: EntityType[]
  ): Promise<ServiceResult<SearchResult[]>>;
  searchEntities(
    query: EntityQuery,
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>>;
  findContactsByPhone(
    query: string,
    options: ContactPhoneSearchOptions
  ): Promise<ServiceResult<SearchResult[]>>;
  searchContacts(
    query: string,
    options: ContactSearchOptions
  ): Promise<ServiceResult<SearchResult[]>>;
  searchByName(
    name: string,
    entityType?: EntityType
  ): Promise<ServiceResult<Entity[]>>;
  searchByExactName(
    firstName: string,
    lastName: string,
    entityType?: EntityType
  ): Promise<ServiceResult<Entity[]>>;
  findVectorDuplicates(
    entityType: EntityType,
    properties: Record<string, any>,
    threshold: number,
    maxResults: number
  ): Promise<SearchResult[]>;
  findDuplicateContacts(
    contactData: Record<string, any>,
    threshold: number,
    maxResults: number
  ): Promise<SearchResult[]>;
  createSearchTextFromProperties(
    entityType: EntityType,
    properties: Record<string, any>
  ): string;
  identifyMatchingFields(
    props1: Record<string, any>,
    props2: Record<string, any>
  ): string[];
  vectorSemanticSearch(options: SemanticSearchOptions): Promise<SearchResult[]>;
  findAllPaths(query: IntroPathQuery): Promise<ServiceResult<IntroPathsResult>>;
  findPath(query: IntroPathQuery): Promise<ServiceResult<PathResult>>;
  getConnectionDegrees(
    entityId: string
  ): Promise<ServiceResult<ConnectionDegreeStats>>;
  getConnectionsByDegree(
    entityId: string,
    degree: 2 | 3,
    options: DegreeConnectionOptions
  ): Promise<ServiceResult<DegreeConnectionResult>>;
}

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
