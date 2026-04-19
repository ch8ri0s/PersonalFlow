// SPDX-License-Identifier: EUPL-1.2

import * as z from 'zod/v4';
import type { ServiceContainer } from '../../mcp/types';
import type { Mode, SuccessResponse, ErrorResponse } from '../lib/output';
import { successEnvelope, errorEnvelope, ErrorCode } from '../lib/output';

export const addNoteInputSchema = z.object({
  entity_id: z.string(),
  content: z.string(),
  heading: z.string().optional(),
});

export type AddNoteInput = z.infer<typeof addNoteInputSchema>;

export async function runAddNote(
  services: ServiceContainer,
  mode: Mode,
  input: AddNoteInput
): Promise<SuccessResponse | ErrorResponse> {
  // Verify entity exists
  const entityResult = await (services.entityService as any).getEntity(
    input.entity_id
  );
  if (!entityResult.success || !entityResult.data) {
    return errorEnvelope(
      ErrorCode.ENTITY_NOT_FOUND,
      `Entity not found: ${input.entity_id}`
    );
  }

  const noteTitle = input.heading || new Date().toISOString().split('T')[0];

  const result = await (services.contactWorkflowService as any).addNote({
    contactId: input.entity_id,
    content: input.content,
    title: noteTitle,
    format: 'markdown',
  });

  if (!result.success) {
    return errorEnvelope(
      ErrorCode.INTERNAL_ERROR,
      result.error || 'Failed to add note'
    );
  }

  return successEnvelope(
    {
      entity_id: input.entity_id,
      content: input.content,
    },
    mode
  );
}
