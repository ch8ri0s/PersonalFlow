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
  return async (args) => {
    try {
      const { query, entity_types, limit = 10 } = args;
      const top_k = Math.min(Math.max(1, limit), MAX_RESULTS);

      const result = await services.searchService.hybridSearch({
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
