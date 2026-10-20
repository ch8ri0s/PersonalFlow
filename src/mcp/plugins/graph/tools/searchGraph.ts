// SPDX-License-Identifier: EUPL-1.2
/**
 * search-graph tool — Hybrid (BM25 + semantic) search across the knowledge graph.
 */

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import {
  SEARCH_GRAPH_MAX_RESULTS as MAX_RESULTS,
  type searchGraphEntry,
} from '../../../catalog/entries/graph';
import type { EntryArgs } from '../../../catalog/types';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

type SearchGraphArgs = EntryArgs<typeof searchGraphEntry>;

export async function searchGraphHandler(
  services: AgentSurfaceServices,
  args: SearchGraphArgs
): Promise<ToolResult> {
  try {
    const { query, entity_types, limit = 10 } = args;
    const top_k = Math.min(Math.max(1, limit), MAX_RESULTS);

    const result = await (services.searchService as any).hybridSearch({
      query,
      ...(entity_types?.length ? { entity_types } : {}),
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
}
