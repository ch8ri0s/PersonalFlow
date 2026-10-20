// SPDX-License-Identifier: EUPL-1.2
/**
 * get-relations tool — List an entity's relations (incoming/outgoing/both).
 */

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import type { getRelationsEntry } from '../../../catalog/entries/graph';
import type { EntryArgs } from '../../../catalog/types';
import { textResponse, errorResponse } from '../../../utils';

const MAX_RESULTS = 100;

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

type GetRelationsArgs = EntryArgs<typeof getRelationsEntry>;

export async function getRelationsHandler(
  services: AgentSurfaceServices,
  args: GetRelationsArgs
): Promise<ToolResult> {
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
