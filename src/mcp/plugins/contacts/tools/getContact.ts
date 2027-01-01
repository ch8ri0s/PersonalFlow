// SPDX-License-Identifier: EUPL-1.2
/**
 * get-contact tool — Full profile view of a single contact.
 * Story 32.2
 *
 * Emails, phones, and social ties live on relations (`has_email`,
 * `has_phone`, `knows`, …), not on `entity.properties`. The previous
 * implementation called `relationshipService.getRelations`, which does
 * not exist; the throw was swallowed, so every profile came back with
 * empty relationships and empty emails.
 *
 * Story 72.5: every read goes through `agentReadService` with the call's
 * scope, so relations to hidden entities, their notes and their contact
 * methods are absent, and `stats` count only what is shown.
 *
 * Story 95.3: `known_personally` is true when the user marked the contact
 * "I know them".
 */

import { GET_CONTACT } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
  recordNotFoundResponse,
} from '../../../utils';
import {
  isNetworkRelation,
  methodValuesFromRelations,
} from '../../../contactRelations';

type Reads = AgentHandlerServices['agentReadService'];

/** Map a single network relation to a simplified relationship object. */
function mapRelation(
  byId: Map<string, any>,
  rel: any,
  contact_id: string
): Record<string, any> {
  const is_outgoing = rel.from_entity_id === contact_id;
  const other_id = is_outgoing ? rel.to_entity_id : rel.from_entity_id;
  const other_entity = byId.get(other_id) ?? null;
  const props = other_entity?.properties || {};

  return {
    type: rel.relation_type,
    direction: is_outgoing ? 'outgoing' : 'incoming',
    contact: {
      id: other_id,
      // Story 72.4: lets the envelope declare the ref's type.
      type: other_entity?.type ?? null,
      first_name: props.first_name || '',
      last_name: props.last_name || '',
      name: other_entity?.name || props.name || null,
    },
    context: rel.properties?.context || null,
  };
}

/** Every current in-scope relation of a contact. Empty on failure. */
async function fetchRelations(
  reads: Reads,
  scope: AgentReadScope,
  id: string
): Promise<any[]> {
  try {
    const relResult = await reads.getEntityRelations(scope, id, 'both');
    if (!relResult.success || !relResult.data) return [];
    return relResult.data;
  } catch {
    return [];
  }
}

/**
 * Read emails/phones from `has_email` / `has_phone` targets. Falls back to
 * `properties.emails` / `properties.phones` only when no method relations
 * exist (legacy rows and unit-test fixtures).
 */
function hydrateContactMethods(
  byId: Map<string, any>,
  contact_id: string,
  relations: any[],
  entity: any
): { emails: string[]; phones: string[] } {
  const fromProps = mapEntityToContact(entity, { phones: true });
  const methodRels = relations.filter(
    (rel) =>
      (rel.relation_type === 'has_email' ||
        rel.relation_type === 'has_phone') &&
      rel.from_entity_id === contact_id
  );
  if (methodRels.length === 0) {
    return {
      emails: fromProps.emails || [],
      phones: fromProps.phones || [],
    };
  }
  return methodValuesFromRelations(methodRels, contact_id, byId);
}

/** Notes content for a contact, through its in-scope `has_note` relations. */
async function fetchNotes(
  reads: Reads,
  scope: AgentReadScope,
  id: string,
  relations: any[]
): Promise<{ notes: string; noteCount: number }> {
  try {
    const noteIds = relations
      .filter((r) => r.relation_type === 'has_note' && r.from_entity_id === id)
      .map((r) => r.to_entity_id);
    if (noteIds.length === 0) return { notes: '', noteCount: 0 };

    const noteEntities = await reads.getEntities(scope, noteIds);
    const noteContents = (
      await Promise.all(
        noteEntities.map((note) => reads.readNoteContent(scope, note))
      )
    ).filter((c): c is string => c != null);

    return {
      notes: noteContents.filter(Boolean).join('\n\n---\n\n'),
      noteCount: noteEntities.length,
    };
  } catch {
    return { notes: '', noteCount: 0 };
  }
}

/** Whether the user marked this contact "I know them". False on failure. */
async function fetchKnownPersonally(
  reads: Reads,
  scope: AgentReadScope,
  id: string
): Promise<boolean> {
  try {
    return await reads.isKnownPersonally(scope, id);
  } catch {
    return false;
  }
}

export function createGetContactHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof GET_CONTACT> {
  const reads = services.agentReadService;
  return async (args, { scope }) => {
    try {
      const { id } = args;

      const entity = await reads.getEntity(scope, id);
      if (!entity) {
        return recordNotFoundResponse(id);
      }

      const relations = await fetchRelations(reads, scope, id);
      const networkRels = relations.filter(isNetworkRelation);
      const neighbourIds = [
        ...new Set(
          relations.map((rel) =>
            rel.from_entity_id === id ? rel.to_entity_id : rel.from_entity_id
          )
        ),
      ];
      const byId = new Map<string, any>(
        (await reads.getEntities(scope, neighbourIds)).map((e) => [e.id, e])
      );
      const relationships = networkRels.map((rel) =>
        mapRelation(byId, rel, id)
      );
      const methods = hydrateContactMethods(byId, id, relations, entity);
      const { notes, noteCount } = await fetchNotes(
        reads,
        scope,
        id,
        relations
      );

      const contact = mapEntityToContact(entity, {
        phones: true,
        linkedin: true,
        created_at: true,
      });
      contact.emails = methods.emails;
      contact.phones = methods.phones;
      // Story 95.3: "I know them", read as a flag — the User → contact
      // `knows` row itself is never in `relationships` (User is hidden).
      const known_personally = await fetchKnownPersonally(reads, scope, id);

      return textResponse({
        contact,
        known_personally,
        relationships,
        notes,
        stats: {
          total_relationships: relationships.length,
          total_notes: noteCount,
        },
      });
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Failed to get contact'}`
      );
    }
  };
}
