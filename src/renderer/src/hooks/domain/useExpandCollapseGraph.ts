// SPDX-License-Identifier: EUPL-1.2
// GRAPH SYNC CONTRACT: This hook is the ONLY writer of both graphology graph and React mirror state.
// Never mutate graph directly outside this hook.

/**
 * useExpandCollapseGraph — owns the graphology graph (seed population, layout,
 * declutter, selection dimming and reset) and keeps a lightweight React mirror
 * state in sync for downstream consumers (GraphRail, GraphStatsPanel,
 * NodeDetailOverlay).
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { MultiGraph } from 'graphology';
import type { SigmaNodeAttributes } from './useGraphSeed';
import { logger } from '../../utils/logger';
import {
  countVisibleEdges,
  countVisibleNodes,
  applyDeclutterPolicy,
  runForceLayoutOnVisibleNodes,
  detectCommunities,
  markBridges,
  applyDegreeSizing,
  resetCommunityFingerprint,
  resetBridgeFingerprint,
  markIsolate,
  clearIsolate,
  clearDimming,
  dimOutsideNeighborhood,
} from './useExpandCollapseGraph.helpers';
import { summarizeDeclutterSurvivors } from './graphDeclutterPolicy';
import {
  type RelationRow,
  UUID_RE,
  fetchSeedRelations,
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
import { carrySurvivingPositions } from './useExpandCollapseGraph.carryOver';

// ── Constants ──────────────────────────────────────────────────────────────────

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
  // INCLUDING on the focused-entity path. The sniff below is kept only for
  // those direct callers: it used to run against the classic Network page's
  // default checkbox state `['works_at','tagged_with']` (deleted in Story
  // 61.6c), which resolved every focused ego-network to `tagLinked` by default
  // — and since Story 61.2 added the mode allowlists, that silently stripped
  // every `works_at` edge and Company from a graph the toggle labelled
  // "Companies". Since 61.6c both hosts derive the filter from the same store
  // field via `relationsForMode`, so no production path reaches this branch.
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
   * mode-switch, declutter re-apply and reset-to-seed paths — so the focus
   * queue needs this dedicated flag.
   */
  layoutSettled: boolean;
}

export interface GraphFilterOptions {
  filterByRelationType?: string[];
  showOnlyCurrentEmployment?: boolean;
}

export interface UseExpandCollapseGraphOptions {
  seedNodes: SigmaNodeAttributes[];
  filterOptions?: GraphFilterOptions;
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
  /**
   * True when `seedNodes` is a `kg:change` refresh of the graph on screen
   * (Story 86.5): surviving nodes keep their live positions and only new
   * nodes are placed — see `useExpandCollapseGraph.carryOver`.
   */
  carryPositions?: boolean;
}

export interface UseExpandCollapseGraphReturn {
  graph: MultiGraph;
  mirrorState: GraphMirrorState;
  selectNode: (nodeId: string | null) => void;
  clearAllDimming: () => void;
  isolateSelection: (nodeId: string | null) => void;
  clearIsolation: () => void;
  resetToSeedView: () => void;
}

/** The mirror state of a graph nothing has been measured on yet. */
function freshMirrorState(visibleNodeCount: number): GraphMirrorState {
  return {
    visibleNodeCount,
    visibleEdgeCount: 0,
    selectedNodeId: null,
    seedEdgesLoaded: false,
    declutter: null,
    layoutVersion: 0,
    layoutSettled: false,
  };
}

// ── Hook ───────────────────────────────────────────────────────────────────────

export function useExpandCollapseGraph({
  seedNodes,
  filterOptions,
  viewMode,
  layoutCacheEnabled,
  isFocusedNetwork = false,
  carryPositions = false,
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
          hidden: false,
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

  const [mirrorState, setMirrorState] = useState<GraphMirrorState>(() =>
    freshMirrorState(seedNodes.length)
  );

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
  /** The mode `graph` was actually seeded (and declutter'd) under. A mode switch
   * changes `graphNodeMode` immediately but re-seeds asynchronously, so for a
   * few commits the two disagree. The declutter survivor tally and its mode
   * stamp MUST be read against this, not the live `graphNodeModeRef`: otherwise
   * `syncMirror` counts (say) Tag survivors on a still-mounted Company graph,
   * publishes a bogus `{mode: 'tagLinked', hubSurvivorCount: 0}` summary, and
   * the empty-state latches before the real Tag graph ever mounts.
   * Stamped by `runDeclutterPolicy` the moment `declutterRanRef` flips true
   * (and again, idempotently, at layout settle): a survivor summary must never
   * exist without the mode it was measured under. */
  const seededModeRef = useRef<GraphNodeMode | null>(null);
  /** Set by `finishSeedPopulation`, which already bumped `layoutVersion`; the
   * declutter re-apply effect its `seedEdgesLoaded` flip fires consumes it and
   * skips its own bump, so a seed load runs ONE camera reframe (DW-116). */
  const justSeededRef = useRef(false);
  const prevGraphRef = useRef<MultiGraph | null>(null);
  /** The replaced graph, if its layout had settled — a refresh carries its positions (86.5). */
  const settledOutgoingRef = useRef<MultiGraph | null>(null);
  if (prevGraphRef.current !== graph) {
    // Synchronous reset during render — before any effects run.
    settledOutgoingRef.current = seedEdgesLoadedRef.current
      ? prevGraphRef.current
      : null;
    prevGraphRef.current = graph;
    seedEdgesLoadedRef.current = false;
    seedEdgesCompleteRef.current = true;
    declutterRanRef.current = false;
    seededModeRef.current = null;
    justSeededRef.current = false; // a new seed cycle starts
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

  // `applyDeclutterPolicy` gated on `seedEdgesCompleteRef`.
  /**
   * Run the mode's declutter policy — unless the seed-edge fetch was incomplete
   * (Story 61.5). A failed or truncated fetch is not evidence of an empty
   * topology; pruning on it would hide the user's whole graph.
   */
  const runDeclutterPolicy = useCallback(
    (target: MultiGraph, seedIdSet: Set<string>, mode: GraphNodeMode) => {
      if (!seedEdgesCompleteRef.current) return;
      applyDeclutterPolicy(
        target,
        seedIdSet,
        mode,
        isFocusedNetworkRef.current
      );
      declutterRanRef.current = true;
      // Stamp the mode the survivors were measured under IN THE SAME breath
      // as `declutterRanRef`. Stamping only at layout-settle time
      // (`finishSeedPopulation`) left a window — declutter ran, chunked
      // layout still converging — where `syncMirror`'s per-frame calls fell
      // back to the LIVE mode: a mode toggle during that window published
      // the old graph's survivors stamped with the new mode, and the
      // empty-state decision unmounted the canvas on it (Story 61.4).
      seededModeRef.current = mode;
    },
    []
  );

  // Keep mirrorState in sync with graph changes (cosmetic reset — ref is the real gate).
  useEffect(() => {
    setMirrorState(freshMirrorState(graph.order));
  }, [graph]);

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
      // The declutter summary describes the graph that was actually declutter'd,
      // so it is keyed to the mode that graph was SEEDED under — never the live
      // `graphNodeModeRef`, which flips on a mode switch a few commits before
      // the graph re-seeds. `declutterRanRef` is only true once a seed populate
      // has run, which also sets `seededModeRef`, so the `??` fallback is just
      // belt-and-suspenders for the mount window where both are still unset.
      const declutterMode = seededModeRef.current ?? graphNodeModeRef.current;
      const declutter: DeclutterMirrorSummary | null = declutterRanRef.current
        ? {
            mode: declutterMode,
            ...summarizeDeclutterSurvivors(graph, declutterMode),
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
        seedEdgesLoaded:
          seedEdgesLoaded !== undefined
            ? seedEdgesLoaded
            : prev.seedEdgesLoaded,
        declutter,
        layoutVersion: bumpLayout ? prev.layoutVersion + 1 : prev.layoutVersion,
        layoutSettled: layoutSettled ?? prev.layoutSettled,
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
  /** Seed-signature INPUTS of the current graph (id-set + merged edge count).
   * `reset-to-seed` re-derives the cache key from these rather than reading a
   * stored string, so the key always reflects the ref's CURRENT contents —
   * `populateSeedEdges` overwrites the ref for each new graph, and filing a new
   * graph's positions under a stale key would read back as a false hit. */
  const seedSignatureBaseRef = useRef<{
    ids: string[];
    edgeCount: number;
  } | null>(null);
  /** Cache key for the current graph, or `null` before seeding. */
  const seedSignatureFor = useCallback((): string | null => {
    const base = seedSignatureBaseRef.current;
    return base ? computeSeedSignature(base.ids, base.edgeCount) : null;
  }, []);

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
    // A mode switch is never "right after a seed load": a flag left over by a
    // re-apply run that never happened must not swallow this cycle's bump.
    justSeededRef.current = false;
    if (graph.order === 0) return;

    // NOTE: no un-hide here. It used to clear stale per-mode hidden state so
    // the declutter re-apply effect could re-filter, but that effect now waits
    // for the re-seed (`seededModeRef` guard) — leaving nobody to re-hide. Un-hiding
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
    // Before the renderer's first frame: survivors start where they were.
    const carriedNewIds = carryPositions
      ? carrySurvivingPositions(graph, settledOutgoingRef.current)
      : null;

    // The mode THIS graph was seeded under, captured synchronously before any
    // await. A mode toggle flips `graphNodeModeRef` immediately while the
    // previous mode's seed/edge fetch is still in flight; reading the ref
    // after an await would then merge edges, run the declutter policy, stamp
    // `seededModeRef` and file the position cache all under the INCOMING
    // mode — on the OUTGOING mode's graph. That published a
    // `{mode: incoming, hubSurvivorCount: 0}` summary the empty-state
    // decision trusted, unmounting the canvas before the real re-seed ever
    // landed (Story 61.4 regression).
    const mode = graphNodeModeRef.current;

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

        mergeSeedEdges(graph, mergedMap, seedIdSet, mode);
      } catch (err) {
        seedEdgesCompleteRef.current = false;
        logger.error('useExpandCollapseGraph: seed edge population failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }

      if (cancelled) return;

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
        seededModeRef.current = mode;
        justSeededRef.current = true;
        // layoutSettled=true is the focus queue's drain signal (Story 61.3):
        // positions are final from here until an explicit re-layout trigger.
        syncMirror(undefined, true, true, true);
      };

      // Per-mode position cache (Story 61.2). The signature covers the seed
      // id-set AND the merged edge count, so a relation added between two
      // already-seeded nodes invalidates the entry (sizing is edge-derived).
      seedSignatureBaseRef.current = {
        ids: seedNodeIds,
        edgeCount: graph.size,
      };
      const seedSignature = computeSeedSignature(seedNodeIds, graph.size);

      chunkedLayoutHandle = layoutOrRestoreSeedPositions(graph, {
        cache: positionCacheRef.current,
        cacheable: cacheableRef.current,
        mode,
        signature: seedSignature,
        carriedNewIds,
        // PERF-01: once, not per frame — see `runSeedLayoutForMode`.
        onLayoutStart: () => {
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
  }, [graph, syncMirror]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Re-apply the declutter policy after a seed load ────────────────────────
  // Only runs after seed edges are already populated. NOTE: a genuine mode
  // toggle does NOT reach the body — the `seededModeRef` guard below returns
  // early and the re-seed does the work. `isTagsMode` is still a dep because
  // an A→B→A round-trip that never re-seeds lands back on a graph the guard
  // accepts, and that graph does need the policy re-applied.
  // Uses seedEdgesLoadedRef (a ref, not state) as the gate so we never fire
  // on a new graph instance before edges are fetched, regardless of async state
  // batching between the graph-reset effect and the mode-switch layout effect.
  useEffect(() => {
    // Consumed on the effect's very next run, whatever it does, so a stale
    // flag can never swallow a later bump (the A→B→A round trip needs it).
    const justSeeded = justSeededRef.current;
    justSeededRef.current = false;
    if (!seedEdgesLoadedRef.current) return;

    // The mode changed but the re-seed has not landed yet: `useGraphSeed`
    // refetches asynchronously, so `graph` is still the OUTGOING mode's graph
    // while `graphNodeMode` is already the incoming one. Filtering that graph
    // under the incoming mode's rules can hide every node (a tag graph has no
    // `works_at` edges) on a graph that is about to be replaced. Wait for the
    // re-seed — it lays out or restores from cache on its own.
    if (seededModeRef.current !== graphNodeModeRef.current) return;

    const seedIdSet = new Set<string>();
    // First un-hide all seed nodes, then re-apply the policy fresh
    graph.forEachNode((id, attrs) => {
      if (attrs.isSeed) {
        seedIdSet.add(id);
        graph.setNodeAttribute(id, 'hidden', false);
      }
    });

    const mode = graphNodeModeRef.current;
    runDeclutterPolicy(graph, seedIdSet, mode);

    // Visibility just changed, and tag-hub radius counts only VISIBLE tagged
    // contacts — without this the hubs keep their pre-declutter counts.
    applyDegreeSizing(graph);
    // Right after a seed load `finishSeedPopulation` has already bumped the
    // layout: a second bump would start a second, overlapping camera
    // animation (DW-116).
    syncMirror(undefined, undefined, !justSeeded);
    // mirrorState.seedEdgesLoaded is the React-state trigger for this effect.
    // seedEdgesLoadedRef.current is the synchronous gate (read inside effect body).
    // isTagsMode is included for the A→B→A round-trip described in the header
    // above — NOT because a genuine mode switch needs it (that path returns at
    // the `seededModeRef` guard). The un-hide loop in this effect body is the
    // only thing clearing stale hidden state; the mode-switch cleanup effect
    // deliberately does not.
  }, [
    graph,
    mirrorState.seedEdgesLoaded,
    syncMirror,
    isTagsMode,
    runDeclutterPolicy,
  ]);

  /** Clear dimming on all visible nodes. */
  const clearAllDimming = useCallback(() => clearDimming(graph), [graph]);

  /** Select a node (for details panel) and dim non-connected nodes. */
  const selectNode = useCallback(
    (nodeId: string | null) => {
      clearDimming(graph);
      if (nodeId) dimOutsideNeighborhood(graph, nodeId);
      syncMirror(nodeId);
    },
    [graph, syncMirror]
  );

  /** Isolate a node: mark it + its 1-hop neighbors `'in'`, everything else
   * `'out'`. Passing `null` clears the isolate overlay. */
  const isolateSelection = useCallback(
    (nodeId: string | null) => {
      // Only a node that actually exists becomes the isolated selection; a null
      // or unknown id clears the overlay. Sync the mirror with the id that was
      // truly isolated — never a stale/unknown one the graph doesn't hold.
      const isolatedId = nodeId && graph.hasNode(nodeId) ? nodeId : null;
      if (isolatedId) {
        markIsolate(graph, isolatedId);
      } else {
        clearIsolate(graph);
      }
      syncMirror(isolatedId);
    },
    [graph, syncMirror]
  );

  /** Clear the isolate overlay, restoring the declutter view. */
  const clearIsolation = useCallback(() => {
    clearIsolate(graph);
    syncMirror(null);
  }, [graph, syncMirror]);

  /** Reset to seed view: hide all non-seed nodes, clear dimming, rerun layout. */
  const resetToSeedView = useCallback(() => {
    // Hide all non-seed nodes, reset seed visibility, clear dimming flags
    const seedIdSetForReset = new Set<string>();
    graph.forEachNode((id, attrs) => {
      if (!attrs.isSeed) {
        graph.setNodeAttribute(id, 'hidden', true);
      } else {
        seedIdSetForReset.add(id);
        // Un-hide all seed nodes before re-applying isolation
        graph.setNodeAttribute(id, 'hidden', false);
      }
      if (attrs.shouldDim) {
        graph.setNodeAttribute(id, 'shouldDim', false);
      }
    });

    // Rerun layout on seed nodes — mode-aware. Prefer the mode this graph was
    // actually SEEDED under: mid mode-switch the live ref already names the
    // incoming mode while the graph on screen is still the outgoing one, and
    // re-decluttering it under the incoming policy (then stamping that mode
    // into the survivor summary) is exactly the poison the seeded-mode stamp
    // exists to prevent.
    const modeForReset = seededModeRef.current ?? graphNodeModeRef.current;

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
        seedSignatureFor(),
        graph
      );
    }

    detectCommunities(graph);
    markBridges(graph);
    applyDegreeSizing(graph);

    // Bump the layout so the canvas's `layoutVersion` effect reframes the
    // camera on the new extent (DW-115/156) — without it, a pan or an
    // isolated neighbourhood leaves the user looking at empty canvas.
    syncMirror(null, undefined, true);
  }, [graph, syncMirror, seedSignatureFor, runDeclutterPolicy]);

  return {
    graph,
    mirrorState,
    selectNode,
    clearAllDimming,
    isolateSelection,
    clearIsolation,
    resetToSeedView,
  };
}
