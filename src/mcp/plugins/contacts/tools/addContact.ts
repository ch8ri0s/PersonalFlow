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
 *
 * Story 72.5 (D3): a call that collides with a private record writes nothing
 * and gets the generic failure text — the same text every genuine failure of
 * this tool returns (duplicate check, create, throw): a `check` whose
 * duplicates include an out-of-scope contact, or a `company` with the key of
 * a hidden Company (both modes). `create_anyway` still skips the duplicate
 * check (D6), so no private record is read.
 */

import { ADD_CONTACT, type AgentToolArgs } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
  AgentToolResult,
} from '../../../catalog/handlerTypes';
import type { ContactCreationWorkflowOptions } from '../../../../services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';
import { HANDLER_FAILED_MESSAGE } from '../../../../shared/agentSurface/agentSurfaceTypes';
import {
  errorResponse,
  mapEntityToContact,
} from '../../../utils';
import {
  applied,
  refused,
  writeResultResponse,
} from '../../../catalog/writeResults';

type ContactData = ContactCreationWorkflowOptions['contact_data'];

type AddContactArgs = AgentToolArgs<typeof ADD_CONTACT>;
type ToolText = AgentToolResult;
type ToolError = ReturnType<typeof errorResponse>;
type CreateResult = Awaited<
  ReturnType<AgentHandlerServices['contactWorkflowService']['createContact']>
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

/**
 * The one answer for every failure of this tool, collisions included (D3).
 * A genuine failure logs its cause to stderr by name only (never the text,
 * which can carry contact data); a collision passes no cause.
 */
function addContactFailure(cause?: unknown): ToolError {
  if (cause !== undefined) {
    const name =
      cause instanceof Error ? cause.name : `service error (${typeof cause})`;
    // eslint-disable-next-line no-console -- stderr: stdout is the MCP transport
    console.error(`[agent] add-contact failed: ${name}`);
  }
  return errorResponse(HANDLER_FAILED_MESSAGE);
}

/**
 * Handle the duplicate-found response from ContactWorkflowService. D3: when
 * a duplicate is out of scope, the generic failure; otherwise the in-scope
 * duplicates, re-read through the scope (D2 company rule).
 */
async function handleDuplicateResponse(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  result: CreateResult
): Promise<ToolText | ToolError> {
  const ids = (result.data?.duplicates_found ?? []).map((entity) => entity.id);
  const visible = await services.agentReadService.getEntities(scope, ids);
  if (visible.length !== new Set(ids).size) return addContactFailure();
  const dupes = visible.map((entity) => mapEntityToContact(entity));

  return writeResultResponse(
    refused('already_contact', {
      duplicates_found: dupes,
      message:
        'Potential duplicates found. Use duplicate_handling: "create_anyway" to create regardless, or update the existing contact instead.',
    })
  );
}

/**
 * Dry-run the workflow. Returns a tool response when the check itself
 * fails or when matches must be shown to the caller; otherwise null so
 * the caller can create.
 */
async function checkForDuplicates(
  services: AgentHandlerServices,
  scope: AgentReadScope,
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
    return addContactFailure(checkResult.error ?? null);
  }

  if ((checkResult.data?.duplicates_found?.length ?? 0) > 0) {
    return handleDuplicateResponse(services, scope, checkResult);
  }

  return null;
}

async function persistContact(
  services: AgentHandlerServices,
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
  services: AgentHandlerServices,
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
  services: AgentHandlerServices,
  result: CreateResult,
  args: AddContactArgs
): Promise<{ entity: any; company_created: boolean; note_created: boolean }> {
  const entity = result.data?.contact;
  let note_created = false;
  const company_created = !!(
    args.company &&
    (result.data as { company_created?: unknown } | undefined)?.company_created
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

  return writeResultResponse(applied(response));
}

export function createAddContactHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof ADD_CONTACT> {
  return async (args, { scope }) => {
    try {
      const { duplicate_handling = 'check' } = args;
      const contact_data = buildContactData(args);

      // D3: a company that resolves to a hidden Company writes nothing.
      if (
        args.company &&
        services.agentReadService.findCompanyCollision(scope, args.company)
      ) {
        return addContactFailure();
      }

      if (duplicate_handling === 'check') {
        const blocked = await checkForDuplicates(services, scope, contact_data);
        if (blocked) return blocked;
      }

      const result = await persistContact(services, contact_data);
      if (!result.success || !result.data?.contact) {
        return addContactFailure(result.error ?? null);
      }

      const { entity, company_created, note_created } =
        await processPostCreation(services, result, args);

      return buildSuccessResponse(entity, args, company_created, note_created);
    } catch (error) {
      return addContactFailure(error);
    }
  };
}
