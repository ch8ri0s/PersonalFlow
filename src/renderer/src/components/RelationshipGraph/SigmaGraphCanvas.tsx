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
import { SigmaEventHandlers } from './SigmaEventHandlers';
import { EntityContextMenu } from './EntityContextMenu';
import { useExpandCollapseGraph } from '../../hooks/domain/useExpandCollapseGraph';
import { useGraphNavigation } from '../../hooks/domain/useGraphNavigation';
import { useTranslation } from '../../hooks';
import type { SigmaNodeAttributes } from '../../hooks/domain/useGraphSeed';
import type { GraphData, GraphOptions } from './types';
import type {
  GraphFilterOptions,
  GraphMirrorState,
} from '../../hooks/domain/useExpandCollapseGraph';
import type { EntityNodeData } from './types';
import { useUIStore } from '../../stores/uiStore';
import { drawDashedEdges } from './drawDashedEdges';

// TODO: Always-visible expand affordance for trackpad users (no hover) — Epic 31 backlog

/** Community halo color palette — cycled by communityId % COMMUNITY_COLORS.length */
const COMMUNITY_COLORS = [
  '#3b82f6',
  '#8b5cf6',
  '#f59e0b',
  '#10b981',
  '#ec4899',
  '#06b6d4',
  '#f97316',
  '#84cc16',
  '#a855f7',
  '#14b8a6',
];

/** Camera controls interface exposed to parent via ref. */
export interface SigmaCameraControls {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
}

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
      return (
        <div className="flex items-center justify-center w-full h-full text-muted-foreground">
          <p>Graph visualization failed to load. Please try refreshing.</p>
        </div>
      );
    }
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
  /** Ref callback to receive sigma camera controls */
  cameraRef?: React.MutableRefObject<SigmaCameraControls | null>;
  /** Ref callback to expose the graphology graph for reading bridge/community attrs */
  graphRef?: React.MutableRefObject<import('graphology').MultiGraph | null>;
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
        aria-label={tGraphMode('hint.dismiss')}
      >
        &times;
      </button>
    </div>
  );
};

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
  onNodeClick,
  onNodeDoubleClick,
  onFlagDisabled,
  onMirrorStateChange,
  resetToSeedRef,
  cameraRef,
  graphRef,
}) => {
  const pocChecked = useRef(false);
  const { tGraphMode: _tGraphMode } = useTranslation();

  // Sigma DOM container and instance refs
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  // SVG element for community halo overlay
  const halosRef = useRef<SVGSVGElement>(null);
  // Canvas for dashed-edge overlay (former employment)
  const dashCanvasRef = useRef<HTMLCanvasElement>(null);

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

  // Read min-connections filter from store.
  // For small graphs (< 50 seeds), bypass the filter — show everything.
  const storedMinSeedConnections = useUIStore(
    (state) => state.graphMode.minSeedConnections
  );
  const minSeedConnections =
    stableSeedNodes.length < 50 ? 0 : storedMinSeedConnections;

  // Set up expand/collapse graph if seed nodes are provided
  const expandCollapse = useExpandCollapseGraph({
    seedNodes: stableSeedNodes,
    filterOptions,
    minSeedConnections,
  });

  // Memoized boolean — used as useCallback dep; avoids non-primitive dep issues
  const hasSeedNodes = useMemo(
    () => (stableSeedNodes.length ?? 0) > 0,
    [stableSeedNodes]
  );

  // Expose resetToSeedView to parent via ref
  useEffect(() => {
    if (resetToSeedRef) {
      resetToSeedRef.current = expandCollapse.resetToSeedView;
    }
  }, [resetToSeedRef, expandCollapse.resetToSeedView]);

  // Expose graphology graph for E2E testing and debugging
  useEffect(() => {
    (window as any).__pfGraph = expandCollapse.graph;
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

  // WebGL POC check — run once on mount
  useEffect(() => {
    if (pocChecked.current) return;
    pocChecked.current = true;

    const runPocChecks = async () => {
      try {
        const canvas = document.createElement('canvas');
        const gl =
          canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!gl) {
          throw new Error(
            'WebGL context not available in this Chromium renderer'
          );
        }
        logger.info('SigmaGraphCanvas: All POC checks passed');
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Unknown POC check failure';
        logger.error(
          'SigmaGraphCanvas: POC check failed, disabling sigma flag',
          { error: message }
        );
        await settingsClient
          .update({ 'experimental.sigmaGraph': false })
          .catch(() => {});
        onFlagDisabled?.();
      }
    };

    runPocChecks();
  }, [onFlagDisabled]);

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

  // Wrap onNodeClick to delegate to expand/collapse when seed nodes active.
  const handleNodeClick = useCallback(
    (nodeId: string) => {
      if (hasSeedNodes) {
        expandCollapse.selectNode(nodeId); // dim non-neighbors immediately
        expandCollapse.handleNodeClick(nodeId); // expand/collapse (async)
      }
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

  // Keep handler refs current so sigma event callbacks always call latest versions
  useEffect(() => {
    handleNodeClickRef.current = handleNodeClick;
    handleNodeDoubleClickRef.current = handleNodeDoubleClick;
    handleNodeRightClickRef.current = handleNodeRightClick;
    handlePaneClickRef.current = handlePaneClick;
  });

  // ── Filter-as-lens ref — updated without re-creating Sigma instance ─────────
  // Always holds the latest filterOptions so edgeReducer/nodeReducer can read
  // it without being recreated. Changing filterOptions only calls sigma.refresh().
  const filterOptionsRef = useRef(filterOptions);
  useEffect(() => {
    filterOptionsRef.current = filterOptions;
    sigmaRef.current?.refresh();
  }, [filterOptions]);

  // ── Sigma instance lifecycle ───────────────────────────────────────────────
  // Re-create when graph identity changes (seedNodes → new graph via useMemo in hook)
  useEffect(() => {
    if (!containerRef.current || !hasSeedNodes) return;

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

        // Badge label decoration (hidden neighbor count, loading, expanded)
        const hiddenCount = (nodeData.hiddenNeighborCount as number) || 0;
        const isLoading = nodeData.loadingNeighbors === true;
        const isExpanded = nodeData.expanded === true;
        if (isLoading) {
          res.label = `${nodeData.label} (...)`;
        } else if (isExpanded) {
          res.label = `${nodeData.label} (\u2212)`;
        } else if (hiddenCount > 0) {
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
        } else if (relationType === 'tagged_with' || relationType === 'knows') {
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
    if (cameraRef) {
      cameraRef.current = {
        zoomIn: () => renderer.getCamera().animatedZoom({ duration: 200 }),
        zoomOut: () => renderer.getCamera().animatedUnzoom({ duration: 200 }),
        reset: () => renderer.getCamera().animatedReset({ duration: 300 }),
      };
    }

    // ── Community halo overlay ──
    // Redraws SVG ellipses after every Sigma render pass.
    let haloSvgW = 0;
    let haloSvgH = 0;
    const clearSvg = (svg: SVGSVGElement) => {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
    };
    const redrawHalos = () => {
      const svg = halosRef.current;
      if (!svg) return;

      // No halos in Tags mode — layered bands provide visual grouping
      const activeFilter = filterOptionsRef.current?.filterByRelationType;
      const isTagsMode = activeFilter?.includes('tagged_with') === true;
      if (isTagsMode) {
        clearSvg(svg);
        return;
      }

      // Sync SVG dimensions to Sigma container (only when changed to avoid forced layout every frame)
      const container = containerRef.current;
      if (container) {
        const w = container.offsetWidth;
        const h = container.offsetHeight;
        if (w !== haloSvgW || h !== haloSvgH) {
          haloSvgW = w;
          haloSvgH = h;
          svg.setAttribute('width', String(w));
          svg.setAttribute('height', String(h));
        }
      }

      // Group visible nodes by communityId
      const communityNodes = new Map<number, string[]>();
      graph.forEachNode((id, attrs) => {
        if (attrs.hidden) return;
        const cid = attrs.communityId as number | undefined;
        if (cid === undefined || cid === -1) return;
        if (!communityNodes.has(cid)) communityNodes.set(cid, []);
        communityNodes.get(cid)!.push(id);
      });

      // Clear previous halos
      clearSvg(svg);

      const PADDING = 20;
      communityNodes.forEach((nodeIds, cid) => {
        if (nodeIds.length < 2) return; // skip singletons

        let minX = Infinity,
          minY = Infinity,
          maxX = -Infinity,
          maxY = -Infinity;

        for (const id of nodeIds) {
          const gx = graph.getNodeAttribute(id, 'x') as number;
          const gy = graph.getNodeAttribute(id, 'y') as number;
          const vp = renderer.graphToViewport({ x: gx, y: gy });
          if (vp.x < minX) minX = vp.x;
          if (vp.y < minY) minY = vp.y;
          if (vp.x > maxX) maxX = vp.x;
          if (vp.y > maxY) maxY = vp.y;
        }

        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const rx = Math.max((maxX - minX) / 2 + PADDING, PADDING);
        const ry = Math.max((maxY - minY) / 2 + PADDING, PADDING);
        const color = COMMUNITY_COLORS[cid % COMMUNITY_COLORS.length];

        const ellipse = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'ellipse'
        );
        ellipse.setAttribute('cx', String(cx));
        ellipse.setAttribute('cy', String(cy));
        ellipse.setAttribute('rx', String(rx));
        ellipse.setAttribute('ry', String(ry));
        ellipse.setAttribute('fill', color);
        ellipse.setAttribute('fill-opacity', '0.08');
        ellipse.setAttribute('stroke', color);
        ellipse.setAttribute('stroke-opacity', '0.20');
        ellipse.setAttribute('stroke-width', '1.5');
        ellipse.setAttribute('stroke-dasharray', '5,3');
        svg.appendChild(ellipse);
      });

      // Draw bridge glow rings (amber circles behind bridge nodes)
      graph.forEachNode((id, attrs) => {
        if (attrs.hidden || attrs.isBridge !== true) return;
        const gx = attrs.x as number | undefined;
        const gy = attrs.y as number | undefined;
        const nodeSize = attrs.size as number | undefined;
        // Skip nodes that haven't been positioned by layout yet
        if (gx == null || gy == null || nodeSize == null) return;
        if (!isFinite(gx) || !isFinite(gy) || !isFinite(nodeSize)) return;
        const vp = renderer.graphToViewport({ x: gx, y: gy });
        // Divide by ratio so the glow ring tracks the visual node size at all zoom levels
        const cameraRatio = renderer.getCamera().ratio;
        const glowR =
          cameraRatio > 0 ? (nodeSize * 1.8) / cameraRatio : nodeSize * 1.8;

        const circle = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'circle'
        );
        circle.setAttribute('cx', String(vp.x));
        circle.setAttribute('cy', String(vp.y));
        circle.setAttribute('r', String(Math.max(glowR, 6)));
        circle.setAttribute('fill', '#f59e0b');
        circle.setAttribute('fill-opacity', '0.25');
        circle.setAttribute('stroke', '#f59e0b');
        circle.setAttribute('stroke-opacity', '0.50');
        circle.setAttribute('stroke-width', '1');
        svg.appendChild(circle);
      });
    };

    const redrawOverlays = () => {
      redrawHalos();
      drawDashedEdges({
        canvas: dashCanvasRef.current,
        container: containerRef.current,
        graph,
        renderer,
        filterByRelationType: filterOptionsRef.current?.filterByRelationType,
      });
    };

    renderer.on('afterRender', redrawOverlays);

    logger.info('SigmaGraphCanvas: Sigma WebGL renderer created');

    return () => {
      renderer.off('afterRender', redrawOverlays);
      renderer.kill();
      sigmaRef.current = null;
      if (cameraRef) cameraRef.current = null;
      logger.info('SigmaGraphCanvas: Sigma WebGL renderer killed');
    };
    // Re-run when graph identity or hasSeedNodes changes.
    // cameraRef/onFlagDisabled are stable refs — intentionally omitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandCollapse.graph, hasSeedNodes]);

  // Refresh sigma after any expand/collapse/dim operation (mirrorState is the proxy).
  // When layoutVersion bumps (seed load or minConnections change), also reset camera
  // so it fits the new bounding box. Wait for afterRender so nodeExtent is updated.
  const prevLayoutVersionRef = useRef(0);
  useEffect(() => {
    sigmaRef.current?.refresh();
    const layoutChanged =
      expandCollapse.mirrorState.layoutVersion !== prevLayoutVersionRef.current;
    prevLayoutVersionRef.current = expandCollapse.mirrorState.layoutVersion;
    if (layoutChanged) {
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
      {/* Keyboard event handler (Cmd+Z undo) — renderless */}
      {hasSeedNodes && (
        <SigmaEventHandlers
          graph={expandCollapse.graph}
          onUndo={expandCollapse.handleUndo}
        />
      )}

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
    </div>
  );
};

interface SigmaGraphCanvasFullProps extends SigmaGraphCanvasProps {
  fallbackData?: GraphData;
  fallbackOptions?: GraphOptions;
}

export const SigmaGraphCanvas: React.FC<SigmaGraphCanvasFullProps> = (
  props
) => {
  return (
    <SigmaErrorBoundary>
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
        cameraRef={props.cameraRef}
        graphRef={props.graphRef}
      />
    </SigmaErrorBoundary>
  );
};
