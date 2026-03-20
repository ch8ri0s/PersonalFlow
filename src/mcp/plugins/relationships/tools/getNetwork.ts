// SPDX-License-Identifier: EUPL-1.2
/**
 * get-network tool — Show a contact's connections (degree 1-2).
 * Story 30.3
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

const inputSchema = {
  contact_id: z.string().describe('Contact entity ID'),
  depth: z
    .enum(['1', '2'])
    .optional()
    .describe('Network depth: 1 (direct) or 2 (friends-of-friends). Default: 1'),
};

/** Resolve contact info for an entity ID. */
async function resolveContactInfo(
  services: ServiceContainer,
  entity_id: string
): Promise<Record<string, any>> {
  try {
    const res = await (services.entityService as any).getEntity(entity_id);
    if (res.success && res.data) {
      const p = res.data.properties || {};
      return {
        id: entity_id,
        first_name: p.first_name || '',
        last_name: p.last_name || '',
        company: p.company || null,
      };
    }
  } catch {
    // Name resolution failure is non-fatal
  }
  return { id: entity_id };
}

/** Extract the "other" entity ID from a relation given one side. */
function getOtherId(rel: any, source_id: string): string {
  return rel.from_entity_id === source_id ? rel.to_entity_id : rel.from_entity_id;
}

/** Process relations at a given depth, adding new connections. */
async function processRelations(
  services: ServiceContainer,
  relations: any[],
  source_id: string,
  seen_ids: Set<string>,
  degree: number
): Promise<any[]> {
  const connections: any[] = [];

  for (const rel of relations) {
    const other_id = getOtherId(rel, source_id);
    if (seen_ids.has(other_id)) continue;
    seen_ids.add(other_id);

    const contact_info = await resolveContactInfo(services, other_id);

    connections.push({
      contact: contact_info,
      relationship: {
        type: rel.relation_type,
        context: rel.properties?.context || null,
      },
      degree,
    });
  }

  return connections;
}

/** Fetch degree-2 connections for all degree-1 contacts. */
async function fetchDegree2Connections(
  services: ServiceContainer,
  degree1_ids: string[],
  seen_ids: Set<string>
): Promise<any[]> {
  const connections: any[] = [];

  for (const d1_id of degree1_ids) {
    try {
      const d2_rel_result = await (services.relationshipService as any).getRelations(d1_id);
      if (!d2_rel_result.success || !d2_rel_result.data) continue;

      const new_connections = await processRelations(
        services,
        d2_rel_result.data,
        d1_id,
        seen_ids,
        2
      );
      connections.push(...new_connections);
    } catch {
      // D2 fetch failure for one contact is non-fatal
    }
  }

  return connections;
}

export function registerGetNetwork(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'get-network',
    {
      title: 'Get Network',
      description:
        'Show who a PersonalFLOW contact knows — direct connections (depth 1) or extended network (depth 2).',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { contact_id, depth = '1' } = args;
        const max_depth = parseInt(depth, 10);

        // Get the center contact
        const entityResult = await (services.entityService as any).getEntity(contact_id);
        if (!entityResult.success || !entityResult.data) {
          return {
            content: [
              {
                type: 'text' as const,
                text: `Contact not found: ${contact_id}`,
              },
            ],
            isError: true,
          };
        }

        const center_props = entityResult.data.properties || {};
        const seen_ids = new Set<string>([contact_id]);

        // Get degree-1 connections
        const rel_result = await (services.relationshipService as any).getRelations(contact_id);
        const degree1_relations = rel_result.success && rel_result.data ? rel_result.data : [];

        const connections = await processRelations(
          services,
          degree1_relations,
          contact_id,
          seen_ids,
          1
        );

        // Get degree-2 connections if requested
        if (max_depth >= 2) {
          const degree1_ids = [...seen_ids].filter((id) => id !== contact_id);
          const degree2_connections = await fetchDegree2Connections(services, degree1_ids, seen_ids);
          connections.push(...degree2_connections);
        }

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                {
                  center: {
                    id: contact_id,
                    first_name: center_props.first_name || '',
                    last_name: center_props.last_name || '',
                  },
                  connections,
                  total: connections.length,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${error.message || 'Failed to get network'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
