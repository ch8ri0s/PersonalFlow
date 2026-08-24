// SPDX-License-Identifier: EUPL-1.2
import React, {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Sigma from 'sigma';
import type { NodeDisplayData, EdgeDisplayData } from 'sigma/types';
import { logger } from '../../utils/logger';
import { settingsClient } from '../../ipc/clients';
import { EntityContextMenu } from './EntityContextMenu';
import { EdgeContextMenu } from './EdgeContextMenu';
import { GraphHintBar } from './GraphHintBar';
import { INFERRED_EDGE_TYPE } from './hooks/useInferredConnections';
import { useSigmaInferredEdges } from './hooks/useSigmaInferredEdges';
import { useContainerWidthReady } from './hooks/useContainerWidthReady';
import { drawCommunityHalos } from './drawCommunityHalos';
import { useExpandCollapseGraph } from '../../hooks/domain/useExpandCollapseGraph';
import { useGraphNavigation } from '../../hooks/domain/useGraphNavigation';
import { useTranslation } from '../../hooks';
import type { SigmaNodeAttributes } from '../../hooks/domain/useGraphSeed';
import type { GraphNodeMode } from '../../hooks/domain/useExpandCollapseGraph.positionCache';
import type { GraphData, GraphOptions } from './types';
import type {
  GraphFilterOptions,
  GraphMirrorState,
} from '../../hooks/domain/useExpandCollapseGraph';
import type { EntityNodeData } from './types';
import { drawDashedEdges } from './drawDashedEdges';
import {
  attachCameraGestureCancellation,
  createFocusCameraOperations,
  scheduleResetView,
} from './sigmaFocusControls';
import type { IsolateState } from '../../hooks/domain/useExpandCollapseGraph.helpers';
import {
  applyIsolateOverride,
  hasVisibleNonFormerEmploymentEdge,
} from './sigmaNodeReducerHelpers';

/** Camera controls interface exposed to parent via ref. */
export interface SigmaCameraControls {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  /** Frame a node plus its visible direct neighbors (Story 61.3). */
  focusNode: (nodeId: string) => void;
  /** Frame the full visible extent (Story 61.3). */
  resetView: () => void;
  /**
   * Run the canvas's OWN node-click path — dimming, the inferred-edge overlay
   * and `onNodeClick` (Story 61.4). Search results and member lists call this
   * so their focus is structurally identical to a real click.
   */
  selectNode: (nodeId: string) => void;
  /** Post-`nodeReducer` visibility of `nodeId` (Story 61.4). */
  isNodeVisible: (nodeId: string) => boolean;
  /** Off-screen seed nodes bucketed by `entityType` (Story 61.5). */
  countHiddenSeedsByType: () => Record<string, number>;
}

/** Fallback rendered when the Sigma canvas crashes (needs hooks, so not in the class). */
const SigmaErrorFallback: React.FC = () => {
  const { tGraphMode } = useTranslation();
  return (
    <div className="flex items-center justify-center w-full h-full text-muted-foreground">
      <p>{tGraphMode('error.loadFailed')}</p>
    </div>
  );
};

/**
 * Error boundary wrapping Sigma — on crash, renders a simple error message.
 */
class SigmaErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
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
    if (this.state.hasError) {
      return <SigmaErrorFallback />;
    }
    return this.props.children;
  }
}

interface SigmaGraphCanvasProps {
  data: GraphData;
  options: GraphOptions;
  seedNodes?: SigmaNodeAttributes[];
  filterOptions?: GraphFilterOptions;
  /** Active graph node mode (Story 61.2) — authoritative over `filterOptions`. */
  viewMode?: GraphNodeMode;
  /** Whether this graph may use the per-mode position cache (Story 61.2).
   * False for the focused-entity 2-hop network, which shares the mode but is
   * not the mode's full seed. */
  layoutCacheEnabled?: boolean;
  /** True while this graph is the focused-entity 2-hop network (Story 61.5) —
   * the declutter policy never runs on a curated ego network. */
  isFocusedNetwork?: boolean;
  onNodeClick?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  /** Empty-canvas click — clears focus/selection in the parent (Story 61.3). */
  onPaneClick?: () => void;
  /**
   * True while a focus is active or queued. Suppresses the `layoutVersion`
   * auto-`animatedReset` below, which would otherwise fight the focus
   * animation (Story 61.3).
   */
  focusActive?: boolean;
  onMirrorStateChange?: (mirrorState: GraphMirrorState) => void;
  /** Ref callback to receive the resetToSeedView function from the graph hook */
  resetToSeedRef?: React.MutableRefObject<(() => void) | null>;
  /** Ref callback to receive sigma camera controls */
  cameraRef?: React.MutableRefObject<SigmaCameraControls | null>;
  /** Ref callback to expose the graphology graph for reading bridge/community attrs */
  graphRef?: React.MutableRefObject<import('graphology').MultiGraph | null>;
}

/** Transient hover state — not stored in graphology to avoid conflicts with shouldDim. */
interface HoverState {
  hoveredNode?: string;
  hoveredNeighbors?: Set<string>;
}

/**
 * Inner component that renders the real Sigma WebGL canvas (Phase 2).
 * Manages Sigma lifecycle, event wiring, hover dimming, and camera controls.
 */
const SigmaCanvasInner: React.FC<SigmaGraphCanvasProps> = ({
  data,
  options: _options,
  seedNodes,
  filterOptions,
  viewMode,
  layoutCacheEnabled,
  isFocusedNetwork,
  onNodeClick,
  onNodeDoubleClick,
  onPaneClick,
  focusActive = false,
  onMirrorStateChange,
  resetToSeedRef,
  cameraRef,
  graphRef,
}) => {
  const { tGraphMode } = useTranslation();
  const webglChecked = useRef(false);

  // Sigma DOM container and instance refs
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  // Gate for Sigma creation — false until the container reports a real width, so
  // `new Sigma` never throws "Container has no width" (see the hook).
  const containerWidthReady = useContainerWidthReady(containerRef);
  // SVG element for community halo overlay
  const halosRef = useRef<SVGSVGElement>(null);
  // Canvas for dashed-edge overlay (former employment)
  const dashCanvasRef = useRef<HTMLCanvasElement>(null);
  // Focus camera ops from the active Sigma lifecycle — click-to-isolate
  // frames through this rather than closing over a stale `focusOps`.
  const focusOpsRef = useRef<ReturnType<
    typeof createFocusCameraOperations
  > | null>(null);
  // Tracks whether click-to-isolate is currently active — read by the
  // capture-phase Esc handler below (Task 6) so it knows whether to
  // intercept the key or let it fall through to the graph-mode handler.
  const isolateActiveRef = useRef(false);

  // First-time hint state
  const [showHint, setShowHint] = useState(false);
  const hintChecked = useRef(false);

  // Mirrors isolateActiveRef for rendering — the ref alone can't drive a
  // re-render, so the isolate-hint overlay (Task 7) reads this state instead.
  // Kept in lockstep with isolateActiveRef at every write site: armed on
  // node click; cleared by pane-click, Escape, the graph-identity effect,
  // and the full-extent reset (clearIsolationForReset).
  const [isolateActive, setIsolateActive] = useState(false);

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

  // Set up the graphology graph if seed nodes are provided
  const expandCollapse = useExpandCollapseGraph({
    seedNodes: stableSeedNodes,
    filterOptions,
    viewMode,
    layoutCacheEnabled,
    isFocusedNetwork,
  });

  // Memoized boolean — used as useCallback dep; avoids non-primitive dep issues
  const hasSeedNodes = useMemo(
    () => (stableSeedNodes.length ?? 0) > 0,
    [stableSeedNodes]
  );

  // Inferred (suggested) co-attendance edges — overlaid for the selected contact.
  const {
    selectContact: selectInferredContact,
    clear: clearInferred,
    edgeMenu: inferredEdgeMenu,
    closeEdgeMenu: closeInferredEdgeMenu,
    handleConfirm: confirmInferred,
    handleDismiss: dismissInferred,
    attachContextMenu: attachInferredContextMenu,
  } = useSigmaInferredEdges({
    graph: expandCollapse.graph,
    sigmaRef,
    hasSeedNodes,
  });

  // Destructured so the callbacks below depend on the STABLE hook callbacks,
  // not the `expandCollapse` object whose identity changes every render.
  const { clearIsolation, resetToSeedView } = expandCollapse;

  // "Full visible extent" implies "no isolation" (Epic 61 retro item 1):
  // every full-extent reset handed out via the refs below clears the isolate
  // overlay first — the same transition pane-click and Escape perform.
  // Guarded on `isolateActiveRef` so the common no-isolation path performs
  // no graph writes; returns whether isolation was actually cleared.
  const clearIsolationForReset = useCallback((): boolean => {
    if (!isolateActiveRef.current) return false;
    isolateActiveRef.current = false;
    setIsolateActive(false);
    clearIsolation();
    return true;
  }, [clearIsolation]);

  // Expose resetToSeedView to parent via ref. Reset-to-seed is a full-extent
  // reset too: clear isolation BEFORE the re-layout so declutter + layout run
  // on the full visible set. Deps carry both callbacks — no stale closure —
  // and unmount nulls the ref (like graphRef/cameraRef below) so the wrapped
  // closure cannot outlive its hook instance.
  useEffect(() => {
    if (resetToSeedRef) {
      resetToSeedRef.current = () => {
        clearIsolationForReset();
        resetToSeedView();
      };
      return () => {
        resetToSeedRef.current = null;
      };
    }
    return undefined;
  }, [resetToSeedRef, clearIsolationForReset, resetToSeedView]);

  // Expose graphology graph for E2E testing and debugging. Also doubles as the
  // "new graph identity" hook: a new graph (mode switch / entity navigation /
  // re-seed) has no active isolation, so drop the stale flag here too — this
  // effect already fires exactly on `expandCollapse.graph` identity change,
  // which is what the Esc capture-phase handler below needs so it doesn't
  // wrongly swallow a keystroke meant for the graph-mode overlay handler.
  useEffect(() => {
    (window as any).__pfGraph = expandCollapse.graph;
    isolateActiveRef.current = false;
    setIsolateActive(false);
    return () => {
      delete (window as any).__pfGraph;
    };
  }, [expandCollapse.graph]);

  // Expose graphology graph to parent via ref (for bridge/community attribute reads)
  useEffect(() => {
    if (graphRef) {
      graphRef.current = expandCollapse.graph;
      return () => {
        graphRef.current = null;
      };
    }
    return undefined;
  }, [graphRef, expandCollapse.graph]);

  // Notify parent of mirror state changes
  const prevMirrorRef = useRef(expandCollapse.mirrorState);
  useEffect(() => {
    // E2E observability (mirrors __pfGraph / __pfSigma): chunked FA2 can
    // pause between chunks longer than a position-sampling window, so tests
    // gate layout barriers on the real settled signal, not sample stability.
    (window as any).__pfLayoutSettled =
      expandCollapse.mirrorState.layoutSettled;
    if (prevMirrorRef.current !== expandCollapse.mirrorState) {
      prevMirrorRef.current = expandCollapse.mirrorState;
      onMirrorStateChange?.(expandCollapse.mirrorState);
    }
  }, [expandCollapse.mirrorState, onMirrorStateChange]);

  // Check first-time hint setting
  useEffect(() => {
    if (hintChecked.current) return;
    hintChecked.current = true;

    settingsClient
      .get({ key: 'experimental.sigmaGraphHintDismissed' })
      .then((result) => {
        // getSetting returns the raw value as `data`; the typed interface
        // declares `{ value }`, so accept either shape defensively.
        const dismissed =
          (result.data as unknown) === true ||
          (result.data as { value?: unknown } | null)?.value === true;
        if (!result.success || !dismissed) {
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
    settingsClient
      .update({ 'experimental.sigmaGraphHintDismissed': true })
      .catch(() => {});
  }, []);

  // WebGL availability check — run once on mount. If WebGL is unavailable the
  // Sigma constructor below will throw and the error boundary shows the
  // fallback message; this check just makes the root cause explicit in logs.
  useEffect(() => {
    if (webglChecked.current) return;
    webglChecked.current = true;

    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      logger.info('SigmaGraphCanvas: WebGL availability check passed');
    } else {
      logger.error(
        'SigmaGraphCanvas: WebGL context not available in this Chromium renderer'
      );
    }
  }, []);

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

  // Stable event handler refs — kept current without re-registering sigma events
  const handleNodeClickRef = useRef<(nodeId: string) => void>(() => {});
  const handleNodeDoubleClickRef = useRef<(nodeId: string) => void>(() => {});
  const handleNodeRightClickRef = useRef<
    (nodeId: string, pos: { x: number; y: number }) => void
  >(() => {});
  const handlePaneClickRef = useRef<() => void>(() => {});
  // Always-current ref for the guarded isolation-clear: the renderer effect
  // runs on graph identity, not `expandCollapse` identity, so it must not
  // capture `clearIsolationForReset` directly (same idiom as handleNodeClickRef).
  const clearIsolationForResetRef = useRef<() => boolean>(() => false);

  // Wrap onNodeClick to isolate the clicked node's neighborhood (or, on a
  // curated ego network, keep the light-touch dim) when seed nodes are active.
  const handleNodeClick = useCallback(
    (nodeId: string) => {
      if (isFocusedNetwork) {
        // Ego network is already a curated set — keep the light-touch dim.
        if (hasSeedNodes) expandCollapse.selectNode(nodeId);
      } else if (hasSeedNodes) {
        expandCollapse.isolateSelection(nodeId); // hide non-neighborhood
        isolateActiveRef.current = true;
        setIsolateActive(true);
        const sigma = sigmaRef.current;
        // Frame the neighborhood after the reducer has re-run with the new
        // isolateState (mirrors the layoutVersion camera-reset pattern below).
        if (sigma) {
          sigma.once('afterRender', () =>
            focusOpsRef.current?.focusNode(nodeId)
          );
          sigma.refresh();
        }
      }
      // Overlay inferred (suggested) connections for the selected contact only.
      const { entityType } = resolveNodeMeta(nodeId);
      selectInferredContact(entityType === 'Contact' ? nodeId : null);
      onNodeClick?.(nodeId);
    },
    [
      isFocusedNetwork,
      hasSeedNodes,
      expandCollapse,
      onNodeClick,
      resolveNodeMeta,
      selectInferredContact,
    ]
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

  // Pane click: clear isolation + dimming, context menu, and (via the parent)
  // focus + details panel — one state transition (Story 61.3).
  const handlePaneClick = useCallback(() => {
    if (hasSeedNodes) {
      expandCollapse.clearIsolation();
      expandCollapse.clearAllDimming();
      isolateActiveRef.current = false;
      setIsolateActive(false);
      scheduleResetView(sigmaRef.current, focusOpsRef.current);
    }
    setContextMenu(null);
    clearInferred();
    onPaneClick?.();
  }, [hasSeedNodes, expandCollapse, clearInferred, onPaneClick]);

  // Latest focus flag, read by the layoutVersion auto-reset effect below.
  const focusActiveRef = useRef(focusActive);

  // Keep handler refs current so sigma event callbacks always call latest versions
  useEffect(() => {
    handleNodeClickRef.current = handleNodeClick;
    handleNodeDoubleClickRef.current = handleNodeDoubleClick;
    handleNodeRightClickRef.current = handleNodeRightClick;
    handlePaneClickRef.current = handlePaneClick;
    clearIsolationForResetRef.current = clearIsolationForReset;
    focusActiveRef.current = focusActive;
  });

  // ── Filter-as-lens ref — updated without re-creating Sigma instance ─────────
  // Always holds the latest filterOptions so edgeReducer/nodeReducer can read
  // it without being recreated. Changing filterOptions only calls sigma.refresh().
  const filterOptionsRef = useRef(filterOptions);
  useEffect(() => {
    filterOptionsRef.current = filterOptions;
    sigmaRef.current?.refresh();
  }, [filterOptions]);

  // Esc clears isolation. Capture phase so isolation clears before the
  // bubble-phase focus (`useFocusCamera`) and overlay (`useGraphModeKeyboard`)
  // Escape handlers run — but it deliberately does NOT stop propagation: a
  // single node click sets isolation, the focus chip AND the detail overlay
  // together, so one Escape must clear all three (the pre-isolate one-press
  // behavior), not force a second press. When not isolating, do nothing and
  // let those handlers own Escape.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isolateActiveRef.current) return;
      isolateActiveRef.current = false;
      setIsolateActive(false);
      expandCollapse.clearIsolation();
      scheduleResetView(sigmaRef.current, focusOpsRef.current);
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () =>
      window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [expandCollapse]);

  // ── Sigma instance lifecycle ───────────────────────────────────────────────
  // Re-create when graph identity changes (seedNodes → new graph via useMemo in hook)
  useEffect(() => {
    if (!containerRef.current || !hasSeedNodes || !containerWidthReady) return;

    const graph = expandCollapse.graph;

    // Hover state — stored outside graph to avoid conflicts with shouldDim
    const hoverState: HoverState = {};

    // Detect dark mode for WebGL label color (CSS classes don't reach canvas)
    const isDark = document.documentElement.classList.contains('dark');
    const labelColor = isDark ? '#e2e8f0' : '#1e293b';

    const renderer = new Sigma(graph, containerRef.current, {
      minCameraRatio: 0.05,
      maxCameraRatio: 20,
      renderEdgeLabels: false,
      defaultEdgeColor: '#94a3b8',
      defaultNodeColor: '#3b82f6',
      labelColor: { color: labelColor },
      // nodeReducer: filter-as-lens + hover dimming + shouldDim (click-selection dimming)
      nodeReducer: (node, nodeData) => {
        const res: Partial<NodeDisplayData> = { ...nodeData };

        // Isolate overlay (click-to-isolate) — takes precedence over every
        // other visibility rule below. 'in' forces visible, 'out' forces
        // hidden; an absent isolateState falls through to existing logic.
        if (applyIsolateOverride(nodeData.isolateState as IsolateState, res)) {
          return res;
        }

        // Visual filter — hide nodes that don't belong to the active mode
        const activeFilter = filterOptionsRef.current?.filterByRelationType;
        const isTagMode = activeFilter?.includes('tagged_with') === true;

        // In tag mode: hide Email/Phone nodes (not Contact, Tag, or Company)
        // Company nodes appear in the bottom Y-band of the layered layout
        if (isTagMode) {
          const entityType = nodeData.entityType as string | undefined;
          if (entityType === 'Email' || entityType === 'Phone') {
            res.hidden = true;
            res.label = '';
            return res;
          }
        }

        // "Show past employment" toggle off (Story 61.1, AC6) — hide a Contact
        // left with no OTHER visible edge once its only edge(s) were former
        // employment. Unlike the relation-type-filter exemption below, seed
        // nodes ARE hidden here: in full-load Company mode every node is a
        // seed, so the exemption would otherwise defeat the whole point of
        // the toggle.
        if (
          filterOptionsRef.current?.showOnlyCurrentEmployment &&
          nodeData.entityType === 'Contact' &&
          !hasVisibleNonFormerEmploymentEdge(graph, node)
        ) {
          res.hidden = true;
          res.label = '';
          return res;
        }

        // Hide nodes with no visible edges matching the active relation type filter.
        // Seed nodes are always visible — they are anchor points and should never
        // be hidden by the relation type filter (they may still be dimmed by hover/selection).
        if (activeFilter && activeFilter.length > 0 && !nodeData.isSeed) {
          let hasVisibleEdge = false;
          graph.forEachEdge(node, (_edge, edgeAttrs) => {
            if (!hasVisibleEdge) {
              const relationType = edgeAttrs.relationType as string | undefined;
              if (relationType && activeFilter.includes(relationType)) {
                hasVisibleEdge = true;
              }
            }
          });
          if (!hasVisibleEdge) {
            res.hidden = true;
            res.label = '';
            return res;
          }
        }

        // Hover dimming — transient, not stored in graph
        if (
          hoverState.hoveredNode &&
          node !== hoverState.hoveredNode &&
          !hoverState.hoveredNeighbors?.has(node)
        ) {
          res.color = '#cccccc';
          res.label = '';
          res.zIndex = 0;
          return res;
        }

        // Click-selection dimming — stored in graph as shouldDim
        if (nodeData.shouldDim) {
          res.color = '#cccccc';
          res.label = '';
          res.zIndex = 0;
          return res;
        }

        // Badge label decoration (hidden neighbor count)
        const hiddenCount = (nodeData.hiddenNeighborCount as number) || 0;
        if (hiddenCount > 0) {
          res.label = `${nodeData.label} (+${hiddenCount})`;
        }

        return res;
      },
      edgeReducer: (edge, edgeData) => {
        const res: Partial<EdgeDisplayData> = { ...edgeData };

        // Visual filter — hide edges not matching active relation type filter
        const activeFilter = filterOptionsRef.current?.filterByRelationType;
        if (activeFilter && activeFilter.length > 0) {
          const relationType = edgeData.relationType as string | undefined;
          if (!relationType || !activeFilter.includes(relationType)) {
            res.hidden = true;
            return res;
          }
        }

        // Hoist extremities — used by both hover isolation and bridge override below
        const [src, tgt] = graph.extremities(edge);

        if (hoverState.hoveredNode) {
          if (
            src !== hoverState.hoveredNode &&
            tgt !== hoverState.hoveredNode
          ) {
            res.hidden = true;
          }
        }

        // Color + weight encoding by relation type
        // Only restore hidden from edgeData if filter/hover logic hasn't already hidden this edge
        if (!res.hidden) {
          res.hidden = edgeData.hidden ?? false;
        }
        const relationType = edgeData.relationType as string | undefined;
        const isCurrent = (edgeData.isCurrent as boolean | undefined) ?? true;
        if (relationType === 'works_at') {
          if (!isCurrent) {
            // Former employment: hide from WebGL — drawn as dashed line on canvas overlay
            res.hidden = true;
            return res;
          }
          res.color = '#10b981'; // teal for current employment
          res.size = 2.5;
        } else if (
          relationType === 'tagged_with' ||
          relationType === 'knows' ||
          relationType === INFERRED_EDGE_TYPE
        ) {
          // Hide from WebGL — drawn as dashed/dotted lines on canvas overlay
          res.hidden = true;
          return res;
        } else {
          res.color = '#64748b';
          res.size = 1.0;
        }

        // Bridge edge override — amber if either endpoint is a bridge
        if (!res.hidden) {
          const srcBridge = graph.getNodeAttribute(src, 'isBridge') === true;
          const tgtBridge = graph.getNodeAttribute(tgt, 'isBridge') === true;
          if (srcBridge || tgtBridge) {
            res.color = '#f59e0b';
          }
        }

        return res;
      },
    });

    sigmaRef.current = renderer;
    // Expose the Sigma instance for E2E testing (mirrors __pfGraph below) —
    // tests need graphToViewport/camera to click nodes at real coordinates.
    (window as unknown as Record<string, unknown>).__pfSigma = renderer;

    // ── Hover events ──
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

    // ── Click events ──
    renderer.on('clickNode', ({ node }) => {
      handleNodeClickRef.current(node);
    });
    renderer.on('doubleClickNode', ({ node, event }) => {
      event.preventSigmaDefault(); // prevent zoom-on-double-click
      handleNodeDoubleClickRef.current(node);
    });
    renderer.on('rightClickNode', ({ node, event }) => {
      const native = event.original;
      const x = native instanceof MouseEvent ? native.clientX : 0;
      const y = native instanceof MouseEvent ? native.clientY : 0;
      handleNodeRightClickRef.current(node, { x, y });
    });
    renderer.on('clickStage', () => {
      handlePaneClickRef.current();
    });

    // ── Right-click on inferred (suggested) edges ──
    // Inferred edges are hidden from WebGL (drawn on the dashed overlay), so
    // Sigma's native edge events never fire — the hook binds a DOM contextmenu
    // listener that hit-tests them and opens the Confirm/Dismiss menu.
    const detachInferredContextMenu = attachInferredContextMenu(
      containerRef.current,
      renderer
    );

    // ── Node drag ──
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

    // ── Camera controls ──
    const focusOps = createFocusCameraOperations(renderer, graph);
    focusOpsRef.current = focusOps;
    if (cameraRef) {
      cameraRef.current = {
        zoomIn: () => renderer.getCamera().animatedZoom({ duration: 200 }),
        zoomOut: () => renderer.getCamera().animatedUnzoom({ duration: 200 }),
        reset: () => renderer.getCamera().animatedReset({ duration: 300 }),
        focusNode: focusOps.focusNode,
        // Full extent ⇒ no isolation (Epic 61 retro item 1): every caller
        // (Reset button, clearFocus, resetGraphView, mode handoff) inherits
        // the isolation-clear at this one seam. When isolation WAS active,
        // defer the camera math past the reducer re-run (scheduleResetView)
        // so it frames the restored full node set; otherwise this is exactly
        // the old focusOps.resetView passthrough.
        resetView: () =>
          clearIsolationForResetRef.current()
            ? scheduleResetView(renderer, focusOps)
            : focusOps.resetView(),
        // Through the same always-current ref sigma's own `clickNode` listener
        // uses — so this IS the click path, not a copy of it (Story 61.4).
        selectNode: (nodeId: string) => handleNodeClickRef.current(nodeId),
        isNodeVisible: focusOps.isNodeVisible,
        countHiddenSeedsByType: focusOps.countHiddenSeedsByType,
      };
    }

    // Manual gestures always beat an in-flight focus animation (Story 61.3).
    const detachGestureCancellation = attachCameraGestureCancellation(
      renderer,
      () => isDragging
    );

    // ── Overlays (community halos + dashed edges), redrawn each frame ──
    const haloSizeCache = { w: 0, h: 0 };
    const redrawOverlays = () => {
      drawCommunityHalos({
        svg: halosRef.current,
        container: containerRef.current,
        graph,
        renderer,
        filterByRelationType: filterOptionsRef.current?.filterByRelationType,
        sizeCache: haloSizeCache,
      });
      drawDashedEdges({
        canvas: dashCanvasRef.current,
        container: containerRef.current,
        graph,
        renderer,
        filterByRelationType: filterOptionsRef.current?.filterByRelationType,
        hideFormerEmployment:
          filterOptionsRef.current?.showOnlyCurrentEmployment,
      });
    };

    renderer.on('afterRender', redrawOverlays);

    logger.info('SigmaGraphCanvas: Sigma WebGL renderer created');

    return () => {
      detachInferredContextMenu();
      detachGestureCancellation();
      renderer.off('afterRender', redrawOverlays);
      renderer.kill();
      sigmaRef.current = null;
      focusOpsRef.current = null;
      delete (window as unknown as Record<string, unknown>).__pfSigma;
      if (cameraRef) cameraRef.current = null;
      logger.info('SigmaGraphCanvas: Sigma WebGL renderer killed');
    };
    // Re-run when graph identity or hasSeedNodes changes, or once the container
    // becomes measurable (containerWidthReady) so a deferred creation proceeds.
    // cameraRef/onFlagDisabled are stable refs — intentionally omitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandCollapse.graph, hasSeedNodes, containerWidthReady]);

  // Refresh sigma after any layout/dim operation (mirrorState is the proxy).
  // When layoutVersion bumps (seed load, mode-switch cleanup or declutter
  // re-apply — the three `syncMirror(…, bumpLayout: true)` sites), also reset
  // camera so it fits the new bounding box. Wait for afterRender so nodeExtent
  // is updated. NOTE: reset-to-seed is NOT in that list — `resetToSeedView`
  // ends in `syncMirror(null)`, which leaves `bumpLayout` at its `false`
  // default, so it re-lays out without ever reframing the camera.
  const prevLayoutVersionRef = useRef(0);
  useEffect(() => {
    sigmaRef.current?.refresh();
    const layoutChanged =
      expandCollapse.mirrorState.layoutVersion !== prevLayoutVersionRef.current;
    prevLayoutVersionRef.current = expandCollapse.mirrorState.layoutVersion;
    // While a focus is active or queued the camera belongs to the focus
    // animation — the whole-graph auto-reset would fight it (Story 61.3).
    if (layoutChanged && !focusActiveRef.current) {
      const sigma = sigmaRef.current;
      if (sigma) {
        sigma.once('afterRender', () => {
          // Guard against degenerate bbox when all nodes are hidden
          const visibleCount = expandCollapse.graph.filterNodes(
            (_: string, attrs: Record<string, unknown>) => !attrs.hidden
          ).length;
          if (visibleCount > 0) {
            sigma.getCamera().animatedReset({ duration: 300 });
          }
        });
      }
    }
    // expandCollapse.graph is read inside the afterRender callback only for
    // a visibility count guard — it shares identity with the Sigma lifecycle
    // effect above (which already depends on it). Including it here would
    // cause unnecessary re-runs on every graph identity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandCollapse.mirrorState]);

  return (
    <div className="relative w-full h-full">
      {/* Sigma WebGL canvas container */}
      <div
        ref={containerRef}
        className="w-full h-full"
        data-testid="sigma-canvas-container"
      />

      {/* Dashed-edge canvas overlay — former employment drawn as dashed lines */}
      <canvas
        ref={dashCanvasRef}
        className="absolute inset-0 pointer-events-none"
        aria-hidden="true"
      />

      {/* Community halo SVG overlay — absolutely positioned, non-interactive */}
      <svg
        ref={halosRef}
        className="absolute inset-0 pointer-events-none"
        aria-hidden="true"
      />

      {/* First-time hint */}
      {showHint && <GraphHintBar onDismiss={handleDismissHint} />}

      {/* Isolate hint — discoverability for "click background to show all" (Task 7) */}
      {isolateActive && (
        <div
          data-testid="graph-isolate-hint"
          role="status"
          aria-live="polite"
          className="absolute top-4 left-1/2 -translate-x-1/2 z-20 bg-background/95 backdrop-blur-sm border rounded-lg shadow-lg px-4 py-2 text-sm text-muted-foreground pointer-events-none select-none"
        >
          {tGraphMode('isolate.hint')}
        </div>
      )}

      {/* Context menu */}
      {contextMenu && (
        <EntityContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entity={contextMenu.entity}
          onClose={() => setContextMenu(null)}
          onViewDetails={() => {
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

      {/* Inferred-edge Confirm/Dismiss menu (dashed suggested connections) */}
      {inferredEdgeMenu && (
        <EdgeContextMenu
          x={inferredEdgeMenu.x}
          y={inferredEdgeMenu.y}
          evidence={inferredEdgeMenu.ref.evidence}
          onClose={closeInferredEdgeMenu}
          onConfirm={confirmInferred}
          onDismiss={dismissInferred}
        />
      )}
    </div>
  );
};

export const SigmaGraphCanvas: React.FC<SigmaGraphCanvasProps> = (props) => {
  return (
    <SigmaErrorBoundary>
      <SigmaCanvasInner {...props} />
    </SigmaErrorBoundary>
  );
};
