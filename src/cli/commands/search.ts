// SPDX-License-Identifier: EUPL-1.2
/** `pflow search` → the `search-graph` agent tool. */

import * as z from 'zod/v4';
import type { AgentToolCaller } from '../lib/agentCall';
import { envelopeFor } from '../lib/agentCall';
import type { Mode, SuccessResponse, ErrorResponse } from '../lib/output';

export const searchInputSchema = z.object({
  query: z.string(),
  /** `search-graph` returns at most 25 results (its default is 10). */
  limit: z.coerce.number().int().min(1).max(25).optional(),
});

export type SearchInput = z.infer<typeof searchInputSchema>;

export async function runSearch(
  agent: AgentToolCaller,
  mode: Mode,
  input: SearchInput
): Promise<SuccessResponse | ErrorResponse> {
  const result = await agent.call('search-graph', {
    query: input.query,
    ...(input.limit === undefined ? {} : { limit: input.limit }),
  });
  return envelopeFor(result, mode);
}
