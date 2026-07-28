// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge Graph View Component
 *
 * Visualizes entity relationships from the PersonalFlow Knowledge Graph
 * using the Sigma WebGL renderer with expand/collapse interaction.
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
import { NodeDetailsPanel } from './NodeDetailsPanel';
import { GraphControls } from './GraphControls';
import { GraphLegend } from './GraphLegend';
import { GraphFocusChip } from './GraphFocusChip';
import { useUIStore, selectGraphMode } from '../../stores/uiStore';
import { useFocusCamera } from '../../hooks/domain/useFocusCamera';
import { useGraphSeed } from '../../hooks/domain/useGraphSeed';
import { useFocusedNetworkSeed } from '../../hooks/domain/useFocusedNetworkSeed';
import { useGraphNodeModePersistence } from '../../hooks/domain/useGraphNodeModePersistence';
import type {
  GraphMirrorState,
  GraphFilterOptions,
} from '../../hooks/domain/useExpandCollapseGraph';

interface KnowledgeGraphViewProps {
  filterByRelationType?: string[];
  // Enhanced filtering options
  filterByJobTitle?: string;
  filterByCompany?: string;
  filterByTag?: string[];
  showOnlyCurrentEmployment?: boolean;
  onNodeClick?: (
    nodeId: string,
    nodeLabel?: string,
    nodeEntityType?: string
  ) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  /** Empty-canvas click — the shell closes its own details surface too. */
  onPaneClick?: () => void;
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  filterByRelationType,
  filterByJobTitle,
  filterByCompany,
  filterByTag,
  showOnlyCurrentEmployment: showOnlyCurrentEmploymentProp = false,
  onNodeClick: onNodeClickProp,
  onNodeDoubleClick: onNodeDoubleClickProp,
  onPaneClick: onPaneClickProp,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [sigmaMirrorState, setSigmaMirrorState] =
    useState<GraphMirrorState | null>(null);
  // Callback ref for resetToSeedView from SigmaGraphCanvas
  const resetToSeedRef = useRef<(() => void) | null>(null);
  // Sigma camera controls ref — wired to GraphControls zoom/reset
  const cameraRef = useRef<SigmaCameraControls | null>(null);
  // Graphology graph ref — read-only access for bridge/community attrs
  const sigmaGraphRef = useRef<MultiGraph | null>(null);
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
  // "Select a contact, see their company + coworkers" — set by the graph
  // search overlay (Cmd+K) and double-clicking a node (GraphModeCanvas).
  const { centerEntityId, searchOverlayOpen } = useUIStore(selectGraphMode);

  // The graph node mode (Companies | Tags) comes from `uiStore.graphViewMode`,
  // hydrated from the settings service (Story 61.2). It is NOT re-derived from
  // the relation-type filter any more: the classic Network page feeds that
  // prop from the relation-type checkboxes, which are a render-layer lens and
  // say nothing about which entities to seed.
  const {
    mode: graphNodeMode,
    hydrated: graphNodeModeHydrated,
    setMode: setGraphNodeMode,
  } = useGraphNodeModePersistence();

  // Disabled (not fetched) while a focused entity is centered — the two seed
  // sources are mutually exclusive, so only one hook actually does network work.
  // Also gated on hydration so a 5k-node graph is never seeded twice (once in
  // the default mode, once in the persisted one).
  const { seedNodes: modeSeedNodes } = useGraphSeed({
    viewMode: graphNodeMode,
    enabled: graphNodeModeHydrated && !centerEntityId,
  });
  const { seedNodes: focusedSeedNodes } = useFocusedNetworkSeed(centerEntityId);
  const seedNodes = centerEntityId ? focusedSeedNodes : modeSeedNodes;

  // Legend filter override — set when user clicks an edge type in the legend.
  const [legendFilterOverride, setLegendFilterOverride] =
    useState<GraphFilterOptions | null>(null);

  const handleLegendFilterChange = (opts: GraphFilterOptions) => {
    setLegendFilterOverride((prev) => {
      const same =
        JSON.stringify(prev?.filterByRelationType) ===
        JSON.stringify(opts.filterByRelationType);
      return same ? null : opts;
    });
  };

  // Memoized filter options to avoid new object references on every render.
  const filterOptions = useMemo(
    () =>
      legendFilterOverride
        ? {
            filterByRelationType:
              legendFilterOverride.filterByRelationType ?? filterByRelationType,
            showOnlyCurrentEmployment,
            filterByJobTitle,
            filterByCompany,
            filterByTag,
          }
        : {
            filterByRelationType,
            showOnlyCurrentEmployment,
            filterByJobTitle,
            filterByCompany,
            filterByTag,
          },
    [
      legendFilterOverride,
      filterByRelationType,
      showOnlyCurrentEmployment,
      filterByJobTitle,
      filterByCompany,
      filterByTag,
    ]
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

  // Compute bridge info for selected node from graphology attributes.
  // sigmaMirrorState is a dep because it updates after every markBridges call,
  // making this memo reactive to graph topology changes even though sigmaGraphRef
  // itself is non-reactive.
  const bridgeInfo = useMemo(() => {
    if (!selectedNodeId || !sigmaGraphRef.current) return null;
    const graph = sigmaGraphRef.current;
    if (!graph.hasNode(selectedNodeId)) return null;
    if (graph.getNodeAttribute(selectedNodeId, 'isBridge') !== true)
      return null;
    const communityIds = new Set<number>();
    graph.forEachNeighbor(selectedNodeId, (_neighbor, attrs) => {
      const cid = attrs.communityId as number | undefined;
      if (cid != null && cid >= 0) communityIds.add(cid);
    });
    return { isBridge: true, communityCount: communityIds.size };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId, sigmaMirrorState]);

  // Build a minimal GraphNode for NodeDetailsPanel when a node is selected.
  const selectedNode = useMemo(() => {
    if (!selectedNodeId || !sigmaGraphRef.current) return null;
    const graph = sigmaGraphRef.current;
    if (!graph.hasNode(selectedNodeId)) return null;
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
          properties: {} as Record<string, string | number | boolean>,
        },
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId, sigmaMirrorState]);

  // ── Focus-driven camera (Story 61.3) ──────────────────────────────────────
  const handleFocusCleared = useCallback(() => setSelectedNodeId(null), []);
  const { focusedNodeId, hasPendingFocus, requestFocus, clearFocus } =
    useFocusCamera({
      cameraRef,
      layoutSettled: sigmaMirrorState?.layoutSettled ?? false,
      graphKey: seedNodes,
      searchOverlayOpen,
      onFocusCleared: handleFocusCleared,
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

  const handleZoomIn = () => cameraRef.current?.zoomIn();
  const handleZoomOut = () => cameraRef.current?.zoomOut();
  const handleReset = () => {
    // Escape, empty-canvas click and this button all land on one definition
    // of "full visible extent" — resetView().
    if (!clearFocus()) cameraRef.current?.resetView();
    setSelectedNodeId(null);
    // Exiting a focused ("select a contact") view returns to the mode's normal seed set.
    if (centerEntityId) setGraphCenterEntity(null);
  };
  const handleToggleLabels = () => setShowLabels((prev) => !prev);
  const handleTogglePastEmployment = () =>
    setShowPastEmployment((prev) => !prev);
  const handleNodeClick = React.useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
  }, []);

  /** Empty-canvas click — focus, dimming, chip and panel clear together. */
  const handlePaneClick = useCallback(() => {
    clearFocus();
    setSelectedNodeId(null);
    onPaneClickProp?.();
  }, [clearFocus, onPaneClickProp]);

  /** Enrich onNodeClick with graph node attributes (label, entityType) */
  const enrichedNodeClick = useMemo(() => {
    return (nodeId: string) => {
      // Always update internal selection state
      handleNodeClick(nodeId);
      // Click = commitment: frame the node's neighborhood (Story 61.3).
      requestFocus(nodeId);
      // Also call parent handler if provided
      if (onNodeClickProp) {
        const graph = sigmaGraphRef.current;
        const label = graph?.hasNode(nodeId)
          ? (graph.getNodeAttribute(nodeId, 'label') as string) || undefined
          : undefined;
        const entityType = graph?.hasNode(nodeId)
          ? (graph.getNodeAttribute(nodeId, 'entityType') as string) ||
            undefined
          : undefined;
        onNodeClickProp(nodeId, label, entityType);
      }
    };
  }, [onNodeClickProp, handleNodeClick, requestFocus]);

  // Empty GraphData/GraphOptions stubs for SigmaGraphCanvas prop types
  const emptyData: GraphData = useMemo(() => ({ nodes: [], edges: [] }), []);
  const graphOptions: GraphOptions = useMemo(
    () => ({ showLabels }),
    [showLabels]
  );

  return (
    <div className="w-full h-full">
      <SigmaGraphCanvas
        data={emptyData}
        options={graphOptions}
        seedNodes={seedNodes}
        filterOptions={activeFilterOptions}
        viewMode={graphNodeMode}
        layoutCacheEnabled={!centerEntityId}
        onNodeClick={enrichedNodeClick}
        onNodeDoubleClick={onNodeDoubleClickProp}
        onPaneClick={handlePaneClick}
        focusActive={focusedNodeId !== null || hasPendingFocus}
        onMirrorStateChange={setSigmaMirrorState}
        resetToSeedRef={resetToSeedRef}
        cameraRef={cameraRef}
        graphRef={sigmaGraphRef}
      />

      <GraphControls
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onReset={handleReset}
        onCenterNode={undefined}
        onToggleLabels={handleToggleLabels}
        showLabels={showLabels}
        hasCenterNode={false}
        onResetToSeed={() => resetToSeedRef.current?.()}
        visibleNodeCount={sigmaMirrorState?.visibleNodeCount}
        onTogglePastEmployment={handleTogglePastEmployment}
        showPastEmployment={showPastEmployment}
        graphNodeMode={graphNodeMode}
        onGraphNodeModeChange={setGraphNodeMode}
      />

      <GraphLegend
        standalone
        filterOptions={filterOptions}
        onFilterChange={handleLegendFilterChange}
      />

      {focusedNodeLabel !== null && (
        <GraphFocusChip label={focusedNodeLabel} onClear={() => clearFocus()} />
      )}

      {selectedNode && (
        <NodeDetailsPanel
          node={selectedNode}
          connections={[]}
          onClose={() => setSelectedNodeId(null)}
          isBridge={bridgeInfo?.isBridge}
          communityCount={bridgeInfo?.communityCount}
        />
      )}
    </div>
  );
};
