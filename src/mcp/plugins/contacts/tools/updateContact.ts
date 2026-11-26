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
 *
 * Story 72.5: existing contact methods are read through the agent scope,
 * and a `company` with the key of a hidden Company (D3) is refused before
 * any write with the existing company-failure text.
 */

import { UPDATE_CONTACT, type AgentToolArgs } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
  AgentToolResult,
} from '../../../catalog/handlerTypes';
import {
  errorResponse,
  mapEntityToContact,
} from '../../../utils';
import { applied, writeResultResponse } from '../../../catalog/writeResults';
import { normalizePhoneToE164 } from '../../../../services/kg/contacts/phoneNumberUtils';
import type { ContactUpdateOptions } from '../../../../services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types';
import {
  contactMethodValue,
  type ContactMethodRow,
} from '../../../contactRelations';
import type { Entity } from '../../../../services/kg/EntityService.types';
import {
  AGENT_COMPANY_PROPERTY_KEYS,
  type AgentReadScope,
} from '../../../../types/kg/agentReadScope';

/** The existing text of the company failure, reused for a D3 collision. */
export const COMPANY_FAILURE_MESSAGE =
  'Error updating company: Failed to find or create company';

/**
 * D3: a non-blank `company` that collides with a private record — it has the
 * key of a hidden Company, or the contact's own company is hidden.
 */
async function collidesWithHiddenCompany(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  contactId: string,
  company: string | undefined
): Promise<boolean> {
  if (!company?.trim()) return false;
  const reads = services.agentReadService;
  return (
    reads.findCompanyCollision(scope, company) ||
    (await reads.hasHiddenCompany(scope, contactId))
  );
}

/** A contact's in-scope email or phone rows (Story 72.5). */
async function loadOutgoingMethods(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  contactId: string,
  relationType: 'has_email' | 'has_phone'
): Promise<ContactMethodRow[]> {
  const reads = services.agentReadService;
  const rels = await reads.getEntityRelations(scope, contactId, 'outgoing');
  if (!rels.success || !rels.data) return [];
  const methodRels = rels.data.filter(
    (rel) => rel.relation_type === relationType
  );
  const loaded = await reads.getEntities(
    scope,
    methodRels.map((rel) => rel.to_entity_id)
  );
  const byId = new Map(
    loaded.map((e) => [
      e.id,
      {
        id: e.id,
        name: e.name ?? undefined,
        properties: e.properties ?? undefined,
      },
    ])
  );
  const rows: ContactMethodRow[] = [];
  for (const rel of methodRels) {
    const value = contactMethodValue(byId.get(rel.to_entity_id), relationType);
    if (value) rows.push({ id: rel.to_entity_id, value });
  }
  return rows;
}

type UpdateArgs = AgentToolArgs<typeof UPDATE_CONTACT>;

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
  services: AgentHandlerServices;
  scope: AgentReadScope;
  contactId: string;
  relationType: 'has_email' | 'has_phone';
  wanted: string[];
  normalize: (value: string) => string;
  ops: MethodOps;
}): Promise<void> {
  const existing = await loadOutgoingMethods(
    opts.services,
    opts.scope,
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
  services: AgentHandlerServices,
  scope: AgentReadScope,
  contactId: string,
  methods: { emails?: string[]; phones?: string[] }
): Promise<MethodOps> {
  const { emails, phones } = methods;
  const ops: MethodOps = {};
  // Emails first, then phones: both mutate the same `ops` in a fixed order, so
  // these stay sequential (not Promise.all) and unrolled (not a loop).
  if (emails !== undefined) {
    await applyMethodReplace({
      services,
      scope,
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
      scope,
      contactId,
      relationType: 'has_phone',
      wanted: phones,
      normalize: normalizePhone,
      ops,
    });
  }
  return ops;
}

/**
 * The written contact with every company key removed (D2/D8): the fallback
 * when the scoped re-read finds nothing, so no employer text is echoed.
 */
function withoutCompanyKeys(contact: Entity): Entity {
  const hiddenKeys: readonly string[] = AGENT_COMPANY_PROPERTY_KEYS;
  const properties = Object.fromEntries(
    Object.entries(contact.properties ?? {}).filter(
      ([key]) => !hiddenKeys.includes(key)
    )
  );
  return { ...contact, properties };
}

function buildUpdateResponse(
  entity: any,
  updates: Omit<UpdateArgs, 'id'>
): AgentToolResult {
  const contact = mapEntityToContact(entity, { phones: true });
  if (updates.emails !== undefined) contact.emails = updates.emails;
  if (updates.phones !== undefined) contact.phones = updates.phones;
  return writeResultResponse(applied({ contact }));
}

/**
 * Employer lives on `works_at`, which hydration overlays onto
 * `properties.company`. A properties-only write reports success while the
 * profile still shows the previous company.
 */
async function applyCompanyChange(
  services: AgentHandlerServices,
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
  services: AgentHandlerServices,
  contactId: string
): Promise<string | null> {
  try {
    await services.tagNormalizationService.normalizeEntityTags(contactId);
    return null;
  } catch (error) {
    return error instanceof Error
      ? error.message
      : 'Failed to sync tagged_with relations';
  }
}

export function createUpdateContactHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof UPDATE_CONTACT> {
  return async (args, { scope }) => {
    try {
      const { id, emails, phones, ...scalars } = args;
      // D3: checked before any write; nothing is saved on a collision —
      // a hidden target company, or a contact whose own company is hidden
      // (a new company would end that private employment).
      if (
        await collidesWithHiddenCompany(services, scope, id, scalars.company)
      ) {
        return errorResponse(COMPANY_FAILURE_MESSAGE);
      }
      const contact_data = buildContactData(scalars);
      const methodOps = await buildMethodOps(services, scope, id, {
        emails,
        phones,
      });

      const result = await services.contactWorkflowService.updateContact(id, {
        ...(contact_data ? { contact_data } : {}),
        ...methodOps,
      });

      if (!result.success || !result.data?.contact) {
        return errorResponse(
          `Error updating contact: ${result.error || 'Not found'}`
        );
      }

      const contact = result.data.contact;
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

      // D2: the response shows the contact as the scope does (a hidden
      // employer's company text is never echoed back).
      const shown =
        (await services.agentReadService.getEntity(scope, id)) ??
        withoutCompanyKeys(contact);
      return buildUpdateResponse(shown, {
        emails,
        phones,
        ...scalars,
      });
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Failed to update contact'}`
      );
    }
  };
}
