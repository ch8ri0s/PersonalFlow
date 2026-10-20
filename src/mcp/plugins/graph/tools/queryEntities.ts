// SPDX-License-Identifier: EUPL-1.2
/**
 * query-entities tool — Typed entity query with name/company filters.
 */

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import {
  QUERY_ENTITIES_MAX_RESULTS as MAX_RESULTS,
  type queryEntitiesEntry,
} from '../../../catalog/entries/graph';
import type { EntryArgs } from '../../../catalog/types';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

/** Over-fetch bound when name/company filtering happens client-side. */
const FILTER_FETCH_LIMIT = 200;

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

type QueryEntitiesArgs = EntryArgs<typeof queryEntitiesEntry>;

export async function queryEntitiesHandler(
  services: AgentSurfaceServices,
  args: QueryEntitiesArgs
): Promise<ToolResult> {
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
