// SPDX-License-Identifier: EUPL-1.2
/**
 * sigmaFocusControls — the thin Sigma glue between the pure framing
 * calculator (`focusCamera.ts`) and the live renderer (Story 61.3).
 *
 * Lives outside `SigmaGraphCanvas.tsx` for two reasons: that file is
 * coverage-excluded (`vitest.config.ts`) and it sits ~66 effective lines
 * below its ESLint `max-lines` budget. Sigma/graphology are imported
 * **type-only**, so this module carries no runtime dependency on either and
 * is unit-testable against plain fakes.
 */

import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';
import type { IsolateState } from '../../hooks/domain/useExpandCollapseGraph.helpers';
import {
  FOCUS_DURATION_MS,
  FOCUS_PADDING,
  MIN_FOCUS_RATIO,
  computeFrameTarget,
  type FramePoint,
  type FrameTarget,
  type FrameViewport,
} from './focusCamera';

export interface FocusCameraOperations {
  /** Frame `nodeId` plus its visible direct neighbors. */
  focusNode: (nodeId: string) => void;
  /** Frame every currently visible node — the one "full extent" definition. */
  resetView: () => void;
  /**
   * Is `nodeId` actually on screen right now? (Story 61.4.)
   *
   * The single visibility predicate in the app — search badges, the member
   * list and the mode-switch handoff all pull this rather than re-deriving
   * "should this be visible" from entity type + mode.
   */
  isNodeVisible: (nodeId: string) => boolean;
  /**
   * Seed nodes that are NOT on screen right now, bucketed by `entityType`
   * (Story 61.5).
   *
   * Reuses the same `isNodeVisible` rule rather than adding a fourth
   * visibility predicate, so the disclosed count can never disagree with what
   * the user is looking at — including nodes hidden only by the `nodeReducer`
   * (past-employment orphans, relation-filter mismatches).
   */
  countHiddenSeedsByType: () => Record<string, number>;
}

/** Viewport corners in framed-graph space, or `null` when unmeasured. */
function readViewport(renderer: Sigma): FrameViewport | null {
  const { width, height } = renderer.getDimensions();
  // NaN-safe: `<= 0` would let a NaN dimension through (`NaN <= 0` is false).
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(height) ||
    height <= 0
  ) {
    return null;
  }
  return {
    tl: renderer.viewportToFramedGraph({ x: 0, y: 0 }),
    br: renderer.viewportToFramedGraph({ x: width, y: height }),
  };
}

/**
 * Post-`nodeReducer` display points for `ids`, skipping anything hidden.
 *
 * `getNodeDisplayData` is the single visibility source: its `hidden` collapses
 * graphology's own flag, the reducer's filter/past-employment/tag hides and
 * the seed exemptions into one boolean, and its coordinates are already
 * normalized into framed-graph (camera) space.
 */
/**
 * THE visibility rule, stated once: the node's post-reducer point, or `null`
 * when it is not on screen.
 *
 * An absent cache entry means the node is not in the graph at all — that is
 * "not visible", not "unknown". Writing it as `display?.hidden !== true` would
 * invert exactly that case.
 */
function visibleDisplayPoint(
  renderer: Sigma,
  nodeId: string
): FramePoint | null {
  const display = renderer.getNodeDisplayData(nodeId);
  if (display === undefined || display.hidden === true) return null;
  return { x: display.x, y: display.y };
}

function visiblePoints(renderer: Sigma, ids: Iterable<string>): FramePoint[] {
  const points: FramePoint[] = [];
  for (const id of ids) {
    const point = visibleDisplayPoint(renderer, id);
    if (point !== null) points.push(point);
  }
  return points;
}

function animateTo(renderer: Sigma, target: FrameTarget): void {
  void renderer.getCamera().animate(target, {
    duration: FOCUS_DURATION_MS,
    easing: 'quadraticInOut',
  });
}

export function createFocusCameraOperations(
  renderer: Sigma,
  graph: MultiGraph
): FocusCameraOperations {
  /** Frame over ALL visible nodes — shared by resetView and the outer clamp. */
  const frameAll = (
    view: FrameViewport,
    currentRatio: number,
    currentCenter?: FramePoint
  ): FrameTarget | null =>
    computeFrameTarget(
      visiblePoints(renderer, graph.nodes()),
      view,
      currentRatio,
      { padding: FOCUS_PADDING, minRatio: MIN_FOCUS_RATIO, currentCenter }
    );

  const focusNode = (nodeId: string): void => {
    if (!graph.hasNode(nodeId)) return;
    const view = readViewport(renderer);
    if (!view) return;

    const { x, y, ratio } = renderer.getCamera().getState();
    const target = computeFrameTarget(
      visiblePoints(renderer, [nodeId, ...graph.neighbors(nodeId)]),
      view,
      ratio,
      {
        padding: FOCUS_PADDING,
        minRatio: MIN_FOCUS_RATIO,
        // Never zoom out past the full visible extent (giant-hub clamp).
        maxRatio: frameAll(view, ratio)?.ratio,
        currentCenter: { x, y },
      }
    );
    if (target) animateTo(renderer, target);
  };

  const resetView = (): void => {
    const view = readViewport(renderer);
    if (!view) return;
    const { x, y, ratio } = renderer.getCamera().getState();
    const target = frameAll(view, ratio, { x, y });
    if (target) animateTo(renderer, target);
  };

  const isNodeVisible = (nodeId: string): boolean =>
    visibleDisplayPoint(renderer, nodeId) !== null;

  const countHiddenSeedsByType = (): Record<string, number> => {
    // A plain object keyed by entityType — `Object.create(null)` so a type
    // literally named "constructor" cannot collide with a prototype member.
    const counts: Record<string, number> = Object.create(null);
    graph.forEachNode((nodeId, attrs) => {
      if (attrs.isSeed !== true) return;
      // Skip seeds hidden by the isolate overlay ('in' or 'out') — this chip
      // is declutter-only copy. During isolate every non-'in' seed reads
      // hidden post-reducer, which would otherwise inflate the count with
      // isolate-out seeds; the separate isolate hint already covers that
      // disclosure. Only a seed with no isolateState at all (declutter's own
      // domain) counts here.
      const isolateState = attrs.isolateState as IsolateState;
      if (isolateState === 'in' || isolateState === 'out') return;
      if (isNodeVisible(nodeId)) return;
      const entityType =
        typeof attrs.entityType === 'string' ? attrs.entityType : 'Unknown';
      counts[entityType] = (counts[entityType] ?? 0) + 1;
    });
    return counts;
  };

  return { focusNode, resetView, isNodeVisible, countHiddenSeedsByType };
}

/**
 * Frames the full visible extent once Sigma's next render lands — shared by
 * `handlePaneClick` and the camera controls' isolation clear
 * (`clearIsolation`, which the graph's Escape calls; Story 86.10).
 */
export function scheduleResetView(
  sigma: Sigma | null,
  focusOps: FocusCameraOperations | null
): void {
  sigma?.once('afterRender', () => focusOps?.resetView());
  sigma?.refresh();
}

/**
 * Stop an in-flight camera animation.
 *
 * `camera.setState()` does NOT cancel a running animation — the animation's
 * next frame simply overwrites it. A zero-duration `animate` re-enters
 * `animate`'s own `cancelAnimationFrame` branch, which is a clean stop.
 */
export function cancelCameraAnimation(renderer: Sigma): void {
  const camera = renderer.getCamera();
  if (!camera.isAnimated()) return;
  void camera.animate(camera.getState(), { duration: 0 });
}

/**
 * Bind the manual-gesture hooks that must always beat the focus animation.
 *
 * Only wheel and stage-drag need explicit listeners: `animatedZoom` /
 * `animatedUnzoom` (the zoom buttons and Sigma's own wheel zoom) re-enter
 * `animate` and therefore self-cancel. Node drag is not a camera gesture —
 * it sets `sigmaDefaultPrevented`, which `isNodeDragging` reports.
 *
 * @returns a detach function.
 */
export function attachCameraGestureCancellation(
  renderer: Sigma,
  isNodeDragging: () => boolean
): () => void {
  const captor = renderer.getMouseCaptor();

  const onWheel = () => cancelCameraAnimation(renderer);
  const onMoveBody = () => {
    // `mousemovebody` fires on every mouse move, not just drags.
    if (!captor.isMouseDown || isNodeDragging()) return;
    cancelCameraAnimation(renderer);
  };

  captor.on('wheel', onWheel);
  captor.on('mousemovebody', onMoveBody);

  return () => {
    captor.off('wheel', onWheel);
    captor.off('mousemovebody', onMoveBody);
  };
}
