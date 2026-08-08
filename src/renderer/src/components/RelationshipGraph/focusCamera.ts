// SPDX-License-Identifier: EUPL-1.2
/**
 * focusCamera — pure framing calculator for the focus-driven camera
 * (Story 61.3).
 *
 * Deliberately dependency-free: no Sigma, no graphology, no React. All inputs
 * are plain points already expressed in *framed-graph space* (the same space
 * `camera.x` / `camera.y` live in), which is exactly what Sigma's
 * post-`nodeReducer` display cache returns. Keeping the math here means it is
 * unit-testable — `SigmaGraphCanvas.tsx` is coverage-excluded.
 */

/** Fraction of the viewport left empty on each side of the framed bbox. */
export const FOCUS_PADDING = 0.15;

/** Duration of the focus / reset camera animation, in milliseconds. */
export const FOCUS_DURATION_MS = 300;

/**
 * Lower clamp on the camera ratio (Sigma ratios are "smaller = more zoomed
 * in"). Frames a lone node at a readable zoom instead of diving into it.
 */
export const MIN_FOCUS_RATIO = 0.15;

/** Near-no-op centre tolerance, as a fraction of the current view extent. */
export const FOCUS_NOOP_CENTER_TOLERANCE = 0.02;

/** Near-no-op ratio tolerance, relative to the current camera ratio. */
export const FOCUS_NOOP_RATIO_TOLERANCE = 0.02;

/** Smallest usable viewport fraction, guarding a pathological padding value. */
const MIN_USABLE_FRACTION = 0.05;

export interface FramePoint {
  readonly x: number;
  readonly y: number;
}

/** Current viewport corners, in framed-graph space. */
export interface FrameViewport {
  readonly tl: FramePoint;
  readonly br: FramePoint;
}

export interface FrameCameraState extends FramePoint {
  readonly ratio: number;
}

export interface FrameTarget {
  readonly x: number;
  readonly y: number;
  readonly ratio: number;
}

export interface FrameExtent {
  readonly width: number;
  readonly height: number;
}

export interface ComputeFrameTargetOptions {
  /** Defaults to {@link FOCUS_PADDING}. */
  padding?: number;
  /** Defaults to {@link MIN_FOCUS_RATIO}. */
  minRatio?: number;
  /** Upper clamp — normally the reset ratio. Defaults to unbounded. */
  maxRatio?: number;
  /**
   * Current camera centre. When supplied, a target that is within tolerance
   * of the current camera state returns `null` so the caller can skip the
   * animation entirely.
   */
  currentCenter?: FramePoint;
}

interface BoundingBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Axis-aligned bbox over the finite points, or `null` when there are none. */
function boundingBox(points: readonly FramePoint[]): BoundingBox | null {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  if (minX > maxX) return null;
  return { minX, maxX, minY, maxY };
}

/** Absolute width/height of the viewport, orientation-agnostic. */
export function viewportExtent(view: FrameViewport): FrameExtent {
  return {
    width: Math.abs(view.br.x - view.tl.x),
    height: Math.abs(view.br.y - view.tl.y),
  };
}

/**
 * True when animating to `target` would not visibly move the camera.
 * Centre tolerance is relative to the view extent; ratio tolerance is
 * relative to the current ratio.
 */
export function isNearNoOp(
  target: FrameTarget,
  current: FrameCameraState,
  extent: FrameExtent
): boolean {
  if (
    Math.abs(target.x - current.x) >
    extent.width * FOCUS_NOOP_CENTER_TOLERANCE
  ) {
    return false;
  }
  if (
    Math.abs(target.y - current.y) >
    extent.height * FOCUS_NOOP_CENTER_TOLERANCE
  ) {
    return false;
  }
  const ratioTolerance = Math.abs(current.ratio) * FOCUS_NOOP_RATIO_TOLERANCE;
  return Math.abs(target.ratio - current.ratio) <= ratioTolerance;
}

/**
 * Frame `points` inside the current viewport.
 *
 * Returns `null` — meaning "do not move the camera" — when there is nothing
 * to frame, when the viewport has not been measured yet, or when the result
 * would be a near-no-op.
 */
export function computeFrameTarget(
  points: readonly FramePoint[],
  view: FrameViewport,
  currentRatio: number,
  opts: ComputeFrameTargetOptions = {}
): FrameTarget | null {
  if (!Number.isFinite(currentRatio) || currentRatio <= 0) return null;

  const extent = viewportExtent(view);
  // NaN-safe: `<= 0` would let a NaN dimension through (`NaN <= 0` is false).
  if (
    !Number.isFinite(extent.width) ||
    extent.width <= 0 ||
    !Number.isFinite(extent.height) ||
    extent.height <= 0
  ) {
    return null;
  }

  const box = boundingBox(points);
  if (!box) return null;

  const padding = opts.padding ?? FOCUS_PADDING;
  const minRatio = opts.minRatio ?? MIN_FOCUS_RATIO;
  const maxRatio = opts.maxRatio ?? Number.POSITIVE_INFINITY;

  const usable = Math.max(1 - 2 * padding, MIN_USABLE_FRACTION);
  const fill = Math.max(
    (box.maxX - box.minX) / extent.width,
    (box.maxY - box.minY) / extent.height
  );

  const upperRatio = Math.max(minRatio, maxRatio);
  const ratio = Math.min(
    Math.max((currentRatio * fill) / usable, minRatio),
    upperRatio
  );

  const target: FrameTarget = {
    x: (box.minX + box.maxX) / 2,
    y: (box.minY + box.maxY) / 2,
    ratio,
  };

  const centre = opts.currentCenter;
  if (
    centre &&
    isNearNoOp(
      target,
      { x: centre.x, y: centre.y, ratio: currentRatio },
      extent
    )
  ) {
    return null;
  }

  return target;
}
