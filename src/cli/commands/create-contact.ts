// SPDX-License-Identifier: EUPL-1.2
/**
 * `pflow create-contact` → the `add-contact` agent tool. `--force` maps to
 * `duplicate_handling: 'create_anyway'`; the default `check` is a dry run
 * that creates nothing when duplicates exist, which the CLI reports as
 * `DUPLICATE_DETECTED` (exit 1) so a script never mistakes it for a create.
 */

import * as z from 'zod/v4';
import type { AgentToolCaller } from '../lib/agentCall';
import { envelopeFor } from '../lib/agentCall';
import type { Mode, SuccessResponse, ErrorResponse } from '../lib/output';
import { errorEnvelope, ErrorCode } from '../lib/output';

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

/** The in-scope matches a `check` dry run returned, or null. */
function duplicatesOf(data: unknown): unknown[] | null {
  const found = (data as { duplicates_found?: unknown } | null)
    ?.duplicates_found;
  return Array.isArray(found) && found.length > 0 ? found : null;
}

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
  if (!result.isError) {
    const duplicates = duplicatesOf(result.data);
    if (duplicates) {
      const message = (result.data as { message?: unknown }).message;
      return errorEnvelope(
        ErrorCode.DUPLICATE_DETECTED,
        typeof message === 'string' ? message : 'Potential duplicates found',
        duplicates
      );
    }
  }
  return envelopeFor(result, mode);
}
