// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge Graph View Component
 *
 * Visualizes entity relationships from the PersonalFlow Knowledge Graph
 * using the Sigma WebGL renderer.
 */

import React, {
  useCallback,
  useState,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import type { MultiGraph } from 'graphology';
import type { GraphData, GraphOptions } from './types';
import { SigmaGraphCanvas } from './SigmaGraphCanvas';
import type { SigmaCameraControls } from './SigmaGraphCanvas';
import { GraphControls } from './GraphControls';
import { GraphModeToggle } from './GraphModeToggle';
import { GraphLegend } from './GraphLegend';
import { GraphFocusChip } from './GraphFocusChip';
import { GraphHiddenCountChip } from './GraphHiddenCountChip';
import { GraphModeEmptyState } from './GraphModeEmptyState';
import { useGraphDeclutterDisclosure } from '../../hooks/domain/useGraphDeclutterDisclosure';
import { useUIStore, selectGraphMode } from '../../stores/uiStore';
import { useFocusCamera } from '../../hooks/domain/useFocusCamera';
import { useClearHiddenFocus } from '../../hooks/domain/useClearHiddenFocus';
import { useModeFocusHandoff } from '../../hooks/domain/useModeFocusHandoff';
import type { FocusedEntitySnapshot } from '../../hooks/domain/useModeFocusHandoff';
import { useGraphSeed } from '../../hooks/domain/useGraphSeed';
import { useFocusedNetworkSeed } from '../../hooks/domain/useFocusedNetworkSeed';
import { useSeedRefreshFrame } from '../../hooks/domain/useSeedRefreshFrame';
import { useGraphNodeModePersistence } from '../../hooks/domain/useGraphNodeModePersistence';
import type { GraphMirrorState } from '../../hooks/domain/useGraphModel';
import { useGraphEscape } from './useGraphEscape';

/**
 * The focus seam both shells consume (Story 61.4).
 *
 * Search surfaces and the details overlay are *siblings* of this component,
 * never descendants, so a ref owned by their common parent reaches all of
 * them with no store-held callables — the same idiom as `cameraRef` /
 * `graphRef` inside `SigmaGraphCanvas`.
 */
export interface GraphFocusHandle {
  /**
   * Focus `entityId` through the canvas's own click path. A deliberate no-op
   * when the entity is not visible in the current view: camera, dimming, chip
   * and selection all stay untouched.
   */
  focusEntity: (entityId: string) => void;
  /**
   * Is `entityId` on screen right now? `true` while no renderer exists — the
   * "not in this view" badge must never fire on an unmounted canvas.
   */
  isEntityVisible: (entityId: string) => boolean;
}

interface KnowledgeGraphViewProps {
  filterByRelationType?: string[];
  showOnlyCurrentEmployment?: boolean;
  onNodeClick?: (
    nodeId: string,
    nodeLabel?: string,
    nodeEntityType?: string
  ) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  /** Empty-canvas click — the shell closes its own details surface too. */
  onPaneClick?: () => void;
  /** Filled with the focus seam so sibling surfaces can drive focus (61.4). */
  graphFocusRef?: React.MutableRefObject<GraphFocusHandle | null>;
  /**
   * Incrementing counter bumped whenever any input to the three hide layers
   * changes. `isEntityVisible` is a pull through a ref and refs do not
   * re-render, so consumers key their annotation memo on this (61.4).
   */
  onGraphRevisionChange?: (revision: number) => void;
  /** Replaces the Sigma failure message — Graph mode's load error (86.7). */
  canvasErrorFallback?: React.ReactNode;
  /**
   * Graph mode's overlays get the first Escape (Story 86.10): returns true
   * only when it closed the search overlay, which ends the press. The
   * Classic `/network` host passes none.
   */
  onEscapeOverlays?: () => boolean;
  /** Shown instead of the canvas when there is no contact at all (Story 90.8). */
  noContactsContent?: React.ReactNode;
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  filterByRelationType,
  showOnlyCurrentEmployment: showOnlyCurrentEmploymentProp = false,
  onNodeClick: onNodeClickProp,
  onNodeDoubleClick: onNodeDoubleClickProp,
  onPaneClick: onPaneClickProp,
  graphFocusRef,
  onGraphRevisionChange,
  canvasErrorFallback,
  onEscapeOverlays,
  noContactsContent,
}) => {
  const [sigmaMirrorState, setSigmaMirrorState] =
    useState<GraphMirrorState | null>(null);
  // Callback ref for resetToSeedView from SigmaGraphCanvas
  const resetToSeedRef = useRef<(() => void) | null>(null);
  // Sigma camera controls ref — wired to GraphControls zoom/reset
  const cameraRef = useRef<SigmaCameraControls | null>(null);
  /** Is the canvas branch currently rendered? Distinguishes "camera not ready
   * yet" from "there is no canvas" for the 61.4 focus seam (Story 61.5). */
  const canvasMountedRef = useRef(true);
  // Graphology graph ref — read-only access for bridge/community attrs
  const sigmaGraphRef = useRef<MultiGraph | null>(null);
  /** The canvas container, the focus fallback (DW-247/331). */
  const canvasContainerRef = useRef<HTMLElement | null>(null);
  // showLabels toggle (local UI state, not tied to the legacy graphOptions)
  const [showLabels, setShowLabels] = useState(true);
  // "Show past employment" toggle (Story 61.1, AC6) — default on.
  const [showPastEmployment, setShowPastEmployment] = useState(
    !showOnlyCurrentEmploymentProp
  );
  const showOnlyCurrentEmployment = !showPastEmployment;

  const setGraphStats = useUIStore((state) => state.setGraphStats);
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );
  const closeNodeDetail = useUIStore((state) => state.closeNodeDetail);
  // "Select a contact, see their company + coworkers" — set by the graph
  // search overlay (Cmd+K) and double-clicking a node (GraphModeCanvas).
  const { centerEntityId, selectedNodeId, nodeDetailOpen } =
    useUIStore(selectGraphMode);

  // The graph node mode (Companies | Tags) comes from `uiStore.graphViewMode`,
  // hydrated from the settings service (Story 61.2). It is NOT re-derived from
  // `filterByRelationType`: that prop is a render-layer lens and says nothing
  // about which entities to seed. Since Story 61.6c both hosts derive it from
  // this same store field via `relationsForMode`, so the sniff would be
  // circular as well as wrong.
  const {
    mode: graphNodeMode,
    hydrated: graphNodeModeHydrated,
    setMode: setGraphNodeMode,
  } = useGraphNodeModePersistence();

  // Disabled (not fetched) while a focused entity is centered — the two seed
  // sources are mutually exclusive, so only one hook actually does network work.
  // Also gated on hydration so a 5k-node graph is never seeded twice (once in
  // the default mode, once in the persisted one).
  const {
    seedNodes: modeSeedNodes,
    seedNodesMode,
    seedOrigin: modeSeedOrigin,
    error: modeSeedError,
    isLoading: modeSeedLoading,
    refetch: refetchModeSeed,
  } = useGraphSeed({
    viewMode: graphNodeMode,
    enabled: graphNodeModeHydrated && !centerEntityId,
  });
  const {
    seedNodes: focusedSeedNodes,
    seedOrigin: focusedSeedOrigin,
    error: focusedSeedError,
    isLoading: focusedSeedLoading,
    refetch: refetchFocusedSeed,
  } = useFocusedNetworkSeed(centerEntityId);
  const seedNodes = centerEntityId ? focusedSeedNodes : modeSeedNodes;
  // DW-322 — the error shell, its Retry and the retrying state follow the
  // seed source on screen: a failed focused load is not an empty canvas.
  const seedError = centerEntityId ? focusedSeedError : modeSeedError;
  const seedLoading = centerEntityId ? focusedSeedLoading : modeSeedLoading;
  const refetchSeed = centerEntityId ? refetchFocusedSeed : refetchModeSeed;

  /**
   * The focused node's id AND entity type, captured at focus time (61.4).
   * `useFocusCamera` nulls `focusedNodeId` on every new `graphKey` without
   * routing through `clearFocus`, so by the time the post-mode-switch graph
   * arrives there is nothing left to read — hence this ref.
   */
  const focusedEntityRef = useRef<FocusedEntitySnapshot | null>(null);

  // Both seed hooks refetch on `kg:change` (Story 86.5). A refresh of the
  // source on screen keeps the camera, the focus and a surviving selection;
  // a removed focused node clears focus through `clearFocus`, once settled.
  const seedFrame = useSeedRefreshFrame({
    seedNodes,
    origin: centerEntityId ? focusedSeedOrigin : modeSeedOrigin,
    sourceKey: centerEntityId
      ? `focus:${centerEntityId}`
      : `mode:${seedNodesMode}`,
    focusedNodeId: focusedEntityRef.current?.nodeId ?? null,
    selectedNodeId: nodeDetailOpen ? selectedNodeId : null,
    onSelectionLost: closeNodeDetail,
    graphLayout: sigmaMirrorState,
    onFocusLost: () => clearFocus(),
  });

  // Memoized filter options to avoid new object references on every render.
  const filterOptions = useMemo(
    () => ({
      filterByRelationType,
      showOnlyCurrentEmployment,
    }),
    [filterByRelationType, showOnlyCurrentEmployment]
  );

  // A focused entity (centerEntityId) is a small, curated 2-hop network —
  // show every relation type among it rather than restricting to whatever
  // relation-type filter happened to be active in the underlying view mode.
  const activeFilterOptions = centerEntityId ? undefined : filterOptions;

  // Push graph stats to store for sidebar consumption.
  useEffect(() => {
    if (sigmaMirrorState === null) return;
    setGraphStats({
      nodeCount: sigmaMirrorState.visibleNodeCount,
      edgeCount: sigmaMirrorState.visibleEdgeCount,
      entityTypeCounts: {},
      availableTags: [],
    });
  }, [sigmaMirrorState, setGraphStats]);

  // ── Focus-driven camera (Story 61.3) ──────────────────────────────────────
  const handleFocusCleared = useCallback(() => {
    focusedEntityRef.current = null;
  }, []);
  const { focusedNodeId, hasPendingFocus, requestFocus, clearFocus } =
    useFocusCamera({
      cameraRef,
      layoutSettled: sigmaMirrorState?.layoutSettled ?? false,
      graphKey: seedFrame.focusKey,
      onFocusCleared: handleFocusCleared,
    });

  // A filter that hides the focused node drops the focus (DW-126).
  useClearHiddenFocus({
    focusedNodeId,
    graphRef: sigmaGraphRef,
    filterOptions: activeFilterOptions,
    graphRevision: sigmaMirrorState,
    clearFocus,
  });

  // The graph's one Escape (Story 86.10): the search overlay alone, or
  // isolation, focus and node detail in one press. Closing an overlay hands
  // focus left on <body> back to the canvas container (DW-247).
  useGraphEscape({
    onEscapeOverlays,
    clearIsolation: () => cameraRef.current?.clearIsolation() ?? false,
    clearFocus,
    closeNodeDetail: () => {
      if (!nodeDetailOpen) return false;
      closeNodeDetail();
      return true;
    },
    focusFallback: () => {
      canvasContainerRef.current?.focus();
    },
  });

  /** Label of the focused node, for the focus chip. */
  const focusedNodeLabel = useMemo(() => {
    if (!focusedNodeId) return null;
    const graph = sigmaGraphRef.current;
    if (!graph?.hasNode(focusedNodeId)) return focusedNodeId;
    return (
      (graph.getNodeAttribute(focusedNodeId, 'label') as string) ||
      focusedNodeId
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedNodeId, sigmaMirrorState]);

  // ── Focus from anywhere: the seam siblings pull (Story 61.4) ──────────────
  const graphFocusHandle = useMemo<GraphFocusHandle>(
    () => ({
      focusEntity: (entityId: string) => {
        const camera = cameraRef.current;
        // Not-in-view selection is a DELIBERATE no-op — not the accidental
        // one `focusNode` would give (it still dims and sets focus state).
        if (camera?.isNodeVisible(entityId) !== true) return;
        // The canvas's own click handler: dimming, the inferred-edge overlay
        // and `enrichedNodeClick` — not a re-implementation.
        camera.selectNode(entityId);
      },
      // `?? true` only covers "the camera is not ready YET". Behind an empty
      // state there is no canvas at all, and reporting "in view" there would
      // badge every search result as visible and make selecting one a silent
      // dead click (Story 61.5).
      isEntityVisible: (entityId: string) =>
        cameraRef.current?.isNodeVisible(entityId) ?? canvasMountedRef.current,
    }),
    []
  );

  useEffect(() => {
    if (!graphFocusRef) return undefined;
    graphFocusRef.current = graphFocusHandle;
    return () => {
      graphFocusRef.current = null;
    };
  }, [graphFocusRef, graphFocusHandle]);

  /**
   * Bump on every input to the three hide layers. `layoutVersion` alone is not
   * enough: the past-employment toggle and the relation filters change
   * visibility inside `nodeReducer` without a layout bump.
   */
  const graphRevisionRef = useRef(0);
  // Also local STATE: the chip lives in this component and pulls its counts
  // through `cameraRef`, and refs do not re-render (Story 61.5).
  const [graphRevision, setGraphRevision] = useState(0);
  useEffect(() => {
    graphRevisionRef.current += 1;
    setGraphRevision(graphRevisionRef.current);
    onGraphRevisionChange?.(graphRevisionRef.current);
  }, [
    sigmaMirrorState?.layoutVersion,
    activeFilterOptions,
    showOnlyCurrentEmployment,
    graphNodeMode,
    onGraphRevisionChange,
  ]);

  // Declutter disclosure (Story 61.5): which shell to render, and what the
  // count chip should say. The decision comes from the graphology survivor
  // tally (mount-independent); the counts come from Sigma (on-screen truth).
  const { emptyDecision, hiddenCounts, filtersActive } =
    useGraphDeclutterDisclosure({
      mode: graphNodeMode,
      seedNodes,
      seedNodesMode,
      seedError,
      seedLoading,
      isFocusedNetwork: centerEntityId !== null,
      declutter: sigmaMirrorState?.declutter ?? null,
      graphRevision,
      cameraRef,
      filterOptions: activeFilterOptions,
    });
  useEffect(() => {
    canvasMountedRef.current = emptyDecision.state === 'canvas';
  }, [emptyDecision]);

  /** A `reset` handoff clears the focus snapshot immediately and notifies the
   * host via `onPaneClick` (the graph-mode host closes its detail overlay;
   * the in-graph duplicate panel is gone — 61.6e). */
  const handleModeFocusReset = useCallback(() => {
    focusedEntityRef.current = null;
    onPaneClickProp?.();
  }, [onPaneClickProp]);

  const resetGraphView = useCallback(() => cameraRef.current?.resetView(), []);

  // Mounted AFTER useFocusCamera so its effects run later in the same commit —
  // the graph-identity discard has already landed by then.
  useModeFocusHandoff({
    graphNodeMode,
    layoutSettled: sigmaMirrorState?.layoutSettled ?? false,
    focusedEntityRef,
    isEntityVisible: graphFocusHandle.isEntityVisible,
    requestFocus,
    resetView: resetGraphView,
    onResetDecision: handleModeFocusReset,
  });

  const handleZoomIn = () => cameraRef.current?.zoomIn();
  const handleZoomOut = () => cameraRef.current?.zoomOut();
  const handleReset = () => {
    // Escape, empty-canvas click and this button all land on one definition
    // of "full visible extent" — resetView().
    if (!clearFocus()) cameraRef.current?.resetView();
    focusedEntityRef.current = null;
    // Exiting a focused ("select a contact") view returns to the mode's normal seed set.
    if (centerEntityId) setGraphCenterEntity(null);
  };
  /** DW-322 — the error shell's way out of a focused view that keeps failing:
   * the canvas (and its exit control) is unmounted, so leave directly. */
  const handleExitFocusedView = () => {
    focusedEntityRef.current = null;
    setGraphCenterEntity(null);
  };
  /** Reset to seed view clears focus first, like `handleReset`, so the
   * reset's layout bump is free to reframe the camera (DW-115/156). The
   * focus clear skips its own camera reset: the bump's reframe is the one
   * animation. */
  const handleResetToSeed = () => {
    clearFocus({ skipCamera: true });
    focusedEntityRef.current = null;
    resetToSeedRef.current?.();
  };
  const handleToggleLabels = () => setShowLabels((prev) => !prev);
  const handleTogglePastEmployment = () =>
    setShowPastEmployment((prev) => !prev);

  /** Empty-canvas click — focus, dimming and chip clear together. */
  const handlePaneClick = useCallback(() => {
    clearFocus();
    focusedEntityRef.current = null;
    onPaneClickProp?.();
  }, [clearFocus, onPaneClickProp]);

  /**
   * Enrich onNodeClick with graph node attributes (label, entityType).
   *
   * Every focus route funnels through here — real clicks, search selections
   * and member-list hops all arrive via `SigmaGraphCanvas.handleNodeClick` —
   * so this is the one place the entity type can be captured before the graph
   * is replaced by a mode switch (Story 61.4).
   */
  const enrichedNodeClick = useMemo(() => {
    return (nodeId: string) => {
      const graph = sigmaGraphRef.current;
      const known = graph?.hasNode(nodeId) === true;
      const label = known
        ? (graph?.getNodeAttribute(nodeId, 'label') as string) || undefined
        : undefined;
      const entityType = known
        ? (graph?.getNodeAttribute(nodeId, 'entityType') as string) || undefined
        : undefined;
      focusedEntityRef.current = { nodeId, entityType };
      // Click = commitment: frame the node's neighborhood (Story 61.3).
      requestFocus(nodeId);
      // Also call parent handler if provided
      onNodeClickProp?.(nodeId, label, entityType);
    };
  }, [onNodeClickProp, requestFocus]);

  // Empty GraphData/GraphOptions stubs for SigmaGraphCanvas prop types
  const emptyData: GraphData = useMemo(() => ({ nodes: [], edges: [] }), []);
  const graphOptions: GraphOptions = useMemo(
    () => ({ showLabels }),
    [showLabels]
  );

  const showCanvas = emptyDecision.state === 'canvas';

  return (
    <div className="w-full h-full">
      {showCanvas ? (
        <>
          <SigmaGraphCanvas
            data={emptyData}
            options={graphOptions}
            seedNodes={seedNodes}
            filterOptions={activeFilterOptions}
            viewMode={graphNodeMode}
            layoutCacheEnabled={!centerEntityId}
            isFocusedNetwork={centerEntityId !== null}
            onNodeClick={enrichedNodeClick}
            onNodeDoubleClick={onNodeDoubleClickProp}
            onPaneClick={handlePaneClick}
            focusActive={focusedNodeId !== null || hasPendingFocus}
            keepCamera={seedFrame.keepCamera}
            onMirrorStateChange={setSigmaMirrorState}
            resetToSeedRef={resetToSeedRef}
            cameraRef={cameraRef}
            graphRef={sigmaGraphRef}
            canvasContainerRef={canvasContainerRef}
            errorFallback={canvasErrorFallback}
          />

          {/* Controls, legend and chips are scoped to the canvas branch: over
              an empty state their buttons target a null ref and their node
              count describes a graph that is no longer mounted. */}
          <GraphControls
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onReset={handleReset}
            onCenterNode={undefined}
            onToggleLabels={handleToggleLabels}
            showLabels={showLabels}
            hasCenterNode={false}
            onResetToSeed={handleResetToSeed}
            visibleNodeCount={sigmaMirrorState?.visibleNodeCount}
            onTogglePastEmployment={handleTogglePastEmployment}
            showPastEmployment={showPastEmployment}
            graphNodeMode={graphNodeMode}
            onGraphNodeModeChange={setGraphNodeMode}
          />

          <GraphLegend standalone />

          {focusedNodeLabel !== null && (
            <GraphFocusChip
              label={focusedNodeLabel}
              onClear={() => clearFocus()}
            />
          )}

          <GraphHiddenCountChip
            mode={graphNodeMode}
            hiddenContactCount={hiddenCounts.hiddenContactCount}
            hiddenHubCount={hiddenCounts.hiddenHubCount}
            filtersActive={filtersActive}
          />
        </>
      ) : (
        <>
          {/* The only in-graph escape from an empty state: without it, a mode
              whose every hub was pruned is a dead-end (61.5 review). Writes a
              store value, not the canvas ref — safe outside the canvas. */}
          <div className="absolute top-3 right-3 z-10 select-none">
            <GraphModeToggle
              mode={graphNodeMode}
              onModeChange={setGraphNodeMode}
            />
          </div>
          <GraphModeEmptyState
            decision={emptyDecision.state}
            mode={emptyDecision.mode}
            onRetry={() => void refetchSeed()}
            retrying={seedLoading}
            onExitFocus={centerEntityId ? handleExitFocusedView : undefined}
            noContactsContent={noContactsContent}
          />
        </>
      )}
    </div>
  );
};
