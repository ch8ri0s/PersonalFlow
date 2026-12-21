// SPDX-License-Identifier: EUPL-1.2
/**
 * get-network tool — Show a contact's connections (degree 1-2).
 * Story 32.3
 */

import { GET_NETWORK } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import {
  textResponse,
  errorResponse,
  mapEntitySummary,
  recordNotFoundResponse,
} from '../../../utils';
import { isNetworkRelation } from '../../../contactRelations';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';

type Reads = AgentHandlerServices['agentReadService'];

/** Extract the "other" entity ID from a relation given one side. */
function getOtherId(rel: any, source_id: string): string {
  return rel.from_entity_id === source_id
    ? rel.to_entity_id
    : rel.from_entity_id;
}

/**
 * Process relations at a given depth, adding new connections. Connections
 * are not only contacts — works_at points at a Company — so each summary
 * carries the entity type. Relations arrive scoped (both endpoints in the
 * agent scope, Story 72.5), so `seen_ids` never records a hidden entity.
 */
async function processRelations(opts: {
  reads: Reads;
  scope: AgentReadScope;
  relations: any[];
  source_id: string;
  seen_ids: Set<string>;
  degree: number;
}): Promise<any[]> {
  const { reads, scope, relations, source_id, seen_ids, degree } = opts;
  const new_entries: { rel: any; other_id: string }[] = [];
  for (const rel of relations) {
    if (!isNetworkRelation(rel)) continue;
    const other_id = getOtherId(rel, source_id);
    if (seen_ids.has(other_id)) continue;
    seen_ids.add(other_id);
    new_entries.push({ rel, other_id });
  }

  if (new_entries.length === 0) return [];

  const loaded = await reads.getEntities(
    scope,
    new_entries.map((entry) => entry.other_id)
  );
  const byId = new Map(loaded.map((e) => [e.id, e]));

  return new_entries.map((entry) => {
    const entity = byId.get(entry.other_id);
    return {
      contact: entity ? mapEntitySummary(entity) : { id: entry.other_id },
      relationship: {
        type: entry.rel.relation_type,
        context: entry.rel.properties?.context || null,
      },
      degree,
    };
  });
}

/** Fetch degree-2 connections for all degree-1 contacts. */
async function fetchDegree2Connections(
  reads: Reads,
  scope: AgentReadScope,
  degree1_ids: string[],
  seen_ids: Set<string>
): Promise<any[]> {
  const connections: any[] = [];

  for (const d1_id of degree1_ids) {
    try {
      const d2_rel_result = await reads.getEntityRelations(scope, d1_id);
      if (!d2_rel_result.success || !d2_rel_result.data) continue;

      connections.push(
        ...(await processRelations({
          reads,
          scope,
          relations: d2_rel_result.data,
          source_id: d1_id,
          seen_ids,
          degree: 2,
        }))
      );
    } catch {
      // D2 fetch failure for one contact is non-fatal
    }
  }

  return connections;
}

export function createGetNetworkHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof GET_NETWORK> {
  const reads = services.agentReadService;
  return async (args, { scope }) => {
    try {
      const { contact_id, depth = 1 } = args;
      const max_depth = depth;

      // Get the center contact
      const center = await reads.getEntity(scope, contact_id);
      if (!center) {
        return recordNotFoundResponse(contact_id);
      }

      const center_props = center.properties || {};
      const seen_ids = new Set<string>([contact_id]);

      // Get degree-1 connections
      const rel_result = await reads.getEntityRelations(scope, contact_id);
      const degree1_relations =
        rel_result.success && rel_result.data ? rel_result.data : [];

      const connections = await processRelations({
        reads,
        scope,
        relations: degree1_relations,
        source_id: contact_id,
        seen_ids,
        degree: 1,
      });

      // Get degree-2 connections if requested
      if (max_depth >= 2) {
        const degree1_ids = [...seen_ids].filter((id) => id !== contact_id);
        const degree2_connections = await fetchDegree2Connections(
          reads,
          scope,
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
  };
}
