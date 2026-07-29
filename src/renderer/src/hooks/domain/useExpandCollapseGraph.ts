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
  runForceLayoutOnVisibleNodes,
  detectCommunities,
  markBridges,
  applyDegreeSizing,
  resetCommunityFingerprint,
  resetBridgeFingerprint,
} from './useExpandCollapseGraph.helpers';
import { summarizeDeclutterSurvivors } from './graphDeclutterPolicy';
import { relationDirectClient } from '../../ipc/clients';
import {
  type RelationRow,
  UUID_RE,
  fetchSeedRelations,
  makeModeNeighborFilter,
  mergeSeedEdges,
  updateHiddenNeighborCounts,
} from './useExpandCollapseGraph.seedEdges';
import {
  type GraphNodeMode,
  computeSeedSignature,
  createGraphPositionCache,
  refreshCachedPositions,
} from './useExpandCollapseGraph.positionCache';
import { layoutOrRestoreSeedPositions } from './useExpandCollapseGraph.seedLayout';

// ── Constants ──────────────────────────────────────────────────────────────────

/** Default minimum seed-to-seed connections to show a node (overridden by prop).
 * 0 = no filter (show everything). The component layer (SigmaGraphCanvas) passes
 * the user's chosen value from the store and handles the "< 50 nodes → no filter" rule. */
export const DEFAULT_MIN_SEED_CONNECTIONS = 0;
/** Maximum neighbors revealed per expand click */
const MAX_NEIGHBORS = 20;

/**
 * Resolve the active graph node mode. The explicit `viewMode` option is
 * authoritative (Story 61.2 — `uiStore.graphViewMode` is the single source).
 *
 * The relation-type sniff below only covers callers that pass neither a mode
 * nor a filter — today that is just the focused-entity path
 * (`centerEntityId`), which is deliberately not mode-scoped and therefore
 * always resolves to the default. It is kept as defence for future callers,
 * not because any live path depends on it.
 */
function resolveGraphNodeMode(
  viewMode: GraphNodeMode | undefined,
  filterByRelationType: string[] | undefined
): GraphNodeMode {
  if (viewMode) return viewMode;
  // Legacy fallback for callers that predate the explicit `viewMode` prop
  // (direct hook tests). `KnowledgeGraphView` always supplies the mode now,
  // INCLUDING on the focused-entity path: the classic Network page seeds its
  // relation checkboxes with `['works_at','tagged_with']`, so deriving the mode
  // from them resolved every focused ego-network to `tagLinked` by default —
  // which, since Story 61.2 added the mode allowlists, silently stripped every
  // `works_at` edge and Company from a graph the toggle labelled "Companies".
  return filterByRelationType?.includes('tagged_with') === true
    ? 'tagLinked'
    : 'workRelationships';
}

// ── Types ──────────────────────────────────────────────────────────────────────

/**
 * Post-prune tally the empty-state decision consumes (Story 61.5).
 *
 * Read off the graphology graph the declutter policy itself writes, never off
 * Sigma: Sigma can only be measured while the canvas is mounted, and the
 * decision is what unmounts the canvas.
 */
export interface DeclutterMirrorSummary {
  /** The mode this summary was computed under. */
  mode: GraphNodeMode;
  /** Seed hub nodes still visible in graphology. */
  hubSurvivorCount: number;
  /** Seed Contact nodes still visible in graphology. */
  contactSurvivorCount: number;
  /** False when the seed-edge fetch failed or was truncated — see below. */
  edgesComplete: boolean;
  /** True while this graph is a focused ego network (policy did not run). */
  isFocusedNetwork: boolean;
}

export interface GraphMirrorState {
  visibleNodeCount: number;
  visibleEdgeCount: number;
  selectedNodeId: string | null;
  expandedNodeIds: Set<string>;
  seedEdgesLoaded: boolean;
  /**
   * Survivor tally after the declutter policy ran, or `null` before the first
   * run. `null` is "not measured yet", never "nothing survived".
   */
  declutter: DeclutterMirrorSummary | null;
  /** Incremented whenever a full layout recalculation runs — signals camera needs reset */
  layoutVersion: number;
  /**
   * True once the seed layout has FROZEN for the current graph (Story 61.3).
   * `layoutVersion` is not a settle signal — it is also bumped by the
   * mode-switch, min-connections re-apply and tag-resize paths — so the focus
   * queue needs this dedicated flag.
   */
  layoutSettled: boolean;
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
  /**
   * Active graph node mode (Story 61.2). Authoritative when given; only direct
   * hook callers omit it, falling back to the relation-type sniff.
   */
  viewMode?: GraphNodeMode;
  /**
   * Whether this graph may use the per-mode position cache (Story 61.2).
   * The cache holds ONE entry per mode, so a graph that is not the mode's full
   * seed — the focused-entity 2-hop network — must not write to it. Defaults to
   * "cacheable when a mode was supplied" for callers that don't set it.
   */
  layoutCacheEnabled?: boolean;
  /**
   * True while this graph is the focused-entity 2-hop network (Story 61.5).
   * Explicit, never sniffed from the filters: the declutter policy must not run
   * on a curated ego network, and a wrong guess blanks the whole canvas.
   */
  isFocusedNetwork?: boolean;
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
  viewMode,
  layoutCacheEnabled,
  isFocusedNetwork = false,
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
    declutter: null,
    layoutVersion: 0,
    layoutSettled: false,
  });

  // Ref-based gate for the re-apply effect. Unlike mirrorState.seedEdgesLoaded
  // (which is async state), this ref updates synchronously during render so the
  // re-apply effect never fires on a new graph before edges are fetched —
  // regardless of async state-batching between effects.
  const seedEdgesLoadedRef = useRef(false);
  /** Was the seed-edge fetch for THIS graph complete? Story 61.5 — a failed or
   * truncated fetch makes every hub look empty, so nothing may be pruned and no
   * empty state may be claimed. */
  const seedEdgesCompleteRef = useRef(true);
  /** Has the declutter policy run at least once on this graph? Before that the
   * survivor tally is "not measured", not "everything survived". */
  const declutterRanRef = useRef(false);
  const prevGraphRef = useRef<MultiGraph | null>(null);
  if (prevGraphRef.current !== graph) {
    // Synchronous reset during render — before any effects run.
    prevGraphRef.current = graph;
    seedEdgesLoadedRef.current = false;
    seedEdgesCompleteRef.current = true;
    declutterRanRef.current = false;
  }

  /** Explicit focused-network flag, mirrored for the async layout callbacks. */
  const isFocusedNetworkRef = useRef(isFocusedNetwork);
  isFocusedNetworkRef.current = isFocusedNetwork;

  // ── Active mode (Story 61.2) ───────────────────────────────────────────────
  // Assigned during render (like prevGraphRef above) so every effect and async
  // callback in this hook reads the mode of the commit that scheduled it.
  const graphNodeMode = resolveGraphNodeMode(
    viewMode,
    filterOptions?.filterByRelationType
  );
  const graphNodeModeRef = useRef(graphNodeMode);
  graphNodeModeRef.current = graphNodeMode;
  const isTagsMode = graphNodeMode === 'tagLinked';

  /**
   * Run the mode's declutter policy — unless the seed-edge fetch was incomplete
   * (Story 61.5). A failed or truncated fetch is not evidence of an empty
   * topology; pruning on it would hide the user's whole graph.
   */
  const runDeclutterPolicy = useCallback(
    (target: MultiGraph, seedIdSet: Set<string>, mode: GraphNodeMode) => {
      if (!seedEdgesCompleteRef.current) return;
      applyMinConnectionsFilter(
        target,
        seedIdSet,
        mode,
        isFocusedNetworkRef.current
      );
      declutterRanRef.current = true;
    },
    []
  );

  // Keep mirrorState in sync with graph changes (cosmetic reset — ref is the real gate).
  useEffect(() => {
    setMirrorState({
      visibleNodeCount: graph.order,
      visibleEdgeCount: 0,
      selectedNodeId: null,
      expandedNodeIds: new Set<string>(),
      seedEdgesLoaded: false,
      declutter: null,
      layoutVersion: 0,
      layoutSettled: false,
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
      bumpLayout = false,
      layoutSettled?: boolean
    ) => {
      const activeFilter = filterOptionsRef.current?.filterByRelationType;
      const showOnlyCurrentEmployment =
        filterOptionsRef.current?.showOnlyCurrentEmployment;
      const mode = graphNodeModeRef.current;
      const declutter: DeclutterMirrorSummary | null = declutterRanRef.current
        ? {
            mode,
            ...summarizeDeclutterSurvivors(graph, mode),
            edgesComplete: seedEdgesCompleteRef.current,
            isFocusedNetwork: isFocusedNetworkRef.current,
          }
        : null;
      setMirrorState((prev) => ({
        visibleNodeCount: countVisibleNodes(
          graph,
          activeFilter,
          showOnlyCurrentEmployment
        ),
        visibleEdgeCount: countVisibleEdges(
          graph,
          activeFilter,
          showOnlyCurrentEmployment
        ),
        selectedNodeId:
          selectedNodeId !== undefined ? selectedNodeId : prev.selectedNodeId,
        expandedNodeIds: collectExpandedNodeIds(graph),
        seedEdgesLoaded:
          seedEdgesLoaded !== undefined
            ? seedEdgesLoaded
            : prev.seedEdgesLoaded,
        declutter,
        layoutVersion: bumpLayout ? prev.layoutVersion + 1 : prev.layoutVersion,
        layoutSettled:
          layoutSettled !== undefined ? layoutSettled : prev.layoutSettled,
      }));
    },
    [graph]
  );

  // "Show past employment" toggle (Story 61.1, AC6) is a visual-only filter —
  // SigmaGraphCanvas already re-renders on any filterOptions change (its own
  // effect calls sigma.refresh()), but visibleNodeCount/visibleEdgeCount live
  // in this hook's separate mirrorState and only update when syncMirror runs.
  // Re-sync on toggle flips so counts (e.g. GraphControls' reset-to-seed
  // threshold) don't go stale.
  const showOnlyCurrentEmployment = filterOptions?.showOnlyCurrentEmployment;
  const prevShowOnlyCurrentEmploymentRef = useRef(showOnlyCurrentEmployment);
  useEffect(() => {
    if (prevShowOnlyCurrentEmploymentRef.current === showOnlyCurrentEmployment)
      return;
    prevShowOnlyCurrentEmploymentRef.current = showOnlyCurrentEmployment;
    if (!seedEdgesLoadedRef.current) return;
    syncMirror();
  }, [showOnlyCurrentEmployment, syncMirror]);

  /** Per-mode frozen positions. Lives on the hook, NOT on `graph` — the graph
   * is rebuilt from scratch on every mode switch (see the `useMemo` above). */
  const positionCacheRef = useRef(createGraphPositionCache());
  /** The cache holds ONE entry per mode, so only mode-scoped seeds may use it.
   * The focused-entity path (`centerEntityId`) seeds a small curated 2-hop
   * network under the SAME mode as the full graph — caching it would evict the
   * full graph's entry and force a full re-layout on exit-focus, defeating AC3
   * on the most common interaction. It is gated by its own flag rather than by
   * "no mode supplied": the mode must stay authoritative there too, or the
   * focused graph silently runs under the other mode's allowlists. */
  const resolvedCacheable = layoutCacheEnabled ?? viewMode !== undefined;
  const cacheableRef = useRef(resolvedCacheable);
  cacheableRef.current = resolvedCacheable;
  /** Set by `finishSeedPopulation`; consumed by the min-connections re-apply
   * effect so it never immediately undoes a fresh (or restored) seed layout. */
  const skipReapplyLayoutRef = useRef(false);
  /** The mode `graph` was actually seeded under. A mode switch changes
   * `graphNodeMode` immediately but re-seeds asynchronously, so for a few
   * commits the two disagree — see the guard in the min-connections effect. */
  const seededModeRef = useRef<GraphNodeMode | null>(null);
  /** Seed-signature INPUTS of the current graph (id-set + merged edge count),
   * kept instead of the finished string so later re-layouts can re-key on the
   * live min-connections threshold. Refreshing under the seed-time signature
   * would file positions laid out for threshold B under the key for threshold
   * A — which then reads as a hit once A is selected again. */
  const seedSignatureBaseRef = useRef<{
    ids: string[];
    edgeCount: number;
  } | null>(null);
  /** Cache key for the current graph at `threshold`, or `null` before seeding. */
  const seedSignatureFor = useCallback((threshold: number): string | null => {
    const base = seedSignatureBaseRef.current;
    return base
      ? computeSeedSignature(base.ids, base.edgeCount, threshold)
      : null;
  }, []);
  /** Threshold the re-apply effect last ran under. The effect also fires on
   * mode and graph changes, and only a genuine threshold change justifies the
   * synchronous ForceAtlas2 pass below. */
  const prevMinSeedConnectionsRef = useRef(minSeedConnections);

  // ── Mode-Switch Cleanup ────────────────────────────────────────────────────
  // A mode switch re-seeds the graph (useGraphSeed refetches on viewMode
  // change → new seedNodes → new MultiGraph → the seed effect below lays out
  // or restores from cache). So this effect no longer runs a layout of its
  // own: the circle/layered overwrite it used to do was the first of the two
  // layouts every mode switch ran, and it would clobber restored positions.
  // It only clears stale per-mode hidden state and bumps the layout version.
  const prevIsTagsModeRef = useRef(isTagsMode);
  useEffect(() => {
    const wasTagsMode = prevIsTagsModeRef.current;
    prevIsTagsModeRef.current = isTagsMode;
    // Only act on an actual mode change (not on initial mount)
    if (wasTagsMode === isTagsMode) return;
    if (graph.order === 0) return;

    // NOTE: no un-hide here. It used to clear stale per-mode hidden state so
    // the min-connections effect could re-filter, but that effect now waits for
    // the re-seed (`seededModeRef` guard) — leaving nobody to re-hide. Un-hiding
    // would flash every previously-hidden node of the OUTGOING mode's graph for
    // the whole duration of the re-seed fetch. The incoming graph is a fresh
    // `MultiGraph` that gets filtered from scratch, so there is no stale state
    // to clear; and if the re-seed never lands, the outgoing graph's own hidden
    // state is still the one that matches its own data.
    detectCommunities(graph);
    syncMirror(undefined, undefined, true);
  }, [isTagsMode, graph, syncMirror]);

  // ── Seed Edge Population ───────────────────────────────────────────────────
  // Fetch all relations for seed nodes in a single batch call, then add only
  // seed-to-seed edges. Replaces the previous N+1 per-seed network loop.
  useEffect(() => {
    if (seedNodes.length === 0) return;
    let cancelled = false;
    let chunkedLayoutHandle: { cancel: () => void } | null = null;

    // The seed layout is (re)starting — nothing is frozen yet (Story 61.3).
    setMirrorState((prev) =>
      prev.layoutSettled ? { ...prev, layoutSettled: false } : prev
    );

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

        const seedRelations = await fetchSeedRelations(
          validSeedIds,
          () => cancelled
        );
        if (cancelled) return;
        mergedMap = seedRelations.relationsBySeedId;
        seedEdgesCompleteRef.current = seedRelations.complete;

        mergeSeedEdges(graph, mergedMap, seedIdSet, graphNodeModeRef.current);
      } catch (err) {
        seedEdgesCompleteRef.current = false;
        logger.error('useExpandCollapseGraph: seed edge population failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }

      if (cancelled) return;

      const mode = graphNodeModeRef.current;

      runDeclutterPolicy(graph, seedIdSet, mode);

      /** Run once layout has settled (synchronously for Tag mode, after the
       * chunked FA2 budget completes for Company/All/Work mode) — mirrors the
       * post-layout pipeline every seed-load path used to run inline. */
      const finishSeedPopulation = () => {
        if (cancelled) return;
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
        // The min-connections re-apply effect fires on the state change below;
        // it must not re-run ForceAtlas2 over the layout that just settled.
        skipReapplyLayoutRef.current = true;
        seededModeRef.current = mode;
        // layoutSettled=true is the focus queue's drain signal (Story 61.3):
        // positions are final from here until an explicit re-layout trigger.
        syncMirror(undefined, true, true, true);
      };

      // Per-mode position cache (Story 61.2). The signature covers the seed
      // id-set, the merged edge count AND the min-connections threshold, so a
      // relation added between two already-seeded nodes invalidates the entry
      // (sizing is edge-derived), and so does a threshold changed while a
      // different mode was on screen (the layout is computed for the visible
      // set, which the threshold decides).
      seedSignatureBaseRef.current = {
        ids: seedNodeIds,
        edgeCount: graph.size,
      };
      const seedSignature = computeSeedSignature(
        seedNodeIds,
        graph.size,
        minSeedConnections
      );

      chunkedLayoutHandle = layoutOrRestoreSeedPositions(graph, {
        cache: positionCacheRef.current,
        cacheable: cacheableRef.current,
        mode,
        signature: seedSignature,
        onFrame: () => {
          // Keep the canvas live while layout is still settling.
          if (!cancelled) syncMirror();
        },
        onSettled: finishSeedPopulation,
      });
    };

    void populateSeedEdges();
    return () => {
      cancelled = true;
      chunkedLayoutHandle?.cancel();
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

    // The mode changed but the re-seed has not landed yet: `useGraphSeed`
    // refetches asynchronously, so `graph` is still the OUTGOING mode's graph
    // while `graphNodeMode` is already the incoming one. Filtering that graph
    // under the incoming mode's rules can hide every node (a tag graph has no
    // `works_at` edges), and the synchronous ForceAtlas2 pass below would burn
    // the main thread on a graph that is about to be replaced. Wait for the
    // re-seed — it lays out or restores from cache on its own.
    if (seededModeRef.current !== graphNodeModeRef.current) return;

    // The seed effect flips `seedEdgesLoaded` immediately after its layout
    // settles (or after cached positions were restored), which fires this
    // effect. Re-running ForceAtlas2 there would undo that layout — and on a
    // cache hit it would move nodes away from the very positions that were
    // cached, so returning to the mode would restore a layout the user never
    // saw. Skip the layout for that one run; a later `minSeedConnections`
    // change still re-lays out normally (Story 61.2, AC3).
    const skipLayout = skipReapplyLayoutRef.current;
    skipReapplyLayoutRef.current = false;

    // This effect also fires on mode and graph changes, not just threshold
    // ones. Toggling A→B→A before the re-seed lands passes the guard above
    // (the on-screen graph IS mode A again) and would otherwise burn a
    // synchronous ForceAtlas2 pass on the main thread AND overwrite mode A's
    // frozen cached positions with a fresh layout the user never asked for.
    // Only a genuine threshold change earns a re-layout.
    const minConnectionsChanged =
      prevMinSeedConnectionsRef.current !== minSeedConnections;
    prevMinSeedConnectionsRef.current = minSeedConnections;

    const seedIdSet = new Set<string>();
    // First un-hide all seed nodes, then re-apply the filter fresh
    graph.forEachNode((id, attrs) => {
      if (attrs.isSeed) {
        seedIdSet.add(id);
        graph.setNodeAttribute(id, 'hidden', false);
      }
    });

    const mode = graphNodeModeRef.current;
    runDeclutterPolicy(graph, seedIdSet, mode);

    if (!skipLayout && minConnectionsChanged) {
      // Re-run ForceAtlas2 on visible nodes so the layout adapts to the
      // new set of visible nodes (hidden nodes no longer occupy space).
      try {
        runForceLayoutOnVisibleNodes(graph, mode);
      } catch (err) {
        logger.error('useExpandCollapseGraph: ForceAtlas2 re-layout failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
      // This re-layout is now what the user sees — keep the cache honest.
      if (cacheableRef.current) {
        refreshCachedPositions(
          positionCacheRef.current,
          mode,
          seedSignatureFor(minSeedConnections),
          graph
        );
      }
    }
    // Visibility just changed, and tag-hub radius counts only VISIBLE tagged
    // contacts — without this the hubs keep the previous threshold's counts.
    applyDegreeSizing(graph);
    syncMirror(undefined, undefined, true);
    // mirrorState.seedEdgesLoaded is the React-state trigger for this effect.
    // seedEdgesLoadedRef.current is the synchronous gate (read inside effect body).
    // isTagsMode is included so this re-fires on mode switch (stale hidden state is cleared above).
  }, [
    graph,
    minSeedConnections,
    mirrorState.seedEdgesLoaded,
    syncMirror,
    isTagsMode,
    seedSignatureFor,
    runDeclutterPolicy,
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
        // Mode-aware like every other layout call site (Story 61.2) — without
        // it an expansion in Tag mode relaxes the tag tuning back to Company
        // physics for the whole visible graph.
        runForceLayoutOnVisibleNodes(graph, graphNodeModeRef.current);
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
        // Story 61.2: an expansion must not inject nodes the active mode does
        // not render (in Tag mode, a contact's employer).
        const { allowedRelations, isAllowedNeighbor } = makeModeNeighborFilter(
          graphNodeModeRef.current,
          network.edges,
          nodeId
        );
        const neighborNodes = network.nodes.filter(
          (n) =>
            n.entity.id !== nodeId &&
            isAllowedNeighbor(n.entity.id, n.entity.type)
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
            (!allowedRelations || allowedRelations.includes(e.relationType)) &&
            ((e.from === nodeId && cappedNeighborIds.has(e.to)) ||
              (e.to === nodeId && cappedNeighborIds.has(e.from)))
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
    const modeForReset = graphNodeModeRef.current;

    // Re-apply the declutter policy after reset (mirrors populateSeedEdges).
    runDeclutterPolicy(graph, seedIdSetForReset, modeForReset);

    // Both modes run ForceAtlas2 on visible nodes only (Story 61.2 — Tag mode
    // no longer has a layered-band layout to fall back to).
    try {
      runForceLayoutOnVisibleNodes(graph, modeForReset);
    } catch (err) {
      logger.error('useExpandCollapseGraph: seed layout failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Reset produced the positions the user now sees — make the cache agree,
    // or a mode round-trip would restore the pre-reset layout.
    if (cacheableRef.current) {
      refreshCachedPositions(
        positionCacheRef.current,
        modeForReset,
        seedSignatureFor(minSeedConnections),
        graph
      );
    }

    detectCommunities(graph);
    markBridges(graph);
    applyDegreeSizing(graph);

    // Clear last expansion (nothing to undo)
    setLastExpansion(null);

    syncMirror(null);
  }, [
    graph,
    syncMirror,
    minSeedConnections,
    seedSignatureFor,
    runDeclutterPolicy,
  ]);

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
