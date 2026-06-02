// SPDX-License-Identifier: EUPL-1.2
/**
 * Search sub-API: kg:search:* channels.
 */
import { ipcRenderer } from 'electron';

// Semantic search options interface for type safety
// Uses snake_case to match backend schema (searchSemanticSchema)
interface SemanticSearchIPCOptions {
  entity_types?: string[];
  limit?: number;
  threshold?: number;
  use_embeddings?: boolean;
  include_relations?: boolean;
}

export const searchAPI = {
  semantic: (query: string, options?: SemanticSearchIPCOptions) =>
    ipcRenderer.invoke('kg:search:semantic', { query, ...options }),
  byEmail: (email: string) =>
    ipcRenderer.invoke('kg:search:byEmail', { email }),
  byPhone: (phone: string) =>
    ipcRenderer.invoke('kg:search:byPhone', { phone }),
  duplicates: (entityId: string) =>
    ipcRenderer.invoke('kg:search:duplicates', { entity_id: entityId }),
  fullText: (query: string, entityTypes?: string[]) =>
    ipcRenderer.invoke('kg:search:fullText', {
      query,
      entity_types: entityTypes,
    }),
  companyDashboard: (params?: {
    search?: string;
    industry?: string;
    limit?: number;
    offset?: number;
    orderBy?: string;
    orderDirection?: string;
  }) =>
    ipcRenderer.invoke(
      'kg:search:companyDashboard',
      params
        ? {
            search: params.search,
            industry: params.industry,
            limit: params.limit,
            offset: params.offset,
            order_by: params.orderBy,
            order_direction: params.orderDirection,
          }
        : {}
    ),
  hybrid: (
    query: string,
    options?: {
      entityTypes?: string[];
      topK?: number;
      candidateMultiplier?: number;
      rrfK?: number;
      headingBoost?: number;
      mmrLambda?: number;
      similarityThreshold?: number;
    }
  ) => {
    // Pure, total translation per contract sketch §3 obligation #11:
    // present renderer key → snake_case sibling with same value;
    // absent renderer key → absent IPC field, no `null` defaulting.
    const payload: Record<string, unknown> = { query };
    if (options?.entityTypes !== undefined)
      payload.entity_types = options.entityTypes;
    if (options?.topK !== undefined) payload.top_k = options.topK;
    if (options?.candidateMultiplier !== undefined)
      payload.candidate_multiplier = options.candidateMultiplier;
    if (options?.rrfK !== undefined) payload.rrf_k = options.rrfK;
    if (options?.headingBoost !== undefined)
      payload.heading_boost = options.headingBoost;
    if (options?.mmrLambda !== undefined)
      payload.mmr_lambda = options.mmrLambda;
    if (options?.similarityThreshold !== undefined)
      payload.similarity_threshold = options.similarityThreshold;
    return ipcRenderer.invoke('kg:search:hybrid', payload);
  },
  // Story 3-5: Find path between two entities in Knowledge Graph
  findPath: (fromEntityId: string, toEntityId: string, maxDepth?: number) =>
    ipcRenderer.invoke('kg:search:findPath', {
      from_entity_id: fromEntityId,
      to_entity_id: toEntityId,
      max_depth: maxDepth ?? 3,
    }),
  // Story 3-7: Find all paths between two entities (alternate paths)
  findAllPaths: (
    fromEntityId: string,
    toEntityId: string,
    maxDepth?: number,
    maxPaths?: number
  ) =>
    ipcRenderer.invoke('kg:search:findAllPaths', {
      from_entity_id: fromEntityId,
      to_entity_id: toEntityId,
      max_depth: maxDepth ?? 6,
      max_paths: maxPaths ?? 5,
    }),
  // Story 3-6: Get connection degree counts (1st, 2nd, 3rd degree)
  getConnectionDegrees: (entityId: string) =>
    ipcRenderer.invoke('kg:search:getConnectionDegrees', {
      entity_id: entityId,
    }),
  // Story 3-6: Get connections at specific degree with via info
  getConnectionsByDegree: (
    entityId: string,
    degree: 2 | 3,
    options?: { limit?: number; offset?: number }
  ) =>
    ipcRenderer.invoke('kg:search:getConnectionsByDegree', {
      entity_id: entityId,
      degree,
      limit: options?.limit ?? 20,
      offset: options?.offset ?? 0,
    }),
};
