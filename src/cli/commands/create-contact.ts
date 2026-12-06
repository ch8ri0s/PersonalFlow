// SPDX-License-Identifier: EUPL-1.2
/**
 * `pflow create-contact` → the `add-contact` agent tool. Since Story 77.4 the
 * tool only proposes: the contact is queued in PersonalFLOW → Suggestions and
 * nothing is created until the user approves it. The answer is `result:
 * proposed` (with a `suggestion_id`) or `result: refused` (with a `reason`),
 * passed through as is.
 *
 * `--force` maps to `duplicate_handling: 'create_anyway'`; the default
 * `check` flags a proposal whose person may already be a contact with
 * `possible_duplicate_of`. That is still a successful proposal (exit 0): no
 * contact was created either way, so a script cannot mistake it for a create.
 */

import * as z from 'zod/v4';
import type { AgentToolCaller } from '../lib/agentCall';
import { envelopeFor } from '../lib/agentCall';
import type { Mode, SuccessResponse, ErrorResponse } from '../lib/output';

export const createContactInputSchema = z.object({
  first_name: z.string(),
  last_name: z.string().optional(),
  emails: z.array(z.string()).optional(),
  phones: z.array(z.string()).optional(),
  company: z.string().optional(),
  job_title: z.string().optional(),
  tags: z.array(z.string()).optional(),
  linkedin_url: z.string().optional(),
  note: z.string().optional(),
});

export type CreateContactInput = z.infer<typeof createContactInputSchema>;

export async function runCreateContact(
  agent: AgentToolCaller,
  mode: Mode,
  input: CreateContactInput,
  force: boolean
): Promise<SuccessResponse | ErrorResponse> {
  const result = await agent.call('add-contact', {
    ...input,
    duplicate_handling: force ? 'create_anyway' : 'check',
  });
  return envelopeFor(result, mode);
}
