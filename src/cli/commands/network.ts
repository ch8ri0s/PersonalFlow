// SPDX-License-Identifier: EUPL-1.2
/**
 * `pflow network` → the `get-network` agent tool: depth 1 (direct) or 2
 * (friends-of-friends). The tool has no relation-type filter, so the schema
 * is strict: a removed flag such as `--relation-type` fails loudly instead
 * of being silently ignored.
 */

import * as z from 'zod/v4';
import type { AgentToolCaller } from '../lib/agentCall';
import { envelopeFor } from '../lib/agentCall';
import type { Mode, SuccessResponse, ErrorResponse } from '../lib/output';

export const networkInputSchema = z
  .object({
    entity_id: z.string(),
    depth: z.coerce.number().int().min(1).max(2).optional().default(1),
  })
  .strict();

export type NetworkInput = z.infer<typeof networkInputSchema>;

export async function runNetwork(
  agent: AgentToolCaller,
  mode: Mode,
  input: NetworkInput
): Promise<SuccessResponse | ErrorResponse> {
  const result = await agent.call('get-network', {
    contact_id: input.entity_id,
    depth: input.depth,
  });
  return envelopeFor(result, mode);
}
