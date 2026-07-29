// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphSelectionDetails — the two derivations `NodeDetailsPanel` needs from
 * the selected node, read straight off the graphology graph.
 *
 * Extracted from `KnowledgeGraphView` to keep it under the 500-line
 * `check:components` cap (Story 61.5); behaviour is unchanged.
 *
 * `revisionToken` is a dependency because `sigmaGraphRef` is a ref and refs do
 * not re-render: the token (the graph mirror state) updates after every
 * `markBridges` pass, which is what makes these memos reactive to topology.
 */

import { useMemo } from 'react';
import type React from 'react';
import type { MultiGraph } from 'graphology';

export interface GraphBridgeInfo {
  isBridge: true;
  communityCount: number;
}

export interface GraphSelectedNode {
  id: string;
  label: string;
  type: string;
  data: {
    entity: {
      id: string;
      type: string;
      name: string;
      properties: Record<string, string | number | boolean>;
    };
  };
}

export function useGraphSelectionDetails(
  graphRef: React.MutableRefObject<MultiGraph | null>,
  selectedNodeId: string | null,
  revisionToken: unknown
): {
  bridgeInfo: GraphBridgeInfo | null;
  selectedNode: GraphSelectedNode | null;
} {
  const bridgeInfo = useMemo<GraphBridgeInfo | null>(() => {
    const graph = graphRef.current;
    if (!selectedNodeId || !graph?.hasNode(selectedNodeId)) return null;
    if (graph.getNodeAttribute(selectedNodeId, 'isBridge') !== true)
      return null;
    const communityIds = new Set<number>();
    graph.forEachNeighbor(selectedNodeId, (_neighbor, attrs) => {
      const cid = attrs.communityId as number | undefined;
      if (cid != null && cid >= 0) communityIds.add(cid);
    });
    return { isBridge: true, communityCount: communityIds.size };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId, revisionToken]);

  const selectedNode = useMemo<GraphSelectedNode | null>(() => {
    const graph = graphRef.current;
    if (!selectedNodeId || !graph?.hasNode(selectedNodeId)) return null;
    const label =
      (graph.getNodeAttribute(selectedNodeId, 'label') as string) ||
      selectedNodeId;
    const entityType =
      (graph.getNodeAttribute(selectedNodeId, 'entityType') as string) ||
      'Contact';
    return {
      id: selectedNodeId,
      label,
      type: entityType,
      data: {
        entity: {
          id: selectedNodeId,
          type: entityType,
          name: label,
          properties: {},
        },
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId, revisionToken]);

  return { bridgeInfo, selectedNode };
}
