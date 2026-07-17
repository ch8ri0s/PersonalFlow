// SPDX-License-Identifier: EUPL-1.2
/**
 * query-entities tool — Typed entity query with name/company filters.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

const MAX_RESULTS = 50;
/** Over-fetch bound when name/company filtering happens client-side. */
const FILTER_FETCH_LIMIT = 200;

const inputSchema = {
  type: z
    .string()
    .optional()
    .describe('Entity type filter (e.g. Contact, Company, Tag, Note)'),
  name: z
    .string()
    .optional()
    .describe('Case-insensitive substring match on entity name'),
  company: z
    .string()
    .optional()
    .describe('Case-insensitive substring match on company (contacts)'),
  limit: z.number().optional().describe('Max results (default 20, max 50)'),
};

function matchesFilters(
  summary: Record<string, any>,
  name?: string,
  company?: string
): boolean {
  if (name) {
    const haystack = (
      summary.name || `${summary.first_name || ''} ${summary.last_name || ''}`
    ).toLowerCase();
    if (!haystack.includes(name.toLowerCase())) return false;
  }
  if (company) {
    const c = (summary.company || '').toLowerCase();
    if (!c.includes(company.toLowerCase())) return false;
  }
  return true;
}

export function registerQueryEntities(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'query-entities',
    {
      title: 'Query Entities',
      description:
        'Query PersonalFLOW knowledge-graph entities by type with optional name/company filters. Returns compact entity summaries.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { type, name, company, limit = 20 } = args;
        const effective_limit = Math.min(Math.max(1, limit), MAX_RESULTS);
        const needs_filtering = Boolean(name || company);

        const result = await (services.entityService as any).queryEntities(
          { ...(type ? { type } : {}), is_current: true },
          { limit: needs_filtering ? FILTER_FETCH_LIMIT : effective_limit }
        );

        if (!result.success || !result.data) {
          return textResponse({ entities: [], total: 0, truncated: false });
        }

        const summaries = (result.data.entities || []).map(mapEntitySummary);
        const filtered = needs_filtering
          ? summaries.filter((s: Record<string, any>) =>
              matchesFilters(s, name, company)
            )
          : summaries;

        return textResponse({
          entities: filtered.slice(0, effective_limit),
          total: filtered.length,
          truncated: filtered.length > effective_limit,
        });
      } catch (error: any) {
        return errorResponse(`Error: ${error.message || 'Query failed'}`);
      }
    }
  );
}
