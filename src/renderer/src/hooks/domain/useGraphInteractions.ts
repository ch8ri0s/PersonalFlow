// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphInteractions Hook
 *
 * Manages graph interactions including node selection, dimming unrelated nodes,
 * and handling click/hover events.
 *
 * Features:
 * - Single-click selection with dimming of unrelated nodes
 * - Connected node highlighting
 * - Context menu support
 * - Double-click navigation
 *
 * Performance optimizations:
 * - Memoized connected node calculation (O(E) where E = edges)
 * - Memoized handler functions to prevent re-renders
 * - Set-based lookup for O(1) node membership testing
 * - Selective node updates for dimming (only updates data property)
 */

import React, { useState, useCallback, useMemo, useEffect } from 'react';
import type { Node, Edge, OnNodesChange, OnEdgesChange } from '@xyflow/react';
import { applyNodeChanges, applyEdgeChanges } from '@xyflow/react';

/**
 * Context menu state
 */
interface ContextMenuState {
  node: Node | null;
  position: { x: number; y: number } | null;
}

/** Context menu state for an inferred (suggested) edge. */
interface EdgeContextMenuState {
  edge: Edge | null;
  position: { x: number; y: number } | null;
}

/**
 * useGraphInteractions Hook
 *
 * @param initialNodes - Initial nodes from useGraphData
 * @param initialEdges - Initial edges from useGraphData
 * @param onNodeClick - Optional callback when node is clicked
 * @returns Interaction handlers and state
 */
export function useGraphInteractions(
  initialNodes: Node[],
  initialEdges: Edge[],
  onNodeClick?: (nodeId: string) => void
) {
  const [nodes, setNodes] = useState<Node[]>(initialNodes);
  const [edges, setEdges] = useState<Edge[]>(initialEdges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    node: null,
    position: null,
  });
  const [edgeContextMenu, setEdgeContextMenu] = useState<EdgeContextMenuState>({
    edge: null,
    position: null,
  });

  // Update nodes when initial nodes change
  useEffect(() => {
    setNodes(initialNodes);
  }, [initialNodes]);

  // Update edges when initial edges change
  useEffect(() => {
    setEdges(initialEdges);
  }, [initialEdges]);

  // Get connected node IDs for a given node
  const getConnectedNodeIds = useCallback(
    (nodeId: string): Set<string> => {
      const connected = new Set<string>();
      connected.add(nodeId); // Include the selected node itself

      edges.forEach((edge) => {
        if (edge.source === nodeId) {
          connected.add(edge.target);
        }
        if (edge.target === nodeId) {
          connected.add(edge.source);
        }
      });

      return connected;
    },
    [edges]
  );

  // Apply dimming to nodes based on selection
  // PERFORMANCE FIX: Use functional setState to avoid stale closure
  const applyNodeDimming = useCallback(
    (nodeId: string | null) => {
      setNodes((prevNodes) => {
        if (!nodeId) {
          // Clear dimming — skip if already clear
          if (prevNodes.every((n) => !n.data.shouldDim)) return prevNodes;
          return prevNodes.map((node) =>
            node.data.shouldDim
              ? { ...node, data: { ...node.data, shouldDim: false } }
              : node
          );
        }

        // Calculate connected nodes inline to use current edges
        const connectedIds = new Set<string>();
        connectedIds.add(nodeId);
        edges.forEach((edge) => {
          if (edge.source === nodeId) {
            connectedIds.add(edge.target);
          }
          if (edge.target === nodeId) {
            connectedIds.add(edge.source);
          }
        });

        return prevNodes.map((node) => {
          const newDim = !connectedIds.has(node.id);
          return node.data.shouldDim === newDim
            ? node
            : { ...node, data: { ...node.data, shouldDim: newDim } };
        });
      });
    },
    [edges]
  );

  // Handle node click (single click)
  const handleNodeClick = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.stopPropagation();

      const nodeId = node.id;

      // Toggle selection
      if (selectedNodeId === nodeId) {
        setSelectedNodeId(null);
        applyNodeDimming(null);
      } else {
        setSelectedNodeId(nodeId);
        applyNodeDimming(nodeId);
        onNodeClick?.(nodeId);
      }

      // Close context menu
      setContextMenu({ node: null, position: null });
    },
    [selectedNodeId, applyNodeDimming, onNodeClick]
  );

  // Handle node context menu (right-click)
  const handleNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.preventDefault();
      event.stopPropagation();

      setEdgeContextMenu({ edge: null, position: null });
      setContextMenu({
        node,
        position: { x: event.clientX, y: event.clientY },
      });
    },
    []
  );

  // Handle edge context menu (right-click) — used for inferred-edge actions
  const handleEdgeContextMenu = useCallback(
    (event: React.MouseEvent, edge: Edge) => {
      event.preventDefault();
      event.stopPropagation();
      setContextMenu({ node: null, position: null });
      setEdgeContextMenu({
        edge,
        position: { x: event.clientX, y: event.clientY },
      });
    },
    []
  );

  // Handle pane click (clicking on empty space)
  const handlePaneClick = useCallback(() => {
    setSelectedNodeId(null);
    applyNodeDimming(null);
    setContextMenu({ node: null, position: null });
    setEdgeContextMenu({ edge: null, position: null });
  }, [applyNodeDimming]);

  // Close context menu
  const closeContextMenu = useCallback(() => {
    setContextMenu({ node: null, position: null });
  }, []);

  // Close the inferred-edge context menu
  const closeEdgeContextMenu = useCallback(() => {
    setEdgeContextMenu({ edge: null, position: null });
  }, []);

  // Handle React Flow node changes (drag, etc.)
  const onNodesChange: OnNodesChange = useCallback((changes) => {
    setNodes((nds) => applyNodeChanges(changes, nds));
  }, []);

  // Handle React Flow edge changes
  const onEdgesChange: OnEdgesChange = useCallback((changes) => {
    setEdges((eds) => applyEdgeChanges(changes, eds));
  }, []);

  // Get selected node data
  const selectedNode = useMemo(
    () => (selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) : null),
    [selectedNodeId, nodes]
  );

  // Get connected nodes for selected node
  const connectedNodes = useMemo(() => {
    if (!selectedNodeId) return [];

    const connectedIds = getConnectedNodeIds(selectedNodeId);
    connectedIds.delete(selectedNodeId); // Exclude the selected node itself

    return Array.from(connectedIds)
      .map((id) => nodes.find((n) => n.id === id))
      .filter((node): node is Node => node !== undefined);
  }, [selectedNodeId, nodes, getConnectedNodeIds]);

  // Get connected edges for selected node
  const connectedEdges = useMemo(() => {
    if (!selectedNodeId) return [];

    return edges.filter(
      (edge) => edge.source === selectedNodeId || edge.target === selectedNodeId
    );
  }, [selectedNodeId, edges]);

  return {
    // State
    nodes,
    edges,
    selectedNodeId,
    selectedNode,
    connectedNodes,
    connectedEdges,
    contextMenu,
    edgeContextMenu,

    // Handlers
    handleNodeClick,
    handleNodeContextMenu,
    handleEdgeContextMenu,
    handlePaneClick,
    closeContextMenu,
    closeEdgeContextMenu,
    onNodesChange,
    onEdgesChange,
    setSelectedNodeId,
  };
}
