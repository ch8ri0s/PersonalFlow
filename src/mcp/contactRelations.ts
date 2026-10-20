// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared KG relation helpers for MCP contact tools.
 *
 * Emails/phones live on `has_email` / `has_phone` targets, and attribute
 * links (those plus tags/settings) are not social connections. get-contact,
 * update-contact, and get-network all need the same split.
 */

import type { AgentSurfaceServices } from './types';

/** Relations that attach an attribute to a contact rather than connect it. */
const ATTRIBUTE_RELATIONS = new Set([
  'tagged_with',
  'categorized_as',
  'configured_for',
  'prefers',
]);

export function isNetworkRelation(rel: { relation_type?: string }): boolean {
  const type = String(rel.relation_type ?? '');
  return !type.startsWith('has_') && !ATTRIBUTE_RELATIONS.has(type);
}

/** Address/number on an Email or Phone entity. */
export function contactMethodValue(
  entity: { name?: string; properties?: Record<string, unknown> } | undefined,
  relationType: string
): string | null {
  const props = entity?.properties || {};
  let raw: unknown;
  if (relationType === 'has_email') {
    raw = props.address ?? entity?.name;
  } else if (relationType === 'has_phone') {
    raw = props.number ?? entity?.name;
  }
  return typeof raw === 'string' && raw ? raw : null;
}

export async function loadEntitiesById(
  services: Pick<AgentSurfaceServices, 'entityService'>,
  ids: string[]
): Promise<
  Map<
    string,
    { id: string; name?: string; properties?: Record<string, unknown> }
  >
> {
  if (ids.length === 0) return new Map();
  const loaded = await services.entityService.getEntitiesByIds(ids);
  return new Map(
    (loaded.success && loaded.data ? loaded.data : []).map((item) => [
      item.id,
      {
        id: item.id,
        // Entity fields use null; callers treat missing as undefined.
        name: item.name ?? undefined,
        properties: item.properties ?? undefined,
      },
    ])
  );
}

export interface ContactMethodRow {
  id: string;
  value: string;
}

/** Split already-loaded relations into email/phone address lists. */
export function methodValuesFromRelations(
  relations: Array<{
    relation_type?: string;
    from_entity_id?: string;
    to_entity_id: string;
  }>,
  contactId: string,
  byId: Map<
    string,
    { id: string; name?: string; properties?: Record<string, unknown> }
  >
): { emails: string[]; phones: string[] } {
  const emails: string[] = [];
  const phones: string[] = [];
  for (const rel of relations) {
    if (rel.from_entity_id !== contactId) continue;
    const value = contactMethodValue(
      byId.get(rel.to_entity_id),
      rel.relation_type ?? ''
    );
    if (!value) continue;
    if (rel.relation_type === 'has_email') emails.push(value);
    else if (rel.relation_type === 'has_phone') phones.push(value);
  }
  return { emails, phones };
}

export async function loadOutgoingMethods(
  services: Pick<AgentSurfaceServices, 'entityService' | 'relationshipService'>,
  contactId: string,
  relationType: 'has_email' | 'has_phone'
): Promise<ContactMethodRow[]> {
  const rels = await services.relationshipService.queryRelations({
    from_entity_id: contactId,
    relation_type: relationType,
  });
  if (!rels.success || !rels.data || rels.data.length === 0) return [];

  const byId = await loadEntitiesById(
    services,
    rels.data.map((rel) => rel.to_entity_id)
  );
  const rows: ContactMethodRow[] = [];
  for (const rel of rels.data) {
    const value = contactMethodValue(byId.get(rel.to_entity_id), relationType);
    if (value) rows.push({ id: rel.to_entity_id, value });
  }
  return rows;
}
