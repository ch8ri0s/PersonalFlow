// SPDX-License-Identifier: EUPL-1.2
/**
 * common-connections tool — Entities connected to both of two entities.
 */

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import type { commonConnectionsEntry } from '../../../catalog/entries/graph';
import type { EntryArgs } from '../../../catalog/types';
import { textResponse, errorResponse, mapEntitySummary } from '../../../utils';

const MAX_RESULTS = 50;

type CommonConnectionsArgs = EntryArgs<typeof commonConnectionsEntry>;

export async function commonConnectionsHandler(
  services: AgentSurfaceServices,
  args: CommonConnectionsArgs
): Promise<ToolResult> {
  try {
    const { entity_id_a, entity_id_b } = args;

    const result = await (
      services.relationshipService as any
    ).findCommonConnections(entity_id_a, entity_id_b);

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
}
