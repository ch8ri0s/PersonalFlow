// SPDX-License-Identifier: EUPL-1.2
/**
 * add-contact tool — Create a contact with company, tags, notes in one call.
 * Story 30.2
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

const inputSchema = {
  first_name: z.string().describe('First name of the contact'),
  last_name: z.string().optional().describe('Last name of the contact'),
  emails: z.array(z.string()).optional().describe('Email addresses'),
  phones: z.array(z.string()).optional().describe('Phone numbers'),
  company: z
    .string()
    .optional()
    .describe('Company name — auto-creates company entity and works_at relation if needed'),
  job_title: z.string().optional().describe('Job title'),
  tags: z.array(z.string()).optional().describe('Tags to apply'),
  note: z.string().optional().describe('Initial note content (written to markdown file)'),
  how_we_met: z
    .string()
    .optional()
    .describe('Context of how you met — appended to the note file'),
  linkedin_url: z.string().optional().describe('LinkedIn profile URL'),
  duplicate_handling: z
    .enum(['check', 'skip', 'create_anyway'])
    .optional()
    .describe('How to handle duplicates. "check" (default) returns matches without creating, "create_anyway" creates regardless'),
};

type AddContactArgs = z.infer<z.ZodObject<typeof inputSchema>>;

/** Build contact_data for ContactWorkflowService from tool args. */
function buildContactData(args: AddContactArgs): Record<string, any> {
  const { first_name, last_name, emails, phones, company, job_title, tags, linkedin_url } = args;

  const contact_data: Record<string, any> = {
    first_name,
    last_name: last_name || '',
    entity_type: 'Contact',
  };

  if (job_title) contact_data.job_title = job_title;
  if (linkedin_url) contact_data.linkedin_url = linkedin_url;
  if (company) contact_data.company = company;

  if (emails && emails.length > 0) {
    contact_data.emails = emails.map((address, i) => ({
      address,
      type: 'other',
      is_primary: i === 0,
    }));
  }

  if (phones && phones.length > 0) {
    contact_data.phones = phones.map((number, i) => ({
      number,
      type: 'other',
      is_primary: i === 0,
    }));
  }

  if (tags && tags.length > 0) {
    contact_data.tags = tags;
  }

  return contact_data;
}

/** Handle the duplicate-found response from ContactWorkflowService. */
function handleDuplicateResponse(result: any): { content: { type: 'text'; text: string }[] } {
  const dupes = result.data.duplicates.map((d: any) => ({
    id: d.id || d.entity_id,
    first_name: d.first_name || d.properties?.first_name,
    last_name: d.last_name || d.properties?.last_name,
    similarity_score: d.score || d.similarity_score,
  }));

  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            duplicates_found: dupes,
            message:
              'Potential duplicates found. Use duplicate_handling: "create_anyway" to create regardless, or use merge-contacts to merge with an existing contact.',
          },
          null,
          2
        ),
      },
    ],
  };
}

/** Attempt to create a note for the newly created entity. */
async function handleNoteCreation(
  services: ServiceContainer,
  entity_id: string,
  note?: string,
  how_we_met?: string
): Promise<boolean> {
  try {
    const noteContent = [
      how_we_met ? `## How we met\n${how_we_met}\n` : '',
      note ? `## Notes\n${note}\n` : '',
    ]
      .filter(Boolean)
      .join('\n');

    await (services.contactWorkflowService as any).addNote({
      contactId: entity_id,
      content: noteContent,
      title: 'Initial Notes',
      format: 'markdown',
    });
    return true;
  } catch (noteErr) {
    // Note creation failure is non-fatal
    // eslint-disable-next-line no-console
    console.error('Failed to create note:', noteErr);
    return false;
  }
}

/** Handle a failed creation result — duplicates or generic error. */
function handleCreationFailure(result: any): { content: { type: 'text'; text: string }[]; isError?: true } {
  if (result.data?.duplicates && result.data.duplicates.length > 0) {
    return handleDuplicateResponse(result);
  }
  return {
    content: [
      {
        type: 'text' as const,
        text: `Error creating contact: ${result.error || 'Unknown error'}`,
      },
    ],
    isError: true,
  };
}

/** Process post-creation side effects (notes, company flag). */
async function processPostCreation(
  services: ServiceContainer,
  result: any,
  args: AddContactArgs
): Promise<{ entity: any; company_created: boolean; note_created: boolean }> {
  const entity = result.data?.entity || result.data;
  let note_created = false;
  const company_created = !!(args.company && result.data?.company_created);

  if (entity && (args.note || args.how_we_met)) {
    note_created = await handleNoteCreation(services, entity.id, args.note, args.how_we_met);
  }

  return { entity, company_created, note_created };
}

/** Build the success response for a newly created contact. */
function buildSuccessResponse(
  entity: any,
  args: AddContactArgs,
  company_created: boolean,
  note_created: boolean
): { content: { type: 'text'; text: string }[] } {
  const response: Record<string, any> = {
    contact: {
      id: entity.id,
      first_name: entity.properties?.first_name || args.first_name,
      last_name: entity.properties?.last_name || args.last_name,
      company: args.company || null,
      job_title: entity.properties?.job_title || args.job_title || null,
      tags: args.tags || [],
      emails: args.emails || [],
      phones: args.phones || [],
    },
    company_created,
    note_created,
  };

  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(response, null, 2),
      },
    ],
  };
}

export function registerAddContact(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'add-contact',
    {
      title: 'Add Contact',
      description:
        'Create a new contact in PersonalFLOW with optional company, tags, and notes. Handles duplicate checking and company creation in one call.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { duplicate_handling = 'check' } = args;
        const contact_data = buildContactData(args);

        const result = await (services.contactWorkflowService as any).createContact({
          contact_data,
          skip_duplicate_check: duplicate_handling === 'create_anyway',
        });

        if (!result.success) {
          return handleCreationFailure(result);
        }

        const { entity, company_created, note_created } =
          await processPostCreation(services, result, args);

        return buildSuccessResponse(entity, args, company_created, note_created);
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${error.message || 'Failed to create contact'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
