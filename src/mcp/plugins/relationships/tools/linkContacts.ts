// SPDX-License-Identifier: EUPL-1.2
/**
 * link-contacts tool — Create a typed relationship between two contacts.
 * Story 32.3
 */

import { LINK_CONTACTS } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { textResponse, errorResponse } from '../../../utils';

/** Load a Contact entity, or null when missing / not a Contact. */
async function loadContact(
  services: AgentHandlerServices,
  entity_id: string
): Promise<{ id: string; name: string } | null> {
  try {
    const res = await (services.entityService as any).getEntity(entity_id);
    if (!res.success || res.data?.type !== 'Contact') return null;
    const p = res.data.properties || {};
    const name = `${p.first_name || ''} ${p.last_name || ''}`.trim();
    return { id: entity_id, name: name || entity_id };
  } catch {
    return null;
  }
}

/** Build the success response for a newly created relation. */
function buildLinkResponse(opts: {
  relation: any;
  from_id: string;
  to_id: string;
  from_name: string;
  to_name: string;
  rel_type: string;
  context?: string;
}): ReturnType<typeof textResponse> {
  return textResponse({
    relation: {
      id: opts.relation.id,
      type: opts.rel_type,
      from: { id: opts.from_id, name: opts.from_name },
      to: { id: opts.to_id, name: opts.to_name },
      context: opts.context || null,
    },
  });
}

export function createLinkContactsHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof LINK_CONTACTS> {
  return async (args) => {
    try {
      const { from_id, to_id, type, context } = args;

      const [fromContact, toContact] = await Promise.all([
        loadContact(services, from_id),
        loadContact(services, to_id),
      ]);
      if (!fromContact) {
        return errorResponse(`Contact not found: ${from_id}`);
      }
      if (!toContact) {
        return errorResponse(`Contact not found: ${to_id}`);
      }

      // RelationshipCRUDService.createRelation reads `from` / `to` / `type`
      // (CreateRelationOptions). Passing from_entity_id / to_entity_id /
      // relation_type left those fields undefined, so every call failed
      // the entity-existence check with "from_entity_id undefined".
      const result = await (services.relationshipService as any).createRelation(
        {
          from: from_id,
          to: to_id,
          type,
          properties: context ? { context } : {},
        }
      );

      if (!result.success || !result.data) {
        return errorResponse(
          `Error creating relation: ${result.error || 'Failed'}`
        );
      }

      const from_name = fromContact.name;
      const to_name = toContact.name;

      return buildLinkResponse({
        relation: result.data,
        from_id,
        to_id,
        from_name,
        to_name,
        rel_type: type,
        context,
      });
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Failed to link contacts'}`
      );
    }
  };
}
