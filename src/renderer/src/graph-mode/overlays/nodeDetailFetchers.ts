// SPDX-License-Identifier: EUPL-1.2
/**
 * nodeDetailFetchers — the relation lookups behind `NodeDetailOverlay`: the
 * member contacts of a Company / Tag card, and the owning contact of an
 * Email / Phone (DW-244). Split out of the overlay for the 400-line cap.
 */

import { kgRelationClient, kgEntityClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import {
  isOwnedIdentifierType,
  ownerRelationFor,
} from '../../hooks/domain/graphOwnerContact';
import type { ContactSummary } from './NodeDetailMemberList';

interface EntityBatchRow {
  id: string;
  // kg:entity:getBatch returns hydrated flat contacts (firstName at top
  // level); tolerate a raw-row properties bag as fallback.
  firstName?: string;
  lastName?: string;
  properties?: {
    first_name?: string;
    last_name?: string;
    firstName?: string;
    lastName?: string;
  };
}

function toContactSummary(row: EntityBatchRow): ContactSummary {
  return {
    id: row.id,
    firstName:
      row.firstName ?? row.properties?.first_name ?? row.properties?.firstName,
    lastName:
      row.lastName ?? row.properties?.last_name ?? row.properties?.lastName,
  };
}

/**
 * Fetch the contacts pointing at an entity: employees for a company
 * (works_at), tagged contacts for a tag (tagged_with) — both relations are
 * stored Contact → entity.
 */
export async function fetchRelatedContacts(
  targetId: string,
  relationType: 'works_at' | 'tagged_with'
): Promise<ContactSummary[]> {
  try {
    const relsResult = await kgRelationClient.query({
      to_entity_id: targetId,
      relation_type: relationType,
      limit: 50,
    });
    if (
      !relsResult?.success ||
      !Array.isArray(relsResult.data) ||
      relsResult.data.length === 0
    ) {
      return [];
    }
    // The invoke client deep-camelCases response rows, so the wire key may
    // arrive as either from_entity_id or fromEntityId.
    const contactIds: string[] = relsResult.data
      .map((r) => {
        const row = r as unknown as Record<string, unknown>;
        return (row.from_entity_id ?? row.fromEntityId) as string;
      })
      .filter(Boolean);
    if (contactIds.length === 0) return [];
    const batchResult = await kgEntityClient.getBatch({ ids: contactIds });
    if (batchResult?.success && Array.isArray(batchResult.data)) {
      return (batchResult.data as EntityBatchRow[]).map(toContactSummary);
    }
    return [];
  } catch (relError) {
    logger.warn('Failed to fetch related contacts', { relError });
    return [];
  }
}

/**
 * The contact owning an Email / Phone entity (DW-244): the source of its
 * `has_email` / `has_phone` relation. `null` when there is none — "Open in
 * Classic" is then not offered, since an identifier id is not a contact id.
 */
export async function fetchOwnerContactId(
  entityId: string,
  entityType: string
): Promise<string | null> {
  const relationType = ownerRelationFor(entityType);
  if (relationType === null) return null;
  try {
    const result = await kgRelationClient.query({
      to_entity_id: entityId,
      relation_type: relationType,
      limit: 1,
    });
    if (!result?.success || !Array.isArray(result.data)) return null;
    const row = result.data[0] as unknown as
      Record<string, unknown> | undefined;
    // Rows may arrive deep-camelCased (see `fetchRelatedContacts`).
    const ownerId = row?.from_entity_id ?? row?.fromEntityId;
    return typeof ownerId === 'string' && ownerId !== '' ? ownerId : null;
  } catch (error) {
    logger.warn('Failed to resolve owning contact', { error });
    return null;
  }
}

/** What a detail card loads beyond the entity itself. */
export interface CardExtras {
  /** Member contacts of a Company (works_at) or Tag (tagged_with) card. */
  members: ContactSummary[];
  /** Owning contact of an Email / Phone card (DW-244). */
  ownerContactId: string | null;
}

/** Load the type-specific extras of a detail card for `entityType`. */
export async function fetchCardExtras(
  entityId: string,
  entityType: string
): Promise<CardExtras> {
  const type = entityType.toLowerCase();
  if (type === 'company' || type === 'tag') {
    const relation = type === 'company' ? 'works_at' : 'tagged_with';
    return {
      members: await fetchRelatedContacts(entityId, relation),
      ownerContactId: null,
    };
  }
  if (isOwnedIdentifierType(entityType)) {
    return {
      members: [],
      ownerContactId: await fetchOwnerContactId(entityId, entityType),
    };
  }
  return { members: [], ownerContactId: null };
}
