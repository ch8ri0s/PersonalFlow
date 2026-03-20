// SPDX-License-Identifier: EUPL-1.2
import React, {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ReactFlowGraph } from './ReactFlowGraph';
import { logger } from '../../utils/logger';
import { SigmaEventHandlers } from './SigmaEventHandlers';
import { EntityContextMenu } from './EntityContextMenu';
import { useExpandCollapseGraph } from '../../hooks/domain/useExpandCollapseGraph';
import { useGraphNavigation } from '../../hooks/domain/useGraphNavigation';
import { useTranslation } from '../../hooks';
import type { SigmaNodeAttributes } from '../../hooks/domain/useGraphSeed';
import type { GraphData, GraphOptions } from './ReactFlowGraph';
import type {
  GraphFilterOptions,
  GraphMirrorState,
} from '../../hooks/domain/useExpandCollapseGraph';
import type { EntityNodeData } from '../../hooks/domain/useGraphData';

// TODO: Always-visible expand affordance for trackpad users (no hover) — Epic 31 backlog

/**
 * Error boundary wrapping Sigma — on crash, renders ReactFlowGraph fallback.
 */
class SigmaErrorBoundary extends Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    logger.error('SigmaGraphCanvas error boundary caught error', {
      error: error.message,
    });
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

interface SigmaGraphCanvasProps {
  data: GraphData;
  options: GraphOptions;
  seedNodes?: SigmaNodeAttributes[];
  filterOptions?: GraphFilterOptions;
  onNodeClick?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  onFlagDisabled?: () => void;
  onMirrorStateChange?: (mirrorState: GraphMirrorState) => void;
  /** Ref callback to receive the resetToSeedView function from expand/collapse hook */
  resetToSeedRef?: React.MutableRefObject<(() => void) | null>;
}

/**
 * Sync visible nodes/edges from the graphology graph to GraphData format
 * for the ReactFlowGraph renderer (Phase 1 bridge).
 */
function graphologyToGraphData(graph: import('graphology').default): GraphData {
  const nodes: GraphData['nodes'] = [];
  const edges: GraphData['edges'] = [];

  // NOTE: Full badge rendering (canvas program with +N / − / spinner overlays)
  // is deferred to Phase 2 when real Sigma WebGL rendering is enabled.
  // For now, badge state is passed as data attributes on GraphData nodes
  // and represented in the label text.
  graph.forEachNode((id, attrs) => {
    if (attrs.hidden) return;
    const hiddenNeighborCount = (attrs.hiddenNeighborCount as number) || 0;
    const expanded = attrs.expanded === true;
    const loadingNeighbors = attrs.loadingNeighbors === true;
    const isSeed = attrs.isSeed === true;
    const shouldDim = attrs.shouldDim === true;

    // Build a descriptive label including badge info for POC phase
    let label = (attrs.label as string) || id;
    if (loadingNeighbors) {
      label = `${label} (...)`;
    } else if (expanded) {
      label = `${label} (\u2212)`;
    } else if (hiddenNeighborCount > 0) {
      label = `${label} (+${hiddenNeighborCount})`;
    }

    nodes.push({
      id,
      label,
      type: (attrs.entityType as string) || 'Contact',
      size: isSeed
        ? ((attrs.size as number) || 10) + 4
        : (attrs.size as number),
      data: {
        entity: {
          id,
          type: (attrs.entityType as string) || 'Contact',
          name: (attrs.label as string) || id,
        },
        metadata: {
          hiddenNeighborCount,
          expanded,
          loadingNeighbors,
          isSeed,
          shouldDim,
        },
      },
    });
  });

  graph.forEachEdge((_edgeKey, attrs, source, target) => {
    // Skip edges where either endpoint is hidden
    const sourceHidden = graph.getNodeAttribute(source, 'hidden');
    const targetHidden = graph.getNodeAttribute(target, 'hidden');
    if (sourceHidden || targetHidden) return;

    edges.push({
      id: _edgeKey,
      source,
      target,
      type: (attrs.type as string) || 'related_to',
      label: attrs.label as string | undefined,
    });
  });

  return { nodes, edges };
}

/**
 * First-time hint bar shown at the bottom of the graph canvas.
 */
const GraphHintBar: React.FC<{
  onDismiss: () => void;
}> = ({ onDismiss }) => {
  const { tGraphMode } = useTranslation();

  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 bg-background/95 backdrop-blur-sm border rounded-lg shadow-lg px-4 py-2 flex items-center gap-3 text-sm">
      <span className="text-muted-foreground">
        {tGraphMode('hint.expandInstruction')}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="text-xs text-primary hover:underline font-medium"
        aria-label="Dismiss hint"
      >
        &times;
      </button>
    </div>
  );
};

/**
 * Inner component that runs POC self-checks and renders the graph.
 * Phase 1 delegates to ReactFlowGraph; Sigma canvas integration is Phase 2.
 */
const SigmaCanvasInner: React.FC<SigmaGraphCanvasProps> = ({
  data,
  options,
  seedNodes,
  filterOptions,
  onNodeClick,
  onNodeDoubleClick,
  onFlagDisabled,
  onMirrorStateChange,
  resetToSeedRef,
}) => {
  const pocChecked = useRef(false);
  const { tGraphMode: _tGraphMode } = useTranslation();

  // First-time hint state
  const [showHint, setShowHint] = useState(false);
  const hintChecked = useRef(false);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entity: EntityNodeData;
  } | null>(null);

  // Navigation hook for double-click and context menu
  const { navigateToEntity } = useGraphNavigation();

  // Stable empty array fallback — avoids recreating the graphology graph on
  // every render when seedNodes hasn't loaded yet (seedNodes || [] creates a
  // new [] reference each render which would invalidate useMemo in the hook).
  const stableSeedNodes = useMemo(() => seedNodes ?? [], [seedNodes]);

  // Set up expand/collapse graph if seed nodes are provided
  const expandCollapse = useExpandCollapseGraph({
    seedNodes: stableSeedNodes,
    filterOptions,
  });

  // Expose resetToSeedView to parent via ref
  useEffect(() => {
    if (resetToSeedRef) {
      resetToSeedRef.current = expandCollapse.resetToSeedView;
    }
  }, [resetToSeedRef, expandCollapse.resetToSeedView]);

  // Notify parent of mirror state changes
  const prevMirrorRef = useRef(expandCollapse.mirrorState);
  useEffect(() => {
    if (prevMirrorRef.current !== expandCollapse.mirrorState) {
      prevMirrorRef.current = expandCollapse.mirrorState;
      onMirrorStateChange?.(expandCollapse.mirrorState);
    }
  }, [expandCollapse.mirrorState, onMirrorStateChange]);

  // Check first-time hint setting
  useEffect(() => {
    if (hintChecked.current) return;
    hintChecked.current = true;

    window.kg
      .invoke('kg:settings:get', {
        key: 'experimental.sigmaGraphHintDismissed',
      })
      .then((r: unknown) => {
        const result = r as { success: boolean; data?: boolean };
        if (!result.success || !result.data) {
          setShowHint(true);
        }
      })
      .catch(() => {
        // If we can't read setting, show the hint
        setShowHint(true);
      });
  }, []);

  const handleDismissHint = useCallback(() => {
    setShowHint(false);
    window.kg
      .invoke('kg:settings:update', {
        'experimental.sigmaGraphHintDismissed': true,
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (pocChecked.current) return;
    pocChecked.current = true;

    const runPocChecks = async () => {
      try {
        // Check 1: sigma + graphology importable (we got here)
        // Check 2: @react-sigma/core available (we got here)
        // Check 3: WebGL context available in this Chromium renderer
        const canvas = document.createElement('canvas');
        const gl =
          canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!gl) {
          throw new Error(
            'WebGL context not available in this Chromium renderer'
          );
        }
        // Check 4: graphology-layout-force available (imported — we got here)
        logger.info('SigmaGraphCanvas: All POC checks passed');
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Unknown POC check failure';
        logger.error(
          'SigmaGraphCanvas: POC check failed, disabling sigma flag',
          {
            error: message,
          }
        );
        // Disable the flag permanently
        await window.kg
          .invoke('kg:settings:update', { 'experimental.sigmaGraph': false })
          .catch(() => {});
        onFlagDisabled?.();
      }
    };

    runPocChecks();
  }, [onFlagDisabled]);

  // Memoized boolean — used as useCallback dep; avoids non-primitive dep issues
  const hasSeedNodes = useMemo(
    () => (stableSeedNodes.length ?? 0) > 0,
    [stableSeedNodes]
  );

  // Memoize graph→GraphData conversion: graphologyToGraphData traverses every
  // node/edge on each call. mirrorState is a proxy for "graph content changed"
  // because graphology mutates in place (same object reference, no identity change).
  const graphData = useMemo(
    () => (hasSeedNodes ? graphologyToGraphData(expandCollapse.graph) : data),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasSeedNodes, expandCollapse.graph, expandCollapse.mirrorState, data]
  );

  /** Resolve entity type and label for a node from graph attrs or data fallback. */
  const resolveNodeMeta = useCallback(
    (nodeId: string): { entityType: string; label: string } => {
      if (hasSeedNodes && expandCollapse.graph.hasNode(nodeId)) {
        return {
          entityType:
            (expandCollapse.graph.getNodeAttribute(
              nodeId,
              'entityType'
            ) as string) || 'Contact',
          label:
            (expandCollapse.graph.getNodeAttribute(
              nodeId,
              'label'
            ) as string) || nodeId,
        };
      }
      const node = data.nodes.find((n) => n.id === nodeId);
      return {
        entityType: node?.type || 'Contact',
        label: node?.label || nodeId,
      };
    },
    [hasSeedNodes, expandCollapse.graph, data.nodes]
  );

  // Wrap onNodeClick to delegate to expand/collapse when seed nodes active.
  // Must be stable (useCallback) to avoid re-triggering event registration
  // effects in SigmaEventHandlers and ReactFlowGraph on every render.
  const handleNodeClick = useCallback(
    (nodeId: string) => {
      if (hasSeedNodes) expandCollapse.handleNodeClick(nodeId);
      onNodeClick?.(nodeId);
    },
    [hasSeedNodes, expandCollapse, onNodeClick]
  );

  // Double-click: navigate to entity detail page
  const handleNodeDoubleClick = useCallback(
    (nodeId: string) => {
      const { entityType } = resolveNodeMeta(nodeId);
      navigateToEntity(nodeId, entityType);
      onNodeDoubleClick?.(nodeId);
    },
    [resolveNodeMeta, navigateToEntity, onNodeDoubleClick]
  );

  // Right-click: show context menu
  const handleNodeRightClick = useCallback(
    (nodeId: string, position: { x: number; y: number }) => {
      const { entityType, label } = resolveNodeMeta(nodeId);
      setContextMenu({
        x: position.x,
        y: position.y,
        entity: { label, entityType, entityId: nodeId },
      });
    },
    [resolveNodeMeta]
  );

  // Pane click: clear dimming and context menu
  const handlePaneClick = useCallback(() => {
    if (hasSeedNodes) {
      expandCollapse.clearAllDimming();
    }
    setContextMenu(null);
  }, [hasSeedNodes, expandCollapse]);

  // Phase 1: render via ReactFlowGraph; Sigma canvas integration is Phase 2
  return (
    <div className="relative w-full h-full">
      {hasSeedNodes && (
        <SigmaEventHandlers
          graph={expandCollapse.graph}
          onNodeClick={handleNodeClick}
          onNodeDoubleClick={handleNodeDoubleClick}
          onNodeRightClick={handleNodeRightClick}
          onPaneClick={handlePaneClick}
          onUndo={expandCollapse.handleUndo}
        />
      )}
      <ReactFlowGraph
        data={graphData}
        options={options}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        onPaneClick={handlePaneClick}
      />

      {/* First-time hint */}
      {showHint && <GraphHintBar onDismiss={handleDismissHint} />}

      {/* Context menu */}
      {contextMenu && (
        <EntityContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entity={contextMenu.entity}
          onClose={() => setContextMenu(null)}
          onViewDetails={() => {
            // Select node in details panel
            if (hasSeedNodes) {
              expandCollapse.selectNode(contextMenu.entity.entityId || null);
            }
            setContextMenu(null);
          }}
          onNavigate={() => {
            navigateToEntity(
              contextMenu.entity.entityId || contextMenu.entity.label,
              contextMenu.entity.entityType
            );
            setContextMenu(null);
          }}
        />
      )}
    </div>
  );
};

interface SigmaGraphCanvasFullProps extends SigmaGraphCanvasProps {
  fallbackData: GraphData;
  fallbackOptions: GraphOptions;
}

export const SigmaGraphCanvas: React.FC<SigmaGraphCanvasFullProps> = (
  props
) => {
  return (
    <SigmaErrorBoundary
      fallback={
        <ReactFlowGraph
          data={props.fallbackData}
          options={props.fallbackOptions}
          onNodeClick={props.onNodeClick}
          onNodeDoubleClick={props.onNodeDoubleClick}
        />
      }
    >
      <SigmaCanvasInner
        data={props.data}
        options={props.options}
        seedNodes={props.seedNodes}
        filterOptions={props.filterOptions}
        onNodeClick={props.onNodeClick}
        onNodeDoubleClick={props.onNodeDoubleClick}
        onFlagDisabled={props.onFlagDisabled}
        onMirrorStateChange={props.onMirrorStateChange}
        resetToSeedRef={props.resetToSeedRef}
      />
    </SigmaErrorBoundary>
  );
};
