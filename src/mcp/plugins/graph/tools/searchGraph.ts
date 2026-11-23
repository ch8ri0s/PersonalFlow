// SPDX-License-Identifier: EUPL-1.2
/**
 * search-graph tool — Hybrid (BM25 + semantic) search across the knowledge graph.
 */

import { SEARCH_GRAPH } from '../../../catalog/entries';
import type { EntityType } from '../../../../services/kg/EntityService.types';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

const MAX_RESULTS = 25;

export function createSearchGraphHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof SEARCH_GRAPH> {
  return async (args, { scope }) => {
    try {
      const { query, entity_types, limit = 10 } = args;
      const top_k = Math.min(Math.max(1, limit), MAX_RESULTS);

      // Story 72.5: both retrievers filter by the agent scope in SQL, before
      // fusion and top_k; a hidden-employer contact matches only on its
      // name or company-blind properties (D2).
      const result = await services.agentReadService.hybridSearch(scope, {
        query,
        // An agent may name any type; an unknown one simply matches nothing.
        ...(entity_types?.length
          ? { entity_types: entity_types as EntityType[] }
          : {}),
        top_k,
      });

      if (!result.success || !result.data) {
        return textResponse({ results: [], total: 0 });
      }

      const results = result.data.map((hit: any) => ({
        ...mapEntitySummary(hit.entity ?? hit),
        score: hit.score ?? null,
      }));

      return textResponse({ results, total: results.length });
    } catch (error: any) {
      return errorResponse(`Error: ${error.message || 'Search failed'}`);
    }
  };
}
