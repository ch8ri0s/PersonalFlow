// SPDX-License-Identifier: EUPL-1.2
/**
 * find-path tool — Find relationship paths between two entities.
 */

import { FIND_PATH, FIND_PATH_MAX_DEPTH } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { textResponse, errorResponse } from '../../../utils';

export function createFindPathHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof FIND_PATH> {
  return async (args) => {
    try {
      const { from_id, to_id, max_depth = 3 } = args;
      const depth = Math.min(Math.max(1, max_depth), FIND_PATH_MAX_DEPTH);

      const result = await (services.relationshipService as any).findPath(
        from_id,
        to_id,
        depth
      );

      if (!result.success || !result.data) {
        return textResponse({ paths: [], found: false });
      }

      const paths = result.data.map((path: any[]) =>
        path.map((r: any) => ({
          type: r.relation_type,
          from: r.from_entity_id,
          to: r.to_entity_id,
        }))
      );

      return textResponse({ paths, found: paths.length > 0 });
    } catch (error: any) {
      return errorResponse(`Error: ${error.message || 'Path search failed'}`);
    }
  };
}
