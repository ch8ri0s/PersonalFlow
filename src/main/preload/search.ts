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
  fullText: (query: string, entityTypes?: string[]) =>
    ipcRenderer.invoke('kg:search:fullText', {
      query,
      entity_types: entityTypes,
    }),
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
  // Story 95.4: intro paths to a contact (IntroPathService); without an
  // origin they start from the contacts marked "I know them".
  findPath: (toEntityId: string, fromEntityId?: string, maxDepth?: number) =>
    ipcRenderer.invoke('kg:search:findPath', {
      from_entity_id: fromEntityId,
      to_entity_id: toEntityId,
      max_depth: maxDepth ?? 4,
    }),
  findAllPaths: (
    toEntityId: string,
    fromEntityId?: string,
    maxDepth?: number,
    maxPaths?: number
  ) =>
    ipcRenderer.invoke('kg:search:findAllPaths', {
      from_entity_id: fromEntityId,
      to_entity_id: toEntityId,
      max_depth: maxDepth ?? 4,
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
