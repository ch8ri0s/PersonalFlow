// SPDX-License-Identifier: EUPL-1.2
/**
 * Canvas overlay for non-solid edges — Sigma's WebGL renderer has no built-in
 * dash/dot support, so we draw dashed (tagged_with, former works_at) and dotted
 * (knows/social) edges on a 2D canvas layered above the WebGL canvas.
 *
 * PERF-01: callers can pass a cached `edgeKeys` list so afterRender does not
 * walk every solid `works_at` edge on large graphs.
 */

import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';
import { INFERRED_EDGE_TYPE } from './hooks/useInferredConnections';
import {
  isHiddenUnderIsolate,
  type IsolateState,
} from '../../hooks/domain/useExpandCollapseGraph.helpers';

/** Edge style config per relation type that needs canvas overlay rendering. */
interface OverlayEdgeStyle {
  dash: number[];
  color: string;
  width: number;
}

const OVERLAY_STYLES: Record<string, OverlayEdgeStyle> = {
  tagged_with: { dash: [6, 4], color: '#ec4899', width: 2.0 }, // pink dashed
  knows: { dash: [2, 3], color: '#94a3b8', width: 1.5 }, // gray dotted
  works_at_former: { dash: [6, 4], color: '#10b98199', width: 1.5 }, // teal dashed, 60% opacity
  [INFERRED_EDGE_TYPE]: { dash: [4, 4], color: '#6366f1', width: 1.5 }, // indigo dashed — suggested
};

/** True when the edge must be painted on the 2D canvas (not WebGL). */
export function edgeNeedsCanvasOverlay(
  attrs: Record<string, unknown>
): boolean {
  const relationType = attrs.relationType as string | undefined;
  if (relationType === 'tagged_with' || relationType === 'knows') return true;
  if (relationType === INFERRED_EDGE_TYPE) return true;
  if (relationType === 'works_at' && attrs.isCurrent === false) return true;
  return false;
}

/** Collect edge keys that need canvas overlay painting (PERF-01 index). */
export function collectOverlayEdgeKeys(graph: MultiGraph): string[] {
  const keys: string[] = [];
  graph.forEachEdge((edge, attrs) => {
    if (edgeNeedsCanvasOverlay(attrs)) keys.push(edge);
  });
  return keys;
}

function resolveOverlayStyle(
  attrs: Record<string, unknown>,
  hideFormerEmployment: boolean | undefined
): OverlayEdgeStyle | undefined {
  const relationType = attrs.relationType as string | undefined;
  const isCurrent = (attrs.isCurrent as boolean | undefined) ?? true;

  if (relationType === 'works_at' && !isCurrent) {
    if (hideFormerEmployment) return undefined;
    return OVERLAY_STYLES.works_at_former;
  }
  if (relationType === 'tagged_with') return OVERLAY_STYLES.tagged_with;
  if (relationType === 'knows') return OVERLAY_STYLES.knows;
  if (relationType === INFERRED_EDGE_TYPE) {
    return OVERLAY_STYLES[INFERRED_EDGE_TYPE];
  }
  return undefined;
}

function paintOverlayEdge(options: {
  ctx: CanvasRenderingContext2D;
  graph: MultiGraph;
  renderer: Sigma;
  attrs: Record<string, unknown>;
  src: string;
  tgt: string;
  filterByRelationType: string[] | undefined;
  hideFormerEmployment: boolean | undefined;
}): void {
  const {
    ctx,
    graph,
    renderer,
    attrs,
    src,
    tgt,
    filterByRelationType,
    hideFormerEmployment,
  } = options;
  if (attrs.hidden) return;

  const style = resolveOverlayStyle(attrs, hideFormerEmployment);
  if (!style) return;

  const relationType = attrs.relationType as string | undefined;
  if (
    filterByRelationType &&
    filterByRelationType.length > 0 &&
    relationType &&
    !filterByRelationType.includes(relationType)
  ) {
    return;
  }

  if (
    isHiddenUnderIsolate(
      graph.getNodeAttribute(src, 'isolateState') as IsolateState,
      graph.getNodeAttribute(src, 'hidden') === true
    ) ||
    isHiddenUnderIsolate(
      graph.getNodeAttribute(tgt, 'isolateState') as IsolateState,
      graph.getNodeAttribute(tgt, 'hidden') === true
    )
  ) {
    return;
  }

  const srcX = graph.getNodeAttribute(src, 'x') as number;
  const srcY = graph.getNodeAttribute(src, 'y') as number;
  const tgtX = graph.getNodeAttribute(tgt, 'x') as number;
  const tgtY = graph.getNodeAttribute(tgt, 'y') as number;
  const vpSrc = renderer.graphToViewport({ x: srcX, y: srcY });
  const vpTgt = renderer.graphToViewport({ x: tgtX, y: tgtY });

  ctx.beginPath();
  ctx.setLineDash(style.dash);
  ctx.strokeStyle = style.color;
  ctx.lineWidth = style.width;
  ctx.moveTo(vpSrc.x, vpSrc.y);
  ctx.lineTo(vpTgt.x, vpTgt.y);
  ctx.stroke();
}

/**
 * Draw dashed/dotted lines for edges that can't be rendered by Sigma's WebGL.
 * Handles: tagged_with (dashed), knows (dotted), former works_at (dashed faded).
 * Called from the Sigma `afterRender` hook.
 */
export function drawDashedEdges(options: {
  canvas: HTMLCanvasElement | null;
  container: HTMLElement | null;
  graph: MultiGraph;
  renderer: Sigma;
  filterByRelationType?: string[];
  /** "Show past employment" toggle off (Story 61.1, AC6) — suppress the
   * former-employment dashed style entirely rather than just dimming it. */
  hideFormerEmployment?: boolean;
  /** PERF-01 — when set, only these edge keys are considered (skip solid edges). */
  edgeKeys?: string[];
}): void {
  const {
    canvas,
    container,
    graph,
    renderer,
    filterByRelationType,
    hideFormerEmployment,
    edgeKeys,
  } = options;
  if (!canvas || !container) return;

  const w = container.offsetWidth;
  const h = container.offsetHeight;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);

  if (edgeKeys) {
    for (const edge of edgeKeys) {
      if (!graph.hasEdge(edge)) continue;
      const attrs = graph.getEdgeAttributes(edge);
      const [src, tgt] = graph.extremities(edge);
      paintOverlayEdge({
        ctx,
        graph,
        renderer,
        attrs,
        src,
        tgt,
        filterByRelationType,
        hideFormerEmployment,
      });
    }
  } else {
    graph.forEachEdge((_edge, attrs, src, tgt) => {
      paintOverlayEdge({
        ctx,
        graph,
        renderer,
        attrs,
        src,
        tgt,
        filterByRelationType,
        hideFormerEmployment,
      });
    });
  }

  // Reset dash state for any subsequent canvas operations
  ctx.setLineDash([]);
}
