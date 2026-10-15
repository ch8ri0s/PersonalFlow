// SPDX-License-Identifier: EUPL-1.2
/**
 * add-contact tool — Create a contact with company, tags, notes in one call.
 * Story 32.2
 *
 * Duplicate handling mirrors the Electron create path (contactCRUDHandlers)
 * and LinkedIn import routing: `check` is a dry-run (`check_only: true`)
 * that returns matches without writing; `create_anyway` skips dedup and
 * creates. The workflow option is `skip_deduplication`, not the
 * Electron-handler flag `skip_duplicate_check`.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { checkGate } from '../../../consent';
import type { ToolGate } from '../../../consent';
import type { ContactCreationWorkflowOptions } from '../../../../services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
} from '../../../utils';

type ContactData = ContactCreationWorkflowOptions['contact_data'];

const inputSchema = {
  first_name: z.string().describe('First name of the contact'),
  last_name: z.string().optional().describe('Last name of the contact'),
  emails: z.array(z.string()).optional().describe('Email addresses'),
  phones: z.array(z.string()).optional().describe('Phone numbers'),
  company: z
    .string()
    .optional()
    .describe(
      'Company name — auto-creates company entity and works_at relation if needed'
    ),
  job_title: z.string().optional().describe('Job title'),
  tags: z.array(z.string()).optional().describe('Tags to apply'),
  note: z
    .string()
    .optional()
    .describe('Initial note content (written to markdown file)'),
  how_we_met: z
    .string()
    .optional()
    .describe('Context of how you met — appended to the note file'),
  linkedin_url: z.string().optional().describe('LinkedIn profile URL'),
  duplicate_handling: z
    .enum(['check', 'create_anyway'])
    .optional()
    .describe(
      'How to handle duplicates. "check" (default) returns matches without creating, "create_anyway" creates regardless'
    ),
};

type AddContactArgs = z.infer<z.ZodObject<typeof inputSchema>>;
type ToolText = ReturnType<typeof textResponse>;
type ToolError = ReturnType<typeof errorResponse>;
type CreateResult = Awaited<
  ReturnType<ServiceContainer['contactWorkflowService']['createContact']>
>;

/** Build contact_data for ContactWorkflowService from tool args. */
function buildContactData(args: AddContactArgs): ContactData {
  const {
    first_name,
    last_name,
    emails,
    phones,
    company,
    job_title,
    tags,
    linkedin_url,
  } = args;

  const contact_data: ContactData = {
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
function handleDuplicateResponse(result: CreateResult): ToolText {
  const dupes = (result.data?.duplicates_found ?? []).map((entity) =>
    mapEntityToContact(entity)
  );

  return textResponse({
    duplicates_found: dupes,
    message:
      'Potential duplicates found. Use duplicate_handling: "create_anyway" to create regardless, or update the existing contact instead.',
  });
}

/**
 * Dry-run the workflow. Returns a tool response when the check itself
 * fails or when matches must be shown to the caller; otherwise null so
 * the caller can create.
 */
async function checkForDuplicates(
  services: ServiceContainer,
  contact_data: ContactData
): Promise<ToolText | ToolError | null> {
  const checkResult = await services.contactWorkflowService.createContact({
    contact_data,
    auto_deduplicate: true,
    skip_deduplication: false,
    check_only: true,
    create_relations: false,
  });

  if (!checkResult.success) {
    return errorResponse(
      `Error checking for duplicates: ${checkResult.error || 'Unknown error'}`
    );
  }

  if ((checkResult.data?.duplicates_found?.length ?? 0) > 0) {
    return handleDuplicateResponse(checkResult);
  }

  return null;
}

async function persistContact(
  services: ServiceContainer,
  contact_data: ContactData
): Promise<CreateResult> {
  return services.contactWorkflowService.createContact({
    contact_data,
    auto_deduplicate: false,
    skip_deduplication: true,
    create_relations: true,
  });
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

    await services.contactWorkflowService.addNote({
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

/** Process post-creation side effects (notes, company flag). */
async function processPostCreation(
  services: ServiceContainer,
  result: CreateResult,
  args: AddContactArgs
): Promise<{ entity: any; company_created: boolean; note_created: boolean }> {
  const entity = result.data?.contact;
  let note_created = false;
  const company_created = !!(
    args.company && (result.data as any)?.company_created
  );

  if (entity?.id && (args.note || args.how_we_met)) {
    note_created = await handleNoteCreation(
      services,
      entity.id,
      args.note,
      args.how_we_met
    );
  }

  return { entity, company_created, note_created };
}

/** Build the success response for a newly created contact. */
function buildSuccessResponse(
  entity: any,
  args: AddContactArgs,
  company_created: boolean,
  note_created: boolean
): ToolText {
  const mapped = entity ? mapEntityToContact(entity) : {};
  const response: Record<string, any> = {
    contact: {
      id: entity?.id,
      first_name: mapped.first_name || args.first_name,
      last_name: mapped.last_name || args.last_name,
      company: args.company || mapped.company || null,
      job_title: mapped.job_title || args.job_title || null,
      tags: args.tags || mapped.tags || [],
      emails: args.emails || mapped.emails || [],
      phones: args.phones || mapped.phones || [],
    },
    company_created,
    note_created,
  };

  return textResponse(response);
}

export function registerAddContact(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
): void {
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
        const denied = await checkGate(gate, 'write');
        if (denied) return denied;

        const { duplicate_handling = 'check' } = args;
        const contact_data = buildContactData(args);

        if (duplicate_handling === 'check') {
          const blocked = await checkForDuplicates(services, contact_data);
          if (blocked) return blocked;
        }

        const result = await persistContact(services, contact_data);
        if (!result.success || !result.data?.contact) {
          return errorResponse(
            `Error creating contact: ${result.error || 'Unknown error'}`
          );
        }

        const { entity, company_created, note_created } =
          await processPostCreation(services, result, args);

        return buildSuccessResponse(
          entity,
          args,
          company_created,
          note_created
        );
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to create contact'}`
        );
      }
    }
  );
}
