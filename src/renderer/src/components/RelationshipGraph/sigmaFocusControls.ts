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
}

/** Viewport corners in framed-graph space, or `null` when unmeasured. */
function readViewport(renderer: Sigma): FrameViewport | null {
  const { width, height } = renderer.getDimensions();
  if (!(width > 0) || !(height > 0)) return null;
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
function visiblePoints(renderer: Sigma, ids: Iterable<string>): FramePoint[] {
  const points: FramePoint[] = [];
  for (const id of ids) {
    const display = renderer.getNodeDisplayData(id);
    if (!display || display.hidden === true) continue;
    points.push({ x: display.x, y: display.y });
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

  return { focusNode, resetView };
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
