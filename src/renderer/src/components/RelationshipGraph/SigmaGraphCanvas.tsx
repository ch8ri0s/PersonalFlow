// SPDX-License-Identifier: EUPL-1.2
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Sigma from 'sigma';
import { logger } from '../../utils/logger';
import { settingsClient } from '../../ipc/clients';
import { EntityContextMenu } from './EntityContextMenu';
import { EdgeContextMenu } from './EdgeContextMenu';
import { GraphHintBar } from './GraphHintBar';
import { useSigmaInferredEdges } from './hooks/useSigmaInferredEdges';
import { useContainerWidthReady } from './hooks/useContainerWidthReady';
import { useSigmaContainerResize } from './hooks/useSigmaContainerResize';
import { useExpandCollapseGraph } from '../../hooks/domain/useExpandCollapseGraph';
import { useGraphNavigation } from '../../hooks/domain/useGraphNavigation';
import { useTranslation } from '../../hooks';
import type { EntityNodeData } from './types';
import { SigmaErrorBoundary } from './SigmaErrorBoundary';
import { createOverlayRedraw } from './sigmaOverlayRedraw';
import {
  attachClickEvents,
  attachHoverEvents,
  attachNodeDrag,
} from './sigmaEventBindings';
import type { SigmaGraphCanvasProps } from './SigmaGraphCanvas.types';

export type { SigmaCameraControls } from './SigmaGraphCanvas.types';
import {
  createEdgeReducer,
  createNodeReducer,
  type HoverState,
} from './sigmaReducers';
import {
  attachCameraGestureCancellation,
  createFocusCameraOperations,
  scheduleResetView,
} from './sigmaFocusControls';
import { createCameraCarryOver } from './sigmaCameraCarryOver';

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
  keepCamera = false,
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
  // A container size change (sidebar, AI panel) refreshes, never recentres.
  useSigmaContainerResize(containerRef, sigmaRef);
  // SVG element for community halo overlay
  const halosRef = useRef<SVGSVGElement>(null);
  // Canvas for dashed-edge overlay (former employment)
  const dashCanvasRef = useRef<HTMLCanvasElement>(null);
  // Focus camera ops from the active Sigma lifecycle — click-to-isolate
  // frames through this rather than closing over a stale `focusOps`.
  const focusOpsRef = useRef<ReturnType<
    typeof createFocusCameraOperations
  > | null>(null);
  // Carries the camera across a refresh rebuild (Story 86.5) — one per canvas.
  const cameraCarryOver = useMemo(createCameraCarryOver, []);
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
    carryPositions: keepCamera,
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
    // The outgoing selection, re-applied if this is a kept refresh (86.5).
    const { selectedNodeId } = expandCollapse.mirrorState;
    const selected = isolateActiveRef.current || isFocusedNetwork;
    cameraCarryOver.noteSelection(selected ? selectedNodeId : null);
    isolateActiveRef.current = false;
    setIsolateActive(false);
    return () => {
      delete (window as any).__pfGraph;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- graph identity only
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
    if (!hasSeedNodes) cameraCarryOver.discard(); // no replacement (86.5)
    if (!containerRef.current || !hasSeedNodes || !containerWidthReady) return;

    const graph = expandCollapse.graph;

    // Hover state — stored outside graph to avoid conflicts with shouldDim
    const hoverState: HoverState = {};

    const reducerContext = { graph, hoverState, filterOptionsRef };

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
      // Frame-time appearance rules live in ./sigmaReducers.
      nodeReducer: createNodeReducer(reducerContext),
      edgeReducer: createEdgeReducer(reducerContext),
    });

    sigmaRef.current = renderer;
    // A refresh keeps the outgoing renderer's camera (Story 86.5).
    cameraCarryOver.restore(renderer, { graph, mode: viewMode, keepCamera });
    // Expose the Sigma instance for E2E testing (mirrors __pfGraph below) —
    // tests need graphToViewport/camera to click nodes at real coordinates.
    (window as unknown as Record<string, unknown>).__pfSigma = renderer;

    attachHoverEvents(renderer, graph, hoverState);
    attachClickEvents(renderer, {
      onNodeClick: handleNodeClickRef,
      onNodeDoubleClick: handleNodeDoubleClickRef,
      onNodeRightClick: handleNodeRightClickRef,
      onPaneClick: handlePaneClickRef,
    });

    // ── Right-click on inferred (suggested) edges ──
    // Inferred edges are hidden from WebGL (drawn on the dashed overlay), so
    // Sigma's native edge events never fire — the hook binds a DOM contextmenu
    // listener that hit-tests them and opens the Confirm/Dismiss menu.
    const detachInferredContextMenu = attachInferredContextMenu(
      containerRef.current,
      renderer
    );

    const nodeDrag = attachNodeDrag(renderer, graph);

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
      nodeDrag.isDragging
    );

    // ── Overlays (community halos + dashed edges), redrawn each frame ──
    const overlayHandle = createOverlayRedraw({
      graph,
      renderer,
      halosRef,
      dashCanvasRef,
      filterOptionsRef,
    });

    renderer.on('afterRender', overlayHandle.redraw);

    logger.info('SigmaGraphCanvas: Sigma WebGL renderer created');

    return () => {
      detachInferredContextMenu();
      detachGestureCancellation();
      renderer.off('afterRender', overlayHandle.redraw);
      overlayHandle.dispose();
      cameraCarryOver.capture(renderer);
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
    // animation — the whole-graph auto-reset would fight it (Story 61.3). A
    // graph rebuilt by a refresh keeps its restored camera (Story 86.5).
    const mayReframe = cameraCarryOver.mayReframe(
      expandCollapse.graph,
      viewMode
    );
    if (layoutChanged && !focusActiveRef.current && mayReframe) {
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
    // A kept refresh re-applies the outgoing selection once settled (86.5).
    const carried = expandCollapse.mirrorState.layoutSettled
      ? cameraCarryOver.takeSelection(expandCollapse.graph)
      : null;
    if (carried !== null && expandCollapse.graph.hasNode(carried)) {
      if (isFocusedNetwork) expandCollapse.selectNode(carried);
      else {
        expandCollapse.isolateSelection(carried);
        isolateActiveRef.current = true;
        setIsolateActive(true);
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
    <SigmaErrorBoundary fallback={props.errorFallback}>
      <SigmaCanvasInner {...props} />
    </SigmaErrorBoundary>
  );
};
