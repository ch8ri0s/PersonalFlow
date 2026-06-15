// SPDX-License-Identifier: EUPL-1.2
/**
 * think tool — Synthesized, cited answers over the contact graph.
 * Story 32.7
 *
 * Retrieval reuses SearchServiceFacade.hybridSearch (FTS5 + vector + RRF — the
 * shared NL query primitive, NFR-AC8). Synthesis uses the headless Ollama
 * provider. Honest-gap: when retrieval is empty the tool returns an explicit
 * "no data" answer WITHOUT calling the LLM (no hallucination surface).
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import type { HybridSearchResult } from '../../../../services/kg/SearchService.types';
import { textResponse, errorResponse } from '../../../utils';

const DEFAULT_MAX_SOURCES = 8;
const MAX_SNIPPET_CHARS = 280;

const inputSchema = {
  question: z
    .string()
    .min(1)
    .max(500)
    .describe('Natural-language question to answer over your contact graph'),
  max_sources: z
    .number()
    .int()
    .positive()
    .max(20)
    .optional()
    .describe('Maximum number of sources/citations to use (default 8)'),
};

export function registerThink(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'think',
    {
      title: 'Think',
      description:
        'Answer a question about your contacts by synthesizing across the graph, with citations. Says so honestly when the graph has no answer.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const question: string = args.question;
        const maxSources: number = args.max_sources ?? DEFAULT_MAX_SOURCES;

        const provider = services.synthesisProvider;
        if (!provider) {
          return errorResponse(
            'The think tool needs a local AI provider for synthesis. Start Ollama (or set PERSONALFLOW_OLLAMA_URL) and restart the MCP server.'
          );
        }

        // Retrieval — reuse the shared hybrid search primitive (FTS5 + vector + RRF).
        const searchResult = await services.searchService.hybridSearch({
          query: question,
          top_k: maxSources,
        });
        const results: HybridSearchResult[] =
          searchResult.success && searchResult.data ? searchResult.data : [];

        // Honest gap — no supporting data: answer plainly, DO NOT call the LLM.
        if (results.length === 0) {
          return textResponse({
            answer: `I don't have anything in your contact graph that answers: "${question}".`,
            citations: [],
          });
        }

        // Synthesis requires a reachable provider.
        if (!(await provider.isAvailable())) {
          return errorResponse(
            'Ollama is not reachable for synthesis. Start Ollama (or set PERSONALFLOW_OLLAMA_URL), then try again.'
          );
        }

        // Citations are derived from retrieval, so every citation maps to a real
        // entity regardless of what the model writes.
        const citations = results.slice(0, maxSources).map((r) => ({
          entity_id: r.entity.id,
          name: r.entity.name ?? 'Unknown',
          snippet: buildSnippet(r),
        }));

        const answer = await provider.synthesize({ question, sources: citations });

        return textResponse({ answer, citations });
      } catch (error: any) {
        return errorResponse(`Error: ${error?.message ?? 'think failed'}`);
      }
    }
  );
}

/** Build a short supporting snippet for a citation from a search result. */
function buildSnippet(result: HybridSearchResult): string {
  const highlight = result.highlights?.find(
    (h) => typeof h === 'string' && h.trim().length > 0
  );
  if (highlight) {
    return stripMarkup(highlight).slice(0, MAX_SNIPPET_CHARS);
  }

  const props = (result.entity.properties ?? {}) as Record<string, unknown>;
  const bits = [props.job_title, props.company]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .join(' · ');
  if (bits) return bits;

  return result.entity.type ?? 'entity';
}

/** Strip simple FTS highlight markup (e.g. <b>…</b>) from a snippet. */
function stripMarkup(text: string): string {
  return text.replace(/<\/?[^>]+>/g, '').trim();
}
