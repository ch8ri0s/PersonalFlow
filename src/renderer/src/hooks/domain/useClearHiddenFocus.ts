// SPDX-License-Identifier: EUPL-1.2
/**
 * useClearHiddenFocus — a focus may not outlive its node's visibility
 * (DW-126).
 *
 * A filter or toggle (past employment, relation filter, declutter re-apply)
 * can hide the focused node. Left alone, the focus chip stays and the camera
 * stays parked on a node that is no longer drawn. This clears the focus —
 * chip removed, camera reframed by `clearFocus` — as soon as the node stops
 * being visible under `isNodeVisible`, the same per-node rule
 * `countVisibleNodes` uses.
 *
 * A node that is no longer IN the graph is not this hook's business: a
 * removed node is handled by the seed-refresh frame, and a new graph
 * identity drops the focus inside `useFocusCamera`.
 */

import { useEffect } from 'react';
import type { MultiGraph } from 'graphology';
import {
  isNodeVisible,
  type NodeVisibilityOptions,
} from './useExpandCollapseGraph.helpers';

export interface UseClearHiddenFocusOptions {
  focusedNodeId: string | null;
  graphRef: { current: MultiGraph | null };
  /** The render-layer filters in force (`undefined` on a focused network). */
  filterOptions: NodeVisibilityOptions | undefined;
  /** Changes whenever graph visibility may have changed (the mirror state). */
  graphRevision: unknown;
  clearFocus: () => boolean;
}

export function useClearHiddenFocus({
  focusedNodeId,
  graphRef,
  filterOptions,
  graphRevision,
  clearFocus,
}: UseClearHiddenFocusOptions): void {
  useEffect(() => {
    if (focusedNodeId === null) return;
    const graph = graphRef.current;
    if (!graph?.hasNode(focusedNodeId)) return;
    if (isNodeVisible(graph, focusedNodeId, filterOptions)) return;
    clearFocus();
  }, [focusedNodeId, graphRef, filterOptions, graphRevision, clearFocus]);
}
