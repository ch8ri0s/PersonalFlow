// SPDX-License-Identifier: EUPL-1.2
/**
 * Sigma pointer-event wiring for the relationship graph.
 *
 * Split out of the Sigma-lifecycle effect in `SigmaGraphCanvas`, which was over
 * the 500-line file limit enforced by `npm run check:components`.
 *
 * None of these return a detach function on purpose: they are bound to a
 * renderer that the effect's cleanup `kill()`s, which drops its listeners with
 * it. Binding them anywhere with a longer lifetime would leak.
 */
import type { RefObject } from 'react';
import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';

import type { HoverState } from './sigmaReducers';

/** Callbacks are read through refs so re-renders never rebuild the renderer. */
export interface NodeInteractionRefs {
  onNodeClick: RefObject<(nodeId: string) => void>;
  onNodeDoubleClick: RefObject<(nodeId: string) => void>;
  onNodeRightClick: RefObject<
    (nodeId: string, position: { x: number; y: number }) => void
  >;
  onPaneClick: RefObject<() => void>;
}

/** Hover highlight: track the node and its neighbours, then repaint. */
export function attachHoverEvents(
  renderer: Sigma,
  graph: MultiGraph,
  hoverState: HoverState
): void {
  renderer.on('enterNode', ({ node }) => {
    hoverState.hoveredNode = node;
    hoverState.hoveredNeighbors = new Set(graph.neighbors(node));
    renderer.refresh({ skipIndexation: true });
  });
  renderer.on('leaveNode', () => {
    hoverState.hoveredNode = undefined;
    hoverState.hoveredNeighbors = undefined;
    renderer.refresh({ skipIndexation: true });
  });
}

export function attachClickEvents(
  renderer: Sigma,
  refs: NodeInteractionRefs
): void {
  renderer.on('clickNode', ({ node }) => {
    refs.onNodeClick.current(node);
  });
  renderer.on('doubleClickNode', ({ node, event }) => {
    event.preventSigmaDefault(); // prevent zoom-on-double-click
    refs.onNodeDoubleClick.current(node);
  });
  renderer.on('rightClickNode', ({ node, event }) => {
    const native = event.original;
    const x = native instanceof MouseEvent ? native.clientX : 0;
    const y = native instanceof MouseEvent ? native.clientY : 0;
    refs.onNodeRightClick.current(node, { x, y });
  });
  renderer.on('clickStage', () => {
    refs.onPaneClick.current();
  });
}

/**
 * Drag a node by writing x/y straight onto the graph while the pointer moves.
 *
 * @returns `isDragging`, a live predicate -- camera-gesture cancellation needs
 * to know whether a drag is in flight, so this cannot be a plain boolean.
 */
export function attachNodeDrag(
  renderer: Sigma,
  graph: MultiGraph
): { isDragging: () => boolean } {
  let draggedNode: string | null = null;
  let isDragging = false;

  renderer.on('downNode', ({ node }) => {
    isDragging = true;
    draggedNode = node;
    graph.setNodeAttribute(node, 'highlighted', true);
    if (!renderer.getCustomBBox()) renderer.setCustomBBox(renderer.getBBox());
  });

  renderer.on('moveBody', ({ event }) => {
    if (!isDragging || !draggedNode) return;
    const pos = renderer.viewportToGraph(event);
    graph.setNodeAttribute(draggedNode, 'x', pos.x);
    graph.setNodeAttribute(draggedNode, 'y', pos.y);
    event.preventSigmaDefault();
    event.original.preventDefault();
    event.original.stopPropagation();
  });

  const handleMouseUp = () => {
    if (draggedNode) graph.removeNodeAttribute(draggedNode, 'highlighted');
    isDragging = false;
    draggedNode = null;
  };
  renderer.on('upNode', handleMouseUp);
  renderer.on('upStage', handleMouseUp);

  return { isDragging: () => isDragging };
}
