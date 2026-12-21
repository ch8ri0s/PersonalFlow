// SPDX-License-Identifier: EUPL-1.2
/**
 * common-connections tool — Entities connected to both of two entities.
 */

import { COMMON_CONNECTIONS } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

const MAX_RESULTS = 50;

export function createCommonConnectionsHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof COMMON_CONNECTIONS> {
  return async (args, { scope }) => {
    try {
      const { entity_id_a, entity_id_b } = args;

      // Story 72.5: shared entities in the agent scope only.
      const result = await services.agentReadService.findCommonConnections(
        scope,
        entity_id_a,
        entity_id_b
      );

      if (!result.success || !result.data) {
        return textResponse({ connections: [], total: 0 });
      }

      const connections = result.data.map((item: any) =>
        mapEntitySummary(item.entity ?? item)
      );

      return textResponse({
        connections: connections.slice(0, MAX_RESULTS),
        total: connections.length,
        truncated: connections.length > MAX_RESULTS,
      });
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Common connections search failed'}`
      );
    }
  };
}
