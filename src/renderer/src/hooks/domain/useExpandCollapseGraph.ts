// SPDX-License-Identifier: EUPL-1.2
// GRAPH SYNC CONTRACT: This hook is the ONLY writer of both graphology graph and React mirror state.
// Never mutate graph directly outside this hook.

/**
 * useExpandCollapseGraph — manages expand/collapse of nodes in the graphology
 * graph and keeps a lightweight React mirror state in sync for downstream
 * consumers (NodeDetailsPanel, GraphSidebar, GraphStatsPanel).
 */

import { useState, useCallback, useMemo, useEffect } from 'react';
import { MultiGraph } from 'graphology';
import forceLayout from 'graphology-layout-force';
import type { SigmaNodeAttributes } from './useGraphSeed';
import { sigmaNodeSize, sigmaNodeColor } from './useGraphSeed';
import { applyGraphFilters } from '../../components/RelationshipGraph/graphFilters';
import type {
  GraphNode,
  GraphEdge,
} from '../../components/RelationshipGraph/types';
import { logger } from '../../utils/logger';

// ── Constants ──────────────────────────────────────────────────────────────────

/** Default minimum seed-to-seed connections to show a node (overridden by prop).
 * 0 = no filter (show everything). The component layer (SigmaGraphCanvas) passes
 * the user's chosen value from the store and handles the "< 50 nodes → no filter" rule. */
export const DEFAULT_MIN_SEED_CONNECTIONS = 0;
/** Maximum neighbors revealed per expand click */
const MAX_NEIGHBORS = 20;
/** Maximum parallel smart-leaf auto-expands per click */
const MAX_LEAF_AUTO_EXPAND = 10;
/** Radius (px) for deterministic initial position of new nodes */
const INITIAL_POSITION_RADIUS = 100;
/** Number of force-layout ticks for partial layout after expand */
const PARTIAL_LAYOUT_TICKS = 50;

// ── Types ──────────────────────────────────────────────────────────────────────

export interface GraphMirrorState {
  visibleNodeCount: number;
  selectedNodeId: string | null;
  expandedNodeIds: Set<string>;
  seedEdgesLoaded: boolean;
}

export interface LastExpansion {
  nodeId: string;
  addedNodeIds: string[];
  addedEdgeIds: string[];
}

interface NetworkNode {
  entity: {
    id: string;
    name: string;
    type: string;
    properties?: Record<string, unknown>;
    confidence?: number;
  };
  depth: number;
}

interface NetworkEdge {
  from: string;
  to: string;
  relationType: string;
  properties?: Record<string, unknown>;
  isCurrent?: boolean;
}

interface NetworkResponse {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
}

export interface GraphFilterOptions {
  filterByRelationType?: string[];
  showOnlyCurrentEmployment?: boolean;
  filterByJobTitle?: string;
  filterByCompany?: string;
  filterByTag?: string[];
}

export interface UseExpandCollapseGraphOptions {
  seedNodes: SigmaNodeAttributes[];
  filterOptions?: GraphFilterOptions;
  /** Minimum seed-to-seed connections required to show a node in seed view (0/1/2) */
  minSeedConnections?: number;
}

export interface UseExpandCollapseGraphReturn {
  graph: MultiGraph;
  mirrorState: GraphMirrorState;
  lastExpansion: LastExpansion | null;
  handleNodeClick: (nodeId: string) => Promise<void>;
  handleUndo: () => void;
  selectNode: (nodeId: string | null) => void;
  clearAllDimming: () => void;
  resetToSeedView: () => void;
  isNodeLoading: (nodeId: string) => boolean;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function networkNodeToGraphNode(nn: NetworkNode): GraphNode {
  return {
    id: nn.entity.id,
    label: nn.entity.name || `${nn.entity.type} ${nn.entity.id.slice(0, 8)}`,
    type: nn.entity.type,
    data: {
      entity: {
        id: nn.entity.id,
        type: nn.entity.type,
        name: nn.entity.name,
        properties: (nn.entity.properties ?? {}) as Record<
          string,
          string | number | boolean
        >,
      },
    },
  };
}

function networkEdgeToGraphEdge(ne: NetworkEdge, index: number): GraphEdge {
  return {
    id: `${ne.from}-${ne.to}-${ne.relationType}-${index}`,
    source: ne.from,
    target: ne.to,
    type: ne.relationType,
    label: ne.relationType.replace(/_/g, ' '),
    data: {
      isCurrent: ne.isCurrent,
    },
  };
}

/** Compute deterministic position for a new node around its parent. */
function computeInitialPosition(
  parentX: number,
  parentY: number,
  index: number,
  total: number
): { x: number; y: number } {
  const angle = (2 * Math.PI * index) / Math.max(total, 1);
  return {
    x: parentX + INITIAL_POSITION_RADIUS * Math.cos(angle),
    y: parentY + INITIAL_POSITION_RADIUS * Math.sin(angle),
  };
}

/**
 * Build the set of visible node IDs reachable from seed nodes via BFS.
 *
 * @param excludeNodeId - When collapsing, temporarily exclude this node from
 *   BFS roots so its exclusive children become orphans. The node itself is
 *   re-added to the survivor set afterwards (seeds are always visible).
 */
function bfsReachableFromSeeds(
  graph: MultiGraph,
  excludeNodeId?: string
): Set<string> {
  const survivors = new Set<string>();
  const queue: string[] = [];

  graph.forEachNode((nodeId, attrs) => {
    if (attrs.isSeed && !attrs.hidden && nodeId !== excludeNodeId) {
      queue.push(nodeId);
      survivors.add(nodeId);
    }
  });

  while (queue.length > 0) {
    const current = queue.shift()!;
    graph.forEachNeighbor(current, (neighbor, attrs) => {
      if (!attrs.hidden && !survivors.has(neighbor)) {
        survivors.add(neighbor);
        queue.push(neighbor);
      }
    });
  }

  // The excluded node is always a survivor (seeds are always visible)
  if (excludeNodeId) {
    survivors.add(excludeNodeId);
  }

  return survivors;
}

/** Count visible (non-hidden) nodes in the graph. */
function countVisibleNodes(graph: MultiGraph): number {
  let count = 0;
  graph.forEachNode((_id, attrs) => {
    if (!attrs.hidden) count++;
  });
  return count;
}

/**
 * Hides seed nodes that don't meet the minimum connection threshold.
 * minConnections:
 *   0 = show all nodes (orphans included)
 *   1 = show nodes with at least 1 seed-to-seed edge
 *   2 = show nodes with at least 2 seed-to-seed edges (default)
 */
function applyMinConnectionsFilter(
  graph: MultiGraph,
  seedIdSet: Set<string>,
  minConnections: number
): void {
  if (minConnections <= 0) return; // 0 = show everything

  // Count distinct seed neighbors per seed node (undirected, deduplicated)
  const neighborSets = new Map<string, Set<string>>();
  graph.forEachEdge((_edge, _attrs, src, tgt) => {
    if (seedIdSet.has(src) && seedIdSet.has(tgt)) {
      if (!neighborSets.has(src)) neighborSets.set(src, new Set());
      if (!neighborSets.has(tgt)) neighborSets.set(tgt, new Set());
      neighborSets.get(src)!.add(tgt);
      neighborSets.get(tgt)!.add(src);
    }
  });
  const connectionCounts = new Map<string, number>(
    [...neighborSets.entries()].map(([id, neighbors]) => [id, neighbors.size])
  );

  graph.forEachNode((id, attrs) => {
    if (attrs.isSeed) {
      const count = connectionCounts.get(id) ?? 0;
      graph.setNodeAttribute(id, 'hidden', count < minConnections);
    }
  });
}

/** Collect all currently expanded node IDs. */
function collectExpandedNodeIds(graph: MultiGraph): Set<string> {
  const expanded = new Set<string>();
  graph.forEachNode((id, attrs) => {
    if (attrs.expanded) expanded.add(id);
  });
  return expanded;
}

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useExpandCollapseGraph({
  seedNodes,
  filterOptions,
  minSeedConnections = DEFAULT_MIN_SEED_CONNECTIONS,
}: UseExpandCollapseGraphOptions): UseExpandCollapseGraphReturn {
  // Stable graph instance — recreated only when seedNodes identity changes
  const graph = useMemo(() => {
    const g = new MultiGraph();

    // Add seed nodes
    for (const node of seedNodes) {
      if (!g.hasNode(node.id)) {
        g.addNode(node.id, {
          label: node.label,
          x: node.x,
          y: node.y,
          size: node.size,
          color: node.color,
          entityType: node.entityType,
          isSeed: true,
          hiddenNeighborCount: node.hiddenNeighborCount,
          expanded: false,
          loadingNeighbors: false,
          hidden: false,
          remainingNeighborCount: 0,
        });
      }
    }

    return g;
  }, [seedNodes]);

  const [mirrorState, setMirrorState] = useState<GraphMirrorState>({
    visibleNodeCount: seedNodes.length,
    selectedNodeId: null,
    expandedNodeIds: new Set<string>(),
    seedEdgesLoaded: false,
  });

  const [lastExpansion, setLastExpansion] = useState<LastExpansion | null>(
    null
  );

  /** Sync mirror state from the current graph (defined early for use by useEffect). */
  const syncMirror = useCallback(
    (selectedNodeId?: string | null, seedEdgesLoaded?: boolean) => {
      setMirrorState((prev) => ({
        visibleNodeCount: countVisibleNodes(graph),
        selectedNodeId:
          selectedNodeId !== undefined ? selectedNodeId : prev.selectedNodeId,
        expandedNodeIds: collectExpandedNodeIds(graph),
        seedEdgesLoaded:
          seedEdgesLoaded !== undefined
            ? seedEdgesLoaded
            : prev.seedEdgesLoaded,
      }));
    },
    [graph]
  );

  // ── Seed Edge Population ───────────────────────────────────────────────────
  // Fetch degree-1 network for each seed and add edges between seeds only.
  // This gives the initial view a connected network instead of isolated dots.
  useEffect(() => {
    if (seedNodes.length === 0) return;
    let cancelled = false;

    const populateSeedEdges = async () => {
      const seedIdSet = new Set<string>();
      const seedNodeIds: string[] = [];
      graph.forEachNode((id, attrs) => {
        if (attrs.isSeed) {
          seedIdSet.add(id);
          seedNodeIds.push(id);
        }
      });

      if (seedNodeIds.length === 0) return;

      try {
        // Batch requests to avoid exhausting the rate limit (50 req/min).
        // Seed population runs in background; user interactions take priority.
        const BATCH_SIZE = 5;
        type NetworkResult = Awaited<
          ReturnType<typeof window.kg.relation.network>
        >;
        const allResults: Array<
          | { status: 'fulfilled'; value: NetworkResult }
          | { status: 'rejected'; reason: unknown }
        > = [];
        for (let i = 0; i < seedNodeIds.length; i += BATCH_SIZE) {
          if (cancelled) return;
          const batch = seedNodeIds.slice(i, i + BATCH_SIZE);
          const batchResults = await Promise.allSettled(
            batch.map((id) => window.kg.relation.network(id, 1))
          );
          allResults.push(...batchResults);
          // Small pause between batches to leave budget for user interactions
          if (i + BATCH_SIZE < seedNodeIds.length && !cancelled) {
            await new Promise<void>((resolve) => setTimeout(resolve, 200));
          }
        }
        const results = allResults;
        if (cancelled) return;

        for (const result of results) {
          if (result.status !== 'fulfilled') continue;
          const res = result.value;
          if (!res.success || !res.data) continue;

          const networkData: NetworkResponse = res.data;
          const edges = networkData.edges ?? [];

          for (const edge of edges) {
            // Only add edges where BOTH ends are seed nodes
            if (!seedIdSet.has(edge.from) || !seedIdSet.has(edge.to)) continue;
            if (!graph.hasNode(edge.from) || !graph.hasNode(edge.to)) continue;

            try {
              graph.mergeEdge(edge.from, edge.to, {
                relationType: edge.relationType,
                label: edge.relationType.replace(/_/g, ' '),
                hidden: false,
                isCurrent: edge.isCurrent ?? true,
              });
            } catch {
              // duplicate edge in multigraph — ignore
            }
          }
        }
      } catch (err) {
        logger.error('useExpandCollapseGraph: seed edge population failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }

      if (!cancelled) {
        applyMinConnectionsFilter(graph, seedIdSet, minSeedConnections);
        syncMirror(undefined, true);
      }
    };

    void populateSeedEdges();
    return () => {
      cancelled = true;
    };
    // NOTE: `seedNodes` is intentionally NOT in deps. `graph` identity already
    // encodes seedNodes identity (useMemo([seedNodes]) creates a new graph when
    // seedNodes changes). Including seedNodes would cause double-fire.
    // NOTE: `minSeedConnections` is intentionally NOT in deps here. A separate
    // effect below re-applies the filter when minSeedConnections changes after
    // seed edges are already loaded, avoiding a full re-fetch.
  }, [graph, syncMirror]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Re-apply min-connections filter when threshold changes ─────────────────
  // Only runs after seed edges are already populated (seedEdgesLoaded = true).
  useEffect(() => {
    if (!mirrorState.seedEdgesLoaded) return;

    const seedIdSet = new Set<string>();
    // First un-hide all seed nodes, then re-apply the filter fresh
    graph.forEachNode((id, attrs) => {
      if (attrs.isSeed) {
        seedIdSet.add(id);
        graph.setNodeAttribute(id, 'hidden', false);
      }
    });

    applyMinConnectionsFilter(graph, seedIdSet, minSeedConnections);
    syncMirror();
  }, [graph, minSeedConnections, mirrorState.seedEdgesLoaded, syncMirror]);

  /** Clear dimming on all visible nodes. */
  const clearAllDimming = useCallback(() => {
    graph.forEachNode((id, attrs) => {
      if (attrs.shouldDim) {
        graph.setNodeAttribute(id, 'shouldDim', false);
      }
    });
  }, [graph]);

  /** Select a node (for details panel) and dim non-connected nodes. */
  const selectNode = useCallback(
    (nodeId: string | null) => {
      // Clear any existing dimming first
      clearAllDimming();

      if (nodeId && graph.hasNode(nodeId)) {
        // Build set of connected node IDs (selected + neighbors)
        const connectedIds = new Set<string>([nodeId]);
        graph.forEachNeighbor(nodeId, (neighborId) => {
          connectedIds.add(neighborId);
        });

        // Dim all visible nodes NOT in connected set
        graph.forEachNode((id, attrs) => {
          if (!attrs.hidden && !connectedIds.has(id)) {
            graph.setNodeAttribute(id, 'shouldDim', true);
          }
        });
      }

      syncMirror(nodeId);
    },
    [graph, clearAllDimming, syncMirror]
  );

  /** Check if a node is currently loading neighbors. */
  const isNodeLoading = useCallback(
    (nodeId: string): boolean => {
      if (!graph.hasNode(nodeId)) return false;
      return graph.getNodeAttribute(nodeId, 'loadingNeighbors') === true;
    },
    [graph]
  );

  /**
   * Run partial force layout — pin existing nodes, simulate 50 ticks,
   * then assign positions from the mapping.
   */
  const runPartialLayout = useCallback(
    (existingNodeIds: Set<string>) => {
      try {
        forceLayout.assign(graph, {
          maxIterations: PARTIAL_LAYOUT_TICKS,
          isNodeFixed: (nodeId: string) => existingNodeIds.has(nodeId),
          settings: {
            attraction: 0.0005,
            repulsion: 0.1,
            gravity: 0.0001,
          },
        });
      } catch (err) {
        logger.error('useExpandCollapseGraph: partial layout failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [graph]
  );

  // ── Expand ─────────────────────────────────────────────────────────────────

  const expandNode = useCallback(
    async (nodeId: string) => {
      if (!graph.hasNode(nodeId)) return;

      // Already loading? Skip.
      if (graph.getNodeAttribute(nodeId, 'loadingNeighbors')) return;

      // Mark loading
      graph.setNodeAttribute(nodeId, 'loadingNeighbors', true);
      syncMirror();

      try {
        const result = await window.kg.relation.network(nodeId, 1);

        if (!result.success || !result.data) {
          logger.error('useExpandCollapseGraph: network fetch failed', {
            nodeId,
            error: result.error || 'No data',
          });
          graph.setNodeAttribute(nodeId, 'loadingNeighbors', false);
          syncMirror();
          return;
        }

        const network: NetworkResponse = result.data;

        // Collect existing node IDs before expansion (for layout pinning)
        const existingNodeIds = new Set<string>();
        graph.forEachNode((id) => existingNodeIds.add(id));

        // Sort neighbors by relation count DESC (approximate: count edges per node)
        const neighborEdgeCounts = new Map<string, number>();
        for (const edge of network.edges) {
          const otherId = edge.from === nodeId ? edge.to : edge.from;
          neighborEdgeCounts.set(
            otherId,
            (neighborEdgeCounts.get(otherId) || 0) + 1
          );
        }

        // Exclude the expanded node itself from neighbors
        const neighborNodes = network.nodes.filter(
          (n) => n.entity.id !== nodeId
        );
        neighborNodes.sort(
          (a, b) =>
            (neighborEdgeCounts.get(b.entity.id) || 0) -
            (neighborEdgeCounts.get(a.entity.id) || 0)
        );

        // Cap to MAX_NEIGHBORS
        const cappedNeighbors = neighborNodes.slice(0, MAX_NEIGHBORS);
        const remainingCount = Math.max(
          0,
          neighborNodes.length - MAX_NEIGHBORS
        );

        // Get parent position for deterministic placement
        const parentX = graph.getNodeAttribute(nodeId, 'x') as number;
        const parentY = graph.getNodeAttribute(nodeId, 'y') as number;

        const addedNodeIds: string[] = [];
        const addedEdgeIds: string[] = [];
        // Track all revealed nodes (new + unhidden) for leaf auto-expand
        const revealedNodeIds: string[] = [];

        // Add/unhide neighbor nodes
        for (let i = 0; i < cappedNeighbors.length; i++) {
          const nn = cappedNeighbors[i];
          const nId = nn.entity.id;

          if (graph.hasNode(nId)) {
            // Existing node: unhide
            graph.setNodeAttribute(nId, 'hidden', false);
            revealedNodeIds.push(nId);
          } else {
            // New node: add with deterministic position
            const pos = computeInitialPosition(
              parentX,
              parentY,
              i,
              cappedNeighbors.length
            );
            const color = sigmaNodeColor(nn.entity.type);

            graph.addNode(nId, {
              label:
                nn.entity.name ||
                `${nn.entity.type} ${nn.entity.id.slice(0, 8)}`,
              x: pos.x,
              y: pos.y,
              size: sigmaNodeSize(nn.entity.type),
              color,
              entityType: nn.entity.type,
              isSeed: false,
              hiddenNeighborCount: 0,
              expanded: false,
              loadingNeighbors: false,
              hidden: false,
              remainingNeighborCount: 0,
            });
            addedNodeIds.push(nId);
            revealedNodeIds.push(nId);
          }
        }

        // Filter edges through applyGraphFilters
        const cappedNeighborIds = new Set(
          cappedNeighbors.map((n) => n.entity.id)
        );
        const relevantEdges = network.edges.filter(
          (e) =>
            (e.from === nodeId && cappedNeighborIds.has(e.to)) ||
            (e.to === nodeId && cappedNeighborIds.has(e.from))
        );

        // Convert to GraphEdge format for filtering
        const graphEdges = relevantEdges.map((e, idx) =>
          networkEdgeToGraphEdge(e, idx)
        );
        const graphNodes = cappedNeighbors.map((n) =>
          networkNodeToGraphNode(n)
        );

        // NOTE: edges added under a previous filter remain in the graph (hidden by
        // SigmaGraphCanvas edgeReducer). This is intentional — switching filter modes
        // is a visual lens, not a data operation. Re-expanding a node under a new
        // filter will additionally add the newly-relevant edges.
        const filtered = applyGraphFilters(
          graphNodes,
          graphEdges,
          filterOptions || {}
        );

        // Add filtered edges
        for (const edge of filtered.edges) {
          const edgeKey = `${edge.source}--${edge.target}--${edge.type}`;
          if (!graph.hasNode(edge.source) || !graph.hasNode(edge.target)) {
            continue;
          }
          try {
            graph.mergeEdge(edge.source, edge.target, {
              relationType: edge.type,
              label: edge.label,
              hidden: false,
              isCurrent: edge.data?.isCurrent ?? true,
            });
            addedEdgeIds.push(edgeKey);
          } catch {
            // Edge may already exist in a multigraph
          }
        }

        // Update expanded node attributes
        graph.setNodeAttribute(nodeId, 'expanded', true);
        graph.setNodeAttribute(nodeId, 'loadingNeighbors', false);
        graph.setNodeAttribute(
          nodeId,
          'remainingNeighborCount',
          remainingCount
        );

        // Run partial force layout with existing nodes pinned
        if (addedNodeIds.length > 0) {
          runPartialLayout(existingNodeIds);
        }

        // Smart leaf auto-expand: revealed nodes with hiddenNeighborCount === 1
        const leafCandidates = revealedNodeIds.filter((id) => {
          const count = graph.getNodeAttribute(id, 'hiddenNeighborCount');
          return count === 1;
        });
        const leafBatch = leafCandidates.slice(0, MAX_LEAF_AUTO_EXPAND);

        if (leafBatch.length > 0) {
          // Fire parallel fetches — non-recursive (we do not auto-expand their children)
          const leafPromises = leafBatch.map(async (leafId) => {
            try {
              const leafResult = await window.kg.relation.network(leafId, 1);
              if (!leafResult.success || !leafResult.data) return;

              const leafNetwork: NetworkResponse = leafResult.data;
              const leafX = graph.getNodeAttribute(leafId, 'x') as number;
              const leafY = graph.getNodeAttribute(leafId, 'y') as number;

              const leafNeighbors = leafNetwork.nodes.filter(
                (n) => n.entity.id !== leafId
              );

              for (let j = 0; j < leafNeighbors.length; j++) {
                const ln = leafNeighbors[j];
                if (graph.hasNode(ln.entity.id)) {
                  graph.setNodeAttribute(ln.entity.id, 'hidden', false);
                } else {
                  // Re-check hasNode immediately before addNode to avoid a race
                  // condition when multiple leaf promises run concurrently via
                  // Promise.all and two leaves share a common neighbor.
                  if (graph.hasNode(ln.entity.id)) continue;
                  const pos = computeInitialPosition(
                    leafX,
                    leafY,
                    j,
                    leafNeighbors.length
                  );
                  const clr = sigmaNodeColor(ln.entity.type);
                  graph.addNode(ln.entity.id, {
                    label:
                      ln.entity.name ||
                      `${ln.entity.type} ${ln.entity.id.slice(0, 8)}`,
                    x: pos.x,
                    y: pos.y,
                    size: sigmaNodeSize(ln.entity.type),
                    color: clr,
                    entityType: ln.entity.type,
                    isSeed: false,
                    hiddenNeighborCount: 0,
                    expanded: false,
                    loadingNeighbors: false,
                    hidden: false,
                    remainingNeighborCount: 0,
                  });
                  addedNodeIds.push(ln.entity.id);
                }
              }

              // Add edges for leaf expansion
              for (const le of leafNetwork.edges) {
                if (!graph.hasNode(le.from) || !graph.hasNode(le.to)) continue;
                try {
                  graph.mergeEdge(le.from, le.to, {
                    relationType: le.relationType,
                    label: le.relationType.replace(/_/g, ' '),
                    hidden: false,
                    isCurrent: le.isCurrent ?? true,
                  });
                } catch {
                  // Edge may already exist
                }
              }

              graph.setNodeAttribute(leafId, 'expanded', true);
            } catch (err) {
              logger.error('useExpandCollapseGraph: leaf auto-expand failed', {
                leafId,
                error: err instanceof Error ? err.message : String(err),
              });
            }
          });

          await Promise.all(leafPromises);
        }

        // Track last expansion for undo
        setLastExpansion({ nodeId, addedNodeIds, addedEdgeIds });

        // Sync mirror
        syncMirror();
      } catch (err) {
        logger.error('useExpandCollapseGraph: expand failed', {
          nodeId,
          error: err instanceof Error ? err.message : String(err),
        });
        if (graph.hasNode(nodeId)) {
          graph.setNodeAttribute(nodeId, 'loadingNeighbors', false);
        }
        syncMirror();
      }
    },
    [graph, filterOptions, syncMirror, runPartialLayout]
  );

  // ── Collapse ───────────────────────────────────────────────────────────────

  const collapseNode = useCallback(
    (nodeId: string) => {
      if (!graph.hasNode(nodeId)) return;

      // Mark as not expanded
      graph.setNodeAttribute(nodeId, 'expanded', false);

      // BFS reachability from all seed nodes, excluding the collapsing node
      // as a BFS root so its exclusive children become orphans (Task 4.1)
      const survivors = bfsReachableFromSeeds(graph, nodeId);

      // Hide nodes not reachable from any seed
      graph.forEachNode((id, attrs) => {
        if (!attrs.hidden && !survivors.has(id)) {
          graph.setNodeAttribute(id, 'hidden', true);
        }
      });

      // No force layout re-run — positions preserved
      syncMirror();
    },
    [graph, syncMirror]
  );

  // ── Node Click Handler ─────────────────────────────────────────────────────

  const handleNodeClick = useCallback(
    async (nodeId: string) => {
      if (!graph.hasNode(nodeId)) return;

      const isExpanded = graph.getNodeAttribute(nodeId, 'expanded');
      if (isExpanded) {
        collapseNode(nodeId);
      } else {
        await expandNode(nodeId);
      }
    },
    [graph, expandNode, collapseNode]
  );

  // ── Undo ───────────────────────────────────────────────────────────────────

  const handleUndo = useCallback(() => {
    if (!lastExpansion) return;

    const { nodeId, addedNodeIds } = lastExpansion;

    // Hide added nodes
    for (const id of addedNodeIds) {
      if (graph.hasNode(id)) {
        graph.setNodeAttribute(id, 'hidden', true);
      }
    }

    // Note: we hide nodes rather than remove edges since mergeEdge
    // may have merged with existing edges. Hidden nodes effectively
    // remove their edges from the visible graph.

    // Mark node as not expanded
    if (graph.hasNode(nodeId)) {
      graph.setNodeAttribute(nodeId, 'expanded', false);
    }

    // Clear last expansion (single-level undo)
    setLastExpansion(null);

    syncMirror();
  }, [graph, lastExpansion, syncMirror]);

  /** Reset to seed view: hide all non-seed nodes, clear expanded flags, rerun layout. */
  const resetToSeedView = useCallback(() => {
    // Hide all non-seed nodes, reset seed visibility, clear expanded/dimming flags
    const seedIdSetForReset = new Set<string>();
    graph.forEachNode((id, attrs) => {
      if (!attrs.isSeed) {
        graph.setNodeAttribute(id, 'hidden', true);
      } else {
        seedIdSetForReset.add(id);
        // Un-hide all seed nodes before re-applying isolation
        graph.setNodeAttribute(id, 'hidden', false);
      }
      if (attrs.expanded) {
        graph.setNodeAttribute(id, 'expanded', false);
      }
      if (attrs.shouldDim) {
        graph.setNodeAttribute(id, 'shouldDim', false);
      }
    });

    // Re-apply min-connections filter after reset (mirrors populateSeedEdges logic)
    applyMinConnectionsFilter(graph, seedIdSetForReset, minSeedConnections);

    // Rerun force layout on seed nodes (100 ticks)
    try {
      forceLayout.assign(graph, {
        maxIterations: 100,
        settings: {
          attraction: 0.0005,
          repulsion: 0.1,
          gravity: 0.0001,
        },
      });
    } catch (err) {
      logger.error('useExpandCollapseGraph: seed layout failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Clear last expansion (nothing to undo)
    setLastExpansion(null);

    syncMirror(null);
  }, [graph, syncMirror, minSeedConnections]);

  return {
    graph,
    mirrorState,
    lastExpansion,
    handleNodeClick,
    handleUndo,
    selectNode,
    clearAllDimming,
    resetToSeedView,
    isNodeLoading,
  };
}
