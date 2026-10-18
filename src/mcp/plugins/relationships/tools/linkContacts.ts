// SPDX-License-Identifier: EUPL-1.2
/**
 * link-contacts tool — Create a typed relationship between two contacts.
 * Story 32.3
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { checkGate } from '../../../consent';
import type { ToolGate } from '../../../consent';
import { textResponse, errorResponse } from '../../../utils';

const RELATION_TYPES = [
  'knows',
  'colleague_of',
  'classmate_of',
  'neighbor_of',
  'family_of',
  'referred_by',
  'met_at',
  'works_at',
  'formerly_at',
  'mentored_by',
  'reports_to',
  'introduced_by',
] as const;

const inputSchema = {
  from_id: z.string().describe('Source contact entity ID'),
  to_id: z.string().describe('Target contact entity ID'),
  type: z.enum(RELATION_TYPES).describe('Relationship type'),
  context: z
    .string()
    .optional()
    .describe('Context for the relationship (e.g., "Met at Web Summit 2025")'),
};

/** Load a Contact entity, or null when missing / not a Contact. */
async function loadContact(
  services: ServiceContainer,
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

export function registerLinkContacts(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate
): void {
  server.registerTool(
    'link-contacts',
    {
      title: 'Link Contacts',
      description:
        'Create a typed relationship between two PersonalFLOW contacts with optional context.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const denied = await checkGate(gate, 'write');
        if (denied) return denied;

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
        const result = await (
          services.relationshipService as any
        ).createRelation({
          from: from_id,
          to: to_id,
          type,
          properties: context ? { context } : {},
        });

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
    }
  );
}
