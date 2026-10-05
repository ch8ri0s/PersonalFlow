// SPDX-License-Identifier: EUPL-1.2
/**
 * get-network tool — Show a contact's connections (degree 1-2).
 * Story 32.3
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

const inputSchema = {
  contact_id: z.string().describe('Contact entity ID'),
  depth: z
    .number()
    .int()
    .min(1)
    .max(2)
    .optional()
    .describe(
      'Network depth: 1 (direct) or 2 (friends-of-friends). Default: 1'
    ),
};

/**
 * Resolve an entity ID to a summary. Connections are not only contacts —
 * works_at points at a Company — so the summary carries the entity type.
 */
async function resolveContactInfo(
  services: ServiceContainer,
  entity_id: string
): Promise<Record<string, any>> {
  try {
    const res = await services.entityService.getEntity(entity_id);
    if (res.success && res.data) {
      return mapEntitySummary(res.data);
    }
  } catch {
    // Name resolution failure is non-fatal
  }
  return { id: entity_id };
}

/**
 * Relations that attach an attribute to an entity rather than connect it to
 * someone: has_email, has_phone, has_note, … plus tags and settings links.
 * Following them would list a contact's own email address as a connection.
 */
const NON_NETWORK_RELATIONS = new Set([
  'tagged_with',
  'categorized_as',
  'configured_for',
  'prefers',
]);

function isNetworkRelation(rel: any): boolean {
  const type = String(rel.relation_type ?? '');
  return !type.startsWith('has_') && !NON_NETWORK_RELATIONS.has(type);
}

/** Extract the "other" entity ID from a relation given one side. */
function getOtherId(rel: any, source_id: string): string {
  return rel.from_entity_id === source_id
    ? rel.to_entity_id
    : rel.from_entity_id;
}

/** Process relations at a given depth, adding new connections. */
async function processRelations(
  services: ServiceContainer,
  relations: any[],
  source_id: string,
  seen_ids: Set<string>,
  degree: number
): Promise<any[]> {
  // Collect new IDs first
  const new_entries: { rel: any; other_id: string }[] = [];
  for (const rel of relations) {
    if (!isNetworkRelation(rel)) continue;
    const other_id = getOtherId(rel, source_id);
    if (seen_ids.has(other_id)) continue;
    seen_ids.add(other_id);
    new_entries.push({ rel, other_id });
  }

  if (new_entries.length === 0) return [];

  // Resolve all contact infos in parallel
  const contact_infos = await Promise.all(
    new_entries.map((entry) => resolveContactInfo(services, entry.other_id))
  );

  return new_entries.map((entry, idx) => ({
    contact: contact_infos[idx], // eslint-disable-line security/detect-object-injection
    relationship: {
      type: entry.rel.relation_type,
      context: entry.rel.properties?.context || null,
    },
    degree,
  }));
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
      const d2_rel_result =
        await services.relationshipService.getEntityRelations(d1_id);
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

export function registerGetNetwork(
  server: McpServer,
  services: ServiceContainer
): void {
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
        const { contact_id, depth = 1 } = args;
        const max_depth = depth;

        // Get the center contact
        const entityResult = await (services.entityService as any).getEntity(
          contact_id
        );
        if (!entityResult.success || !entityResult.data) {
          return errorResponse(`Contact not found: ${contact_id}`);
        }

        const center_props = entityResult.data.properties || {};
        const seen_ids = new Set<string>([contact_id]);

        // Get degree-1 connections
        const rel_result =
          await services.relationshipService.getEntityRelations(contact_id);
        const degree1_relations =
          rel_result.success && rel_result.data ? rel_result.data : [];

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
          const degree2_connections = await fetchDegree2Connections(
            services,
            degree1_ids,
            seen_ids
          );
          connections.push(...degree2_connections);
        }

        return textResponse({
          center: {
            id: contact_id,
            first_name: center_props.first_name || '',
            last_name: center_props.last_name || '',
          },
          connections,
          total: connections.length,
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to get network'}`
        );
      }
    }
  );
}
