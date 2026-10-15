// SPDX-License-Identifier: EUPL-1.2
/**
 * update-contact tool — Update any contact fields (partial update).
 * Story 32.2
 *
 * Emails and phones are `has_email` / `has_phone` relations, not
 * `entity.properties`. Writing them through `updateEntity` reported
 * success while the live CRM (hydration, dedup keys, Gmail matching)
 * kept the old methods. This tool now goes through
 * `ContactWorkflowService.updateContact` the same way the app does.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { checkGate } from '../../../consent';
import type { ToolGate } from '../../../consent';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
} from '../../../utils';
import { normalizePhoneToE164 } from '../../../../services/kg/contacts/phoneNumberUtils';
import type { ContactUpdateOptions } from '../../../../services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types';
import {
  loadOutgoingMethods,
  type ContactMethodRow,
} from '../../../contactRelations';

const inputSchema = {
  id: z.string().describe('Contact entity ID to update'),
  first_name: z.string().optional().describe('Updated first name'),
  last_name: z.string().optional().describe('Updated last name'),
  emails: z.array(z.string()).optional().describe('Replace all emails'),
  phones: z.array(z.string()).optional().describe('Replace all phones'),
  company: z
    .string()
    .optional()
    .describe('Change company (stored on the contact; works_at is app-owned)'),
  job_title: z.string().optional().describe('Updated job title'),
  tags: z.array(z.string()).optional().describe('Replace all tags'),
  linkedin_url: z.string().optional().describe('Updated LinkedIn URL'),
};

type UpdateArgs = z.infer<z.ZodObject<typeof inputSchema>>;

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function normalizePhone(value: string): string {
  return normalizePhoneToE164(value)?.e164 ?? value.trim();
}

/** Scalar fields that live on the contact entity itself. */
function buildContactData(
  updates: Omit<UpdateArgs, 'id' | 'emails' | 'phones'>
): Record<string, any> | undefined {
  const contact_data: Record<string, any> = {};
  if (updates.first_name !== undefined)
    contact_data.first_name = updates.first_name;
  if (updates.last_name !== undefined)
    contact_data.last_name = updates.last_name;
  if (updates.job_title !== undefined)
    contact_data.job_title = updates.job_title;
  if (updates.linkedin_url !== undefined)
    contact_data.linkedin_url = updates.linkedin_url;
  if (updates.company !== undefined) contact_data.company = updates.company;
  if (updates.tags !== undefined) contact_data.tags = updates.tags;
  return Object.keys(contact_data).length > 0 ? contact_data : undefined;
}

function diffMethods(
  existing: ContactMethodRow[],
  wanted: string[],
  normalize: (value: string) => string
): { add: string[]; remove: string[] } {
  const wantedNorm = new Set(wanted.map(normalize).filter(Boolean));
  const existingNorm = new Set(existing.map((row) => normalize(row.value)));
  return {
    add: wanted.filter((value) => !existingNorm.has(normalize(value))),
    remove: existing
      .filter((row) => !wantedNorm.has(normalize(row.value)))
      .map((row) => row.id),
  };
}

type MethodOps = Pick<
  ContactUpdateOptions,
  'add_emails' | 'remove_emails' | 'add_phones' | 'remove_phones'
>;

async function applyMethodReplace(opts: {
  services: ServiceContainer;
  contactId: string;
  relationType: 'has_email' | 'has_phone';
  wanted: string[];
  normalize: (value: string) => string;
  ops: MethodOps;
}): Promise<void> {
  const existing = await loadOutgoingMethods(
    opts.services,
    opts.contactId,
    opts.relationType
  );
  const { add, remove } = diffMethods(existing, opts.wanted, opts.normalize);
  const replacingAll = existing.length === remove.length;
  const asEmail = opts.relationType === 'has_email';
  if (add.length > 0) {
    // Build email/phone arrays separately so the union from a conditional
    // spread does not poison both assignment sites.
    if (asEmail) {
      opts.ops.add_emails = add.map((address, i) => ({
        address,
        type: 'other' as const,
        is_primary: i === 0 && replacingAll,
      }));
    } else {
      opts.ops.add_phones = add.map((number, i) => ({
        number,
        type: 'other' as const,
        is_primary: i === 0 && replacingAll,
      }));
    }
  }
  if (remove.length > 0) {
    if (asEmail) opts.ops.remove_emails = remove;
    else opts.ops.remove_phones = remove;
  }
}

async function buildMethodOps(
  services: ServiceContainer,
  contactId: string,
  emails: string[] | undefined,
  phones: string[] | undefined
): Promise<MethodOps> {
  const ops: MethodOps = {};
  // Emails first, then phones: both mutate the same `ops` in a fixed order, so
  // these stay sequential (not Promise.all) and unrolled (not a loop).
  if (emails !== undefined) {
    await applyMethodReplace({
      services,
      contactId,
      relationType: 'has_email',
      wanted: emails,
      normalize: normalizeEmail,
      ops,
    });
  }
  if (phones !== undefined) {
    await applyMethodReplace({
      services,
      contactId,
      relationType: 'has_phone',
      wanted: phones,
      normalize: normalizePhone,
      ops,
    });
  }
  return ops;
}

function buildUpdateResponse(
  entity: any,
  updates: Omit<UpdateArgs, 'id'>
): ReturnType<typeof textResponse> {
  const contact = mapEntityToContact(entity, { phones: true });
  if (updates.emails !== undefined) contact.emails = updates.emails;
  if (updates.phones !== undefined) contact.phones = updates.phones;
  return textResponse({ contact });
}

export function registerUpdateContact(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
): void {
  server.registerTool(
    'update-contact',
    {
      title: 'Update Contact',
      description:
        'Update one or more fields on an existing PersonalFLOW contact.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const denied = await checkGate(gate, 'write');
        if (denied) return denied;

        const { id, emails, phones, ...scalars } = args;
        const contact_data = buildContactData(scalars);
        const methodOps = await buildMethodOps(services, id, emails, phones);

        const result = await services.contactWorkflowService.updateContact(id, {
          ...(contact_data ? { contact_data } : {}),
          ...methodOps,
        });

        if (!result.success || !result.data?.contact) {
          return errorResponse(
            `Error updating contact: ${result.error || 'Not found'}`
          );
        }

        return buildUpdateResponse(result.data.contact, {
          emails,
          phones,
          ...scalars,
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to update contact'}`
        );
      }
    }
  );
}
