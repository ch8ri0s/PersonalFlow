// SPDX-License-Identifier: EUPL-1.2
/**
 * get-relations tool — List an entity's relations (incoming/outgoing/both).
 */

import { GET_RELATIONS } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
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

export function createGetRelationsHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof GET_RELATIONS> {
  return async (args, { scope }) => {
    try {
      const { entity_id, direction = 'both' } = args;

      // Story 72.5: only relations whose both endpoints are in scope.
      const result = await services.agentReadService.getEntityRelations(
        scope,
        entity_id,
        direction
      );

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
  };
}
