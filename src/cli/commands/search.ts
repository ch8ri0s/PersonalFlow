// SPDX-License-Identifier: EUPL-1.2

import * as z from 'zod/v4';
import type { ServiceContainer } from '../../mcp/types';
import type { Mode, SuccessResponse } from '../lib/output';
import { successEnvelope } from '../lib/output';

export const searchInputSchema = z.object({
  query: z.string(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export type SearchInput = z.infer<typeof searchInputSchema>;

function formatResult(item: any): Record<string, unknown> {
  const entity = item.entity || item;
  const props = entity.properties || {};
  const name =
    [props.first_name, props.last_name].filter(Boolean).join(' ') ||
    props.name ||
    '';

  return {
    entity_id: entity.id,
    name,
    type: entity.entity_type || 'unknown',
    score: item.score ?? null,
    snippet: item.snippet ?? null,
  };
}

export async function runSearch(
  services: ServiceContainer,
  mode: Mode,
  input: SearchInput
): Promise<SuccessResponse> {
  const searchResult = await (services.searchService as any).search({
    query: input.query,
    limit: input.limit,
  });

  if (!searchResult.success || !searchResult.data) {
    return successEnvelope({ results: [], total: 0 }, mode);
  }

  const results = searchResult.data.map(formatResult);
  return successEnvelope({ results, total: results.length }, mode);
}
