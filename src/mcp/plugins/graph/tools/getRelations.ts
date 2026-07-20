// SPDX-License-Identifier: EUPL-1.2
/**
 * get-relations tool — List an entity's relations (incoming/outgoing/both).
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { textResponse, errorResponse } from '../../../utils';

const MAX_RESULTS = 100;

const inputSchema = {
  entity_id: z.string().describe('Entity ID whose relations to list'),
  direction: z
    .enum(['incoming', 'outgoing', 'both'])
    .optional()
    .describe('Relation direction relative to the entity (default: both)'),
};

/** Map a relation row to a compact summary. */
function mapRelation(r: any): Record<string, any> {
  return {
    id: r.id,
    type: r.relation_type,
    from: r.from_entity_id,
    to: r.to_entity_id,
    properties: r.properties || {},
    is_current: r.is_current,
    valid_from: r.valid_from ?? null,
    valid_to: r.valid_to ?? null,
  };
}

export function registerGetRelations(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'get-relations',
    {
      title: 'Get Relations',
      description:
        'List the relationships of a PersonalFLOW entity (contact, company, …), optionally filtered by direction.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { entity_id, direction = 'both' } = args;

        const result = await (
          services.relationshipService as any
        ).getEntityRelations(entity_id, direction);

        if (!result.success || !result.data) {
          return errorResponse(
            `Error fetching relations: ${result.error || 'Failed'}`
          );
        }

        const relations = result.data.map(mapRelation);
        return textResponse({
          relations: relations.slice(0, MAX_RESULTS),
          total: relations.length,
          truncated: relations.length > MAX_RESULTS,
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to fetch relations'}`
        );
      }
    }
  );
}
