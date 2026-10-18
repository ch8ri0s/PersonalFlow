// SPDX-License-Identifier: EUPL-1.2
/**
 * update-contact tool — Update any contact fields (partial update).
 * Story 32.2
 *
 * Emails, phones, company, and tags are live graph edges
 * (`has_email` / `has_phone` / `works_at` / `tagged_with`), not
 * `entity.properties`. Writing them through `updateEntity` reported
 * success while the live CRM (hydration, tag filters, company panel)
 * kept the old edges. This tool now goes through
 * `ContactWorkflowService.updateContact` the same way the app does,
 * then mirrors `contact:changeCompany` / `contact:updateTags` for
 * company and tags.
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
import { TagNormalizationService } from '../../../../services/kg/workflows/TagNormalizationService';
import type { Entity } from '../../../../services/kg/EntityService.types';

const inputSchema = {
  id: z.string().describe('Contact entity ID to update'),
  first_name: z.string().optional().describe('Updated first name'),
  last_name: z.string().optional().describe('Updated last name'),
  emails: z.array(z.string()).optional().describe('Replace all emails'),
  phones: z.array(z.string()).optional().describe('Replace all phones'),
  company: z
    .string()
    .optional()
    .describe(
      'Change company — finds or creates the Company and rotates works_at (same path as the app)'
    ),
  job_title: z.string().optional().describe('Updated job title'),
  tags: z
    .array(z.string())
    .optional()
    .describe(
      'Replace all tags — dual-writes properties.tags and tagged_with relations'
    ),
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

/**
 * Employer lives on `works_at`, which hydration overlays onto
 * `properties.company`. A properties-only write reports success while the
 * profile still shows the previous company.
 */
async function applyCompanyChange(
  services: ServiceContainer,
  contact: Entity,
  companyName: string
): Promise<string | null> {
  const name = companyName.trim();
  if (!name) return null;

  const company =
    await services.contactRelationService.findOrCreateCompany(name);
  if (!company) {
    return 'Failed to find or create company';
  }

  const relation = await services.contactRelationService.createWorksAtRelation(
    contact,
    company,
    { isCurrent: true }
  );
  if (!relation) {
    return 'Failed to create employment relationship';
  }
  return null;
}

/**
 * Tags are dual-written: `properties.tags` (already in contact_data) plus
 * `tagged_with` edges. The list/graph filters read the edges.
 */
async function applyTagRelations(
  services: ServiceContainer,
  contactId: string
): Promise<string | null> {
  try {
    const tagNorm = new TagNormalizationService(
      services.db,
      services.entityService,
      services.relationshipService
    );
    await tagNorm.normalizeEntityTags(contactId);
    return null;
  } catch (error) {
    return error instanceof Error
      ? error.message
      : 'Failed to sync tagged_with relations';
  }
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

        const contact = result.data.contact as Entity;
        if (scalars.company !== undefined) {
          const companyError = await applyCompanyChange(
            services,
            contact,
            scalars.company
          );
          if (companyError) {
            return errorResponse(`Error updating company: ${companyError}`);
          }
        }
        if (scalars.tags !== undefined) {
          const tagError = await applyTagRelations(services, id);
          if (tagError) {
            return errorResponse(`Error updating tags: ${tagError}`);
          }
        }

        return buildUpdateResponse(contact, {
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
