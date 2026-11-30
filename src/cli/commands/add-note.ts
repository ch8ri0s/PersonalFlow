// SPDX-License-Identifier: EUPL-1.2
/** `pflow add-note` → the `add-note` agent tool. */

import * as z from 'zod/v4';
import type { AgentToolCaller } from '../lib/agentCall';
import { envelopeFor } from '../lib/agentCall';
import type { Mode, SuccessResponse, ErrorResponse } from '../lib/output';

export const addNoteInputSchema = z.object({
  entity_id: z.string(),
  content: z.string(),
  heading: z.string().optional(),
});

export type AddNoteInput = z.infer<typeof addNoteInputSchema>;

export async function runAddNote(
  agent: AgentToolCaller,
  mode: Mode,
  input: AddNoteInput
): Promise<SuccessResponse | ErrorResponse> {
  const result = await agent.call('add-note', {
    contact_id: input.entity_id,
    content: input.content,
    ...(input.heading === undefined ? {} : { heading: input.heading }),
  });
  return envelopeFor(result, mode);
}
