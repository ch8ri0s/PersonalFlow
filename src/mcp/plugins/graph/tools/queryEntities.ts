// SPDX-License-Identifier: EUPL-1.2
/**
 * query-entities tool — Typed entity query with name/company filters.
 */

import { QUERY_ENTITIES } from '../../../catalog/entries';
import type { EntityType } from '../../../../services/kg/EntityService.types';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

const MAX_RESULTS = 50;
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

export function createQueryEntitiesHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof QUERY_ENTITIES> {
  return async (args, { scope }) => {
    try {
      const { type, name, company, limit = 20 } = args;
      const effective_limit = Math.min(Math.max(1, limit), MAX_RESULTS);
      const needs_filtering = Boolean(name || company);

      // Story 72.5: scoped in SQL (a system type matches nothing), and a
      // hidden employer's company text is gone before the company filter.
      const result = await services.agentReadService.queryEntities(
        scope,
        // An agent may name any type; an unknown one simply matches nothing.
        { ...(type ? { type: type as EntityType } : {}), is_current: true },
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
  };
}
