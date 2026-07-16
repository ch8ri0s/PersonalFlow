// SPDX-License-Identifier: EUPL-1.2
// GRAPH SYNC CONTRACT: This hook is the ONLY writer of both graphology graph and React mirror state.
// Never mutate graph directly outside this hook.

/**
 * useExpandCollapseGraph — manages expand/collapse of nodes in the graphology
 * graph and keeps a lightweight React mirror state in sync for downstream
 * consumers (NodeDetailsPanel, GraphSidebar, GraphStatsPanel).
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { MultiGraph } from 'graphology';
import type { SigmaNodeAttributes } from './useGraphSeed';
import { sigmaNodeSize, sigmaNodeColor } from './useGraphSeed';
import { applyGraphFilters } from '../../components/RelationshipGraph/graphFilters';
import { logger } from '../../utils/logger';
import {
  type NetworkResponse,
  networkNodeToGraphNode,
  networkEdgeToGraphEdge,
  computeInitialPosition,
  bfsReachableFromSeeds,
  countVisibleEdges,
  countVisibleNodes,
  applyMinConnectionsFilter,
  collectExpandedNodeIds,
  relationEdgeIsCurrent,
  runLayeredLayout,
  runForceLayoutOnVisibleNodes,
  detectCommunities,
  markBridges,
  applyDegreeSizing,
  resetCommunityFingerprint,
  resetBridgeFingerprint,
} from './useExpandCollapseGraph.helpers';
import { kgRelationClient, relationDirectClient } from '../../ipc/clients';
import { useTagLayoutResize } from './useTagLayoutResize';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** UUID regex — matches both standard UUID (8-4-4-4-12) and legacy 32-char hex IDs. */
const UUID_RE =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32})$/i;

/**
 * Wire-format row returned by kg:relation:* IPC channels. Fields are
 * snake_case because they mirror SQL columns. Consumers must transform
 * to camelCase (e.g., `isCurrent`) before writing to the graphology graph.
 */
type RelationRow = {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  is_current?: boolean;
  properties?: Record<string, unknown>;
};

/**
 * Normalize a batch relation row to snake_case. `kgRelationClient` camelCase-
 * transforms responses, so a row may arrive with either `from_entity_id` or
 * `fromEntityId`; downstream code reads the snake_case shape declared above.
 */
function normalizeRelationRow(raw: Record<string, unknown>): RelationRow {
  return {
    from_entity_id: (raw.from_entity_id ?? raw.fromEntityId ?? '') as string,
    to_entity_id: (raw.to_entity_id ?? raw.toEntityId ?? '') as string,
    relation_type: (raw.relation_type ?? raw.relationType ?? '') as string,
    is_current: (raw.is_current ?? raw.isCurrent) as boolean | undefined,
    properties:
      raw.properties && typeof raw.properties === 'object'
        ? (raw.properties as Record<string, unknown>)
        : undefined,
  };
}

/** Fetch all relations for a list of seed IDs in chunks, returning a merged map. */
async function fetchSeedRelations(
  seedIds: string[],
  isCancelledFn: () => boolean
): Promise<Record<string, RelationRow[]>> {
  const BATCH_CHUNK = 1000;
  const mergedMap: Record<string, RelationRow[]> = {};
  for (let i = 0; i < seedIds.length; i += BATCH_CHUNK) {
    if (isCancelledFn()) return mergedMap;
    const chunk = seedIds.slice(i, i + BATCH_CHUNK);
    const batchResult = await kgRelationClient.getBatch({
      entity_ids: chunk,
    });
    if (!batchResult.success || !batchResult.data) {
      logger.error('useExpandCollapseGraph: batch relation fetch failed', {
        error: batchResult.error || 'No data',
      });
      continue;
    }
    const chunkMap = batchResult.data as Record<
      string,
      Record<string, unknown>[]
    >;
    for (const [key, rels] of Object.entries(chunkMap)) {
      mergedMap[key] = (Array.isArray(rels) ? rels : []).map(
        normalizeRelationRow
      );
    }
  }
  return mergedMap;
}

/** Compute hiddenNeighborCount for each seed node and set it as a graph attribute. */
function updateHiddenNeighborCounts(
  graph: import('graphology').MultiGraph,
  seedIdSet: Set<string>,
  mergedMap: Record<string, RelationRow[]>
): void {
  for (const seedId of seedIdSet) {
    if (!graph.hasNode(seedId)) continue;
    const rels = mergedMap[seedId];
    if (!rels) continue;
    const allNeighborIds = new Set<string>();
    for (const rel of rels) {
      const otherId =
        rel.from_entity_id === seedId ? rel.to_entity_id : rel.from_entity_id;
      if (otherId !== seedId) allNeighborIds.add(otherId);
    }
    const totalNeighbors = allNeighborIds.size;
    const visibleNeighbors = graph.degree(seedId);
    const hiddenCount = Math.max(0, totalNeighbors - visibleNeighbors);
    graph.setNodeAttribute(seedId, 'hiddenNeighborCount', hiddenCount);
  }
}

/** Merge seed-to-seed edges from a batch result map into the graph. */
function mergeSeedEdges(
  graph: import('graphology').MultiGraph,
  mergedMap: Record<string, RelationRow[]>,
  seedIdSet: Set<string>
): void {
  for (const relations of Object.values(mergedMap)) {
    for (const rel of relations) {
      const from = rel.from_entity_id;
      const to = rel.to_entity_id;
      if (from === to) continue; // skip self-referential edges
      if (!seedIdSet.has(from) || !seedIdSet.has(to)) continue;
      if (!graph.hasNode(from) || !graph.hasNode(to)) continue;
      try {
        graph.mergeEdge(from, to, {
          relationType: rel.relation_type,
          label: rel.relation_type.replaceAll('_', ' '),
          hidden: false,
          isCurrent: relationEdgeIsCurrent(rel),
        });
      } catch {
        // duplicate edge in multigraph — ignore
      }
    }
  }
}

// ── Constants ──────────────────────────────────────────────────────────────────

/** Default minimum seed-to-seed connections to show a node (overridden by prop).
 * 0 = no filter (show everything). The component layer (SigmaGraphCanvas) passes
 * the user's chosen value from the store and handles the "< 50 nodes → no filter" rule. */
export const DEFAULT_MIN_SEED_CONNECTIONS = 0;
/** Maximum neighbors revealed per expand click */
const MAX_NEIGHBORS = 20;

// ── Types ──────────────────────────────────────────────────────────────────────

export interface GraphMirrorState {
  visibleNodeCount: number;
  visibleEdgeCount: number;
  selectedNodeId: string | null;
  expandedNodeIds: Set<string>;
  seedEdgesLoaded: boolean;
  /** Incremented whenever a full layout recalculation runs — signals camera needs reset */
  layoutVersion: number;
}

export interface LastExpansion {
  nodeId: string;
  addedNodeIds: string[];
  addedEdgeIds: string[];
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

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useExpandCollapseGraph({
  seedNodes,
  filterOptions,
  minSeedConnections = DEFAULT_MIN_SEED_CONNECTIONS,
}: UseExpandCollapseGraphOptions): UseExpandCollapseGraphReturn {
  // Stable graph instance — recreated only when seedNodes identity changes.
  // Reset community fingerprint so detectCommunities re-runs on the new graph.
  const graph = useMemo(() => {
    resetCommunityFingerprint();
    resetBridgeFingerprint();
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

  // Stable ref to latest filterOptions — avoids stale closure in layout callbacks
  const filterOptionsRef = useRef(filterOptions);
  useEffect(() => {
    filterOptionsRef.current = filterOptions;
  }, [filterOptions]);

  const [mirrorState, setMirrorState] = useState<GraphMirrorState>({
    visibleNodeCount: seedNodes.length,
    visibleEdgeCount: 0,
    selectedNodeId: null,
    expandedNodeIds: new Set<string>(),
    seedEdgesLoaded: false,
    layoutVersion: 0,
  });

  // Ref-based gate for the re-apply effect. Unlike mirrorState.seedEdgesLoaded
  // (which is async state), this ref updates synchronously during render so the
  // re-apply effect never fires on a new graph before edges are fetched —
  // regardless of async state-batching between effects.
  const seedEdgesLoadedRef = useRef(false);
  const prevGraphRef = useRef<MultiGraph | null>(null);
  if (prevGraphRef.current !== graph) {
    // Synchronous reset during render — before any effects run.
    prevGraphRef.current = graph;
    seedEdgesLoadedRef.current = false;
  }

  // Keep mirrorState in sync with graph changes (cosmetic reset — ref is the real gate).
  useEffect(() => {
    setMirrorState({
      visibleNodeCount: graph.order,
      visibleEdgeCount: 0,
      selectedNodeId: null,
      expandedNodeIds: new Set<string>(),
      seedEdgesLoaded: false,
      layoutVersion: 0,
    });
  }, [graph]);

  const [lastExpansion, setLastExpansion] = useState<LastExpansion | null>(
    null
  );

  /** Sync mirror state from the current graph (defined early for use by useEffect). */
  const syncMirror = useCallback(
    (
      selectedNodeId?: string | null,
      seedEdgesLoaded?: boolean,
      bumpLayout = false
    ) => {
      const activeFilter = filterOptionsRef.current?.filterByRelationType;
      setMirrorState((prev) => ({
        visibleNodeCount: countVisibleNodes(graph, activeFilter),
        visibleEdgeCount: countVisibleEdges(graph, activeFilter),
        selectedNodeId:
          selectedNodeId !== undefined ? selectedNodeId : prev.selectedNodeId,
        expandedNodeIds: collectExpandedNodeIds(graph),
        seedEdgesLoaded:
          seedEdgesLoaded !== undefined
            ? seedEdgesLoaded
            : prev.seedEdgesLoaded,
        layoutVersion: bumpLayout ? prev.layoutVersion + 1 : prev.layoutVersion,
      }));
    },
    [graph]
  );

  // ── Mode-Switch Layout Re-run ──────────────────────────────────────────────
  // When the filter mode switches between Tags and All/Work, re-run layout
  // so the graph reorganises without losing expansion state.
  const isTagsMode =
    filterOptions?.filterByRelationType?.includes('tagged_with') ?? false;
  const prevIsTagsModeRef = useRef(isTagsMode);
  useEffect(() => {
    const wasTagsMode = prevIsTagsModeRef.current;
    prevIsTagsModeRef.current = isTagsMode;
    // Only re-layout on actual mode change (not on initial mount)
    if (wasTagsMode === isTagsMode) return;
    if (graph.order === 0) return;

    // Un-hide all seed nodes on every mode switch — stale hidden state from the
    // previous mode must be cleared before re-layout or re-filter runs.
    graph.forEachNode((id, attrs) => {
      if (attrs.isSeed) {
        graph.setNodeAttribute(id, 'hidden', false);
      }
    });

    if (isTagsMode) {
      try {
        runLayeredLayout(graph);
      } catch (err) {
        logger.error(
          'useExpandCollapseGraph: mode-switch layered layout failed',
          {
            error: err instanceof Error ? err.message : String(err),
          }
        );
      }
    } else {
      // Switching back to all/work mode — restore a circular spread instantly.
      const nodeIds: string[] = [];
      graph.forEachNode((id) => nodeIds.push(id));
      const total = Math.max(nodeIds.length, 1);
      nodeIds.forEach((id, i) => {
        const angle = (2 * Math.PI * i) / total;
        graph.setNodeAttribute(id, 'x', 50 + 40 * Math.cos(angle));
        graph.setNodeAttribute(id, 'y', 50 + 40 * Math.sin(angle));
      });
    }
    detectCommunities(graph);
    syncMirror(undefined, undefined, true);
  }, [isTagsMode, graph, syncMirror]);

  // Resize-responsive tag layout: refit the layered bands to the new
  // viewport aspect when the window resizes (see useTagLayoutResize).
  useTagLayoutResize(graph, filterOptionsRef, syncMirror);

  // ── Seed Edge Population ───────────────────────────────────────────────────
  // Fetch all relations for seed nodes in a single batch call, then add only
  // seed-to-seed edges. Replaces the previous N+1 per-seed network loop.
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

      let mergedMap: Record<string, RelationRow[]> = {};
      try {
        // Filter to valid IDs (standard UUID or legacy 32-char hex)
        const validSeedIds = seedNodeIds.filter((id) => UUID_RE.test(id));

        mergedMap = await fetchSeedRelations(validSeedIds, () => cancelled);
        if (cancelled) return;

        mergeSeedEdges(graph, mergedMap, seedIdSet);
      } catch (err) {
        logger.error('useExpandCollapseGraph: seed edge population failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }

      if (!cancelled) {
        const isTagMode =
          filterOptionsRef.current?.filterByRelationType?.includes(
            'tagged_with'
          ) === true;

        applyMinConnectionsFilter(
          graph,
          seedIdSet,
          minSeedConnections,
          isTagMode,
          filterOptionsRef.current?.filterByRelationType
        );

        if (isTagMode) {
          // Tag mode: layered layout (Y-bands) instead of force
          try {
            runLayeredLayout(graph);
          } catch (err) {
            logger.error(
              'useExpandCollapseGraph: initial tag layered layout failed',
              { error: err instanceof Error ? err.message : String(err) }
            );
          }
        } else if (graph.size > 0) {
          // All/Work modes: run ForceAtlas2 only on visible (non-hidden) nodes
          // so hidden nodes don't occupy space in the force simulation.
          try {
            runForceLayoutOnVisibleNodes(graph);
            logger.debug(
              `ForceAtlas2 seed layout on visible nodes (${countVisibleNodes(graph)} of ${graph.order} total)`
            );
          } catch (err) {
            logger.error(
              'useExpandCollapseGraph: ForceAtlas2 seed layout failed',
              { error: err instanceof Error ? err.message : String(err) }
            );
          }
        }

        detectCommunities(graph);
        markBridges(graph);
        applyDegreeSizing(graph);

        // Compute hiddenNeighborCount for each seed node so the nodeReducer
        // can display +N badges.
        updateHiddenNeighborCounts(graph, seedIdSet, mergedMap);

        // Mark edges loaded via ref BEFORE calling syncMirror so the re-apply
        // effect that triggers on the resulting mirrorState.seedEdgesLoaded
        // sees seedEdgesLoadedRef.current = true immediately.
        seedEdgesLoadedRef.current = true;
        syncMirror(undefined, true, true);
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
  // Only runs after seed edges are already populated.
  // Uses seedEdgesLoadedRef (a ref, not state) as the gate so we never fire
  // on a new graph instance before edges are fetched, regardless of async state
  // batching between the graph-reset effect and the mode-switch layout effect.
  useEffect(() => {
    if (!seedEdgesLoadedRef.current) return;

    const seedIdSet = new Set<string>();
    // First un-hide all seed nodes, then re-apply the filter fresh
    graph.forEachNode((id, attrs) => {
      if (attrs.isSeed) {
        seedIdSet.add(id);
        graph.setNodeAttribute(id, 'hidden', false);
      }
    });

    const isTagModeForFilter =
      filterOptionsRef.current?.filterByRelationType?.includes(
        'tagged_with'
      ) === true;
    applyMinConnectionsFilter(
      graph,
      seedIdSet,
      minSeedConnections,
      isTagModeForFilter,
      filterOptionsRef.current?.filterByRelationType
    );

    if (isTagModeForFilter) {
      runLayeredLayout(graph);
      syncMirror(undefined, undefined, true);
    } else {
      // Re-run ForceAtlas2 on visible nodes so the layout adapts to the
      // new set of visible nodes (hidden nodes no longer occupy space).
      try {
        runForceLayoutOnVisibleNodes(graph);
      } catch (err) {
        logger.error('useExpandCollapseGraph: ForceAtlas2 re-layout failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
      syncMirror(undefined, undefined, true);
    }
    // mirrorState.seedEdgesLoaded is the React-state trigger for this effect.
    // seedEdgesLoadedRef.current is the synchronous gate (read inside effect body).
    // isTagsMode is included so this re-fires on mode switch (stale hidden state is cleared above).
  }, [
    graph,
    minSeedConnections,
    mirrorState.seedEdgesLoaded,
    syncMirror,
    isTagsMode,
  ]);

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
   * Run partial force layout — pin existing nodes, simulate 50 ticks.
   * In Tags mode: runs layered layout instead (Y-bands + horizontal repulsion).
   * In All/Work mode: Company nodes get higher mass to act as gravity wells.
   */
  const runPartialLayout = useCallback(
    (existingNodeIds: Set<string>) => {
      // Pin existing nodes and run a short force layout to spread new nodes
      // away from their parent (prevents contact-company overlap).
      try {
        // Pin existing nodes by giving them very high mass
        graph.forEachNode((id) => {
          graph.setNodeAttribute(id, 'fixed', existingNodeIds.has(id));
        });
        runForceLayoutOnVisibleNodes(graph);
        // Unpin all nodes after layout
        graph.forEachNode((id) => {
          graph.removeNodeAttribute(id, 'fixed');
        });
      } catch (err) {
        logger.error('useExpandCollapseGraph: partial layout failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
      detectCommunities(graph);
      markBridges(graph);
      applyDegreeSizing(graph);
    },
    [graph]
  );

  // ── Expand ─────────────────────────────────────────────────────────────────

  // Mutex ref — prevents concurrent expand clicks from creating stale pin sets
  const expandingRef = useRef(false);
  // Unmount ref — used to bail out of async expand after component unmount
  const mountedRef = useRef(true);
  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const expandNode = useCallback(
    async (nodeId: string) => {
      if (!graph.hasNode(nodeId)) return;

      // Already loading? Skip.
      if (graph.getNodeAttribute(nodeId, 'loadingNeighbors')) return;

      // Mutex — skip if another expand is already in progress
      if (expandingRef.current) return;
      expandingRef.current = true;

      // Mark loading
      graph.setNodeAttribute(nodeId, 'loadingNeighbors', true);
      syncMirror();

      try {
        const result = await relationDirectClient.network(nodeId, 1);
        if (!mountedRef.current) return;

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

        // Add/unhide neighbor nodes
        for (let i = 0; i < cappedNeighbors.length; i++) {
          const nn = cappedNeighbors[i];
          const nId = nn.entity.id;

          if (graph.hasNode(nId)) {
            // Existing node: unhide
            graph.setNodeAttribute(nId, 'hidden', false);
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
          if (edge.source === edge.target) continue; // skip self-referential edges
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

        // Update analytics and sync immediately so the graph renders without delay
        if (addedNodeIds.length > 0) {
          runPartialLayout(existingNodeIds);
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
      } finally {
        expandingRef.current = false;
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

    // Rerun layout on seed nodes — mode-aware
    const isTagsModeReset =
      filterOptionsRef.current?.filterByRelationType?.includes('tagged_with') ??
      false;

    // Re-apply min-connections filter after reset (mirrors populateSeedEdges logic)
    applyMinConnectionsFilter(
      graph,
      seedIdSetForReset,
      minSeedConnections,
      isTagsModeReset,
      filterOptionsRef.current?.filterByRelationType
    );

    if (isTagsModeReset) {
      try {
        runLayeredLayout(graph);
      } catch (err) {
        logger.error('useExpandCollapseGraph: seed layered layout failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } else {
      // All/Work mode — run ForceAtlas2 on visible nodes only
      try {
        runForceLayoutOnVisibleNodes(graph);
      } catch (err) {
        logger.error('useExpandCollapseGraph: seed layout failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    detectCommunities(graph);
    markBridges(graph);
    applyDegreeSizing(graph);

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
