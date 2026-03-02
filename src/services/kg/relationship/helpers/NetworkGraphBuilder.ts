// SPDX-License-Identifier: EUPL-1.2
/**
 * NetworkGraphBuilder - Builds NetworkGraph results from query data
 * Extracted from RelationshipNetworkService to reduce complexity
 */

import type { NetworkGraph } from '../../RelationshipService.types';

/**
 * Creates a single-node network graph result (for depth 0)
 *
 * @param rootEntity - The root entity
 * @param entityId - Entity ID
 * @param startTime - Query start timestamp
 * @returns NetworkGraph with single node
 */
export function createSingleNodeResult(
  rootEntity: any,
  entityId: string,
  startTime: number
): NetworkGraph {
  const endTime = Date.now();

  return {
    rootEntity,
    nodes: [
      {
        entity: rootEntity,
        depth: 0,
        path: [entityId],
      },
    ],
    edges: [],
    metadata: {
      totalNodes: 1,
      totalEdges: 0,
      maxDepth: 0,
      cyclesDetected: 0,
      executionTimeMs: endTime - startTime,
    },
  };
}
