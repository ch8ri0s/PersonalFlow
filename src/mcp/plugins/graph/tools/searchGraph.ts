// SPDX-License-Identifier: EUPL-1.2
/**
 * search-graph tool — Hybrid (BM25 + semantic) search across the knowledge graph.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

const MAX_RESULTS = 25;

const inputSchema = {
  query: z
    .string()
    .describe('Natural-language or keyword query across the knowledge graph'),
  entity_types: z
    .array(z.string())
    .optional()
    .describe('Restrict to entity types (e.g. ["Contact", "Company"])'),
  limit: z.number().optional().describe('Max results (default 10, max 25)'),
};

export function registerSearchGraph(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'search-graph',
    {
      title: 'Search Graph',
      description:
        'Hybrid full-text + semantic search across the PersonalFLOW knowledge graph (contacts, companies, notes, …). Returns ranked entity summaries with scores.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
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
  );
}
