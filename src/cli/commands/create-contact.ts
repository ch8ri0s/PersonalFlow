// SPDX-License-Identifier: EUPL-1.2

import * as z from 'zod/v4';
import type { ServiceContainer } from '../../mcp/types';
import type { Mode, SuccessResponse, ErrorResponse } from '../lib/output';
import { successEnvelope, errorEnvelope, ErrorCode } from '../lib/output';

export const createContactInputSchema = z.object({
  first_name: z.string(),
  last_name: z.string().optional().default(''),
  emails: z.array(z.string()).optional(),
  phones: z.array(z.string()).optional(),
  company: z.string().optional(),
  job_title: z.string().optional(),
  tags: z.array(z.string()).optional(),
  linkedin_url: z.string().optional(),
  note: z.string().optional(),
});

export type CreateContactInput = z.infer<typeof createContactInputSchema>;

function buildContactData(input: CreateContactInput): Record<string, any> {
  const data: Record<string, any> = {
    first_name: input.first_name,
    last_name: input.last_name,
    entity_type: 'Contact',
  };

  if (input.job_title) data.job_title = input.job_title;
  if (input.linkedin_url) data.linkedin_url = input.linkedin_url;
  if (input.company) data.company = input.company;

  if (input.emails && input.emails.length > 0) {
    data.emails = input.emails.map((address, i) => ({
      address,
      type: 'other',
      is_primary: i === 0,
    }));
  }

  if (input.phones && input.phones.length > 0) {
    data.phones = input.phones.map((number, i) => ({
      number,
      type: 'other',
      is_primary: i === 0,
    }));
  }

  if (input.tags && input.tags.length > 0) {
    data.tags = input.tags;
  }

  return data;
}

export async function runCreateContact(
  services: ServiceContainer,
  mode: Mode,
  input: CreateContactInput,
  force: boolean
): Promise<SuccessResponse | ErrorResponse> {
  const contactData = buildContactData(input);

  const result = await (services.contactWorkflowService as any).createContact({
    contact_data: contactData,
    skip_duplicate_check: force,
  });

  if (!result.success) {
    // Check for duplicates
    if (result.data?.duplicates && result.data.duplicates.length > 0) {
      const duplicates = result.data.duplicates.map((d: any) => ({
        entity_id: d.id || d.entity_id,
        name: [d.properties?.first_name, d.properties?.last_name]
          .filter(Boolean)
          .join(' '),
        score: d.score || d.similarity_score,
      }));
      return errorEnvelope(
        ErrorCode.DUPLICATE_DETECTED,
        'Potential duplicates found',
        duplicates
      );
    }
    return errorEnvelope(
      ErrorCode.INTERNAL_ERROR,
      result.error || 'Failed to create contact'
    );
  }

  const entity = result.data?.entity || result.data;
  const props = entity.properties || {};
  const name = [
    props.first_name || input.first_name,
    props.last_name || input.last_name,
  ]
    .filter(Boolean)
    .join(' ');

  // Handle note creation as non-fatal side effect
  if (entity && input.note) {
    try {
      await (services.contactWorkflowService as any).addNote({
        contactId: entity.id,
        content: input.note,
        title: new Date().toISOString().split('T')[0],
        format: 'markdown',
      });
    } catch {
      // Note creation failure is non-fatal
    }
  }

  return successEnvelope(
    {
      entity_id: entity.id,
      name,
      type: 'Contact',
    },
    mode
  );
}
