// SPDX-License-Identifier: EUPL-1.2
/**
 * find-path tool — Find relationship paths between two entities.
 */

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import {
  FIND_PATH_MAX_DEPTH,
  type findPathEntry,
} from '../../../catalog/entries/graph';
import type { EntryArgs } from '../../../catalog/types';
import { textResponse, errorResponse } from '../../../utils';

type FindPathArgs = EntryArgs<typeof findPathEntry>;

export async function findPathHandler(
  services: AgentSurfaceServices,
  args: FindPathArgs
): Promise<ToolResult> {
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
}
