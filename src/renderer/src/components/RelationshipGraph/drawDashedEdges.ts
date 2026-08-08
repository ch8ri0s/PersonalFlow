// SPDX-License-Identifier: EUPL-1.2
/**
 * Canvas overlay for non-solid edges — Sigma's WebGL renderer has no built-in
 * dash/dot support, so we draw dashed (tagged_with, former works_at) and dotted
 * (knows/social) edges on a 2D canvas layered above the WebGL canvas.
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
}): void {
  const {
    canvas,
    container,
    graph,
    renderer,
    filterByRelationType,
    hideFormerEmployment,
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

  graph.forEachEdge((_edge, attrs, src, tgt) => {
    if (attrs.hidden) return;

    const relationType = attrs.relationType as string | undefined;
    const isCurrent = (attrs.isCurrent as boolean | undefined) ?? true;

    // Determine which overlay style applies
    let style: OverlayEdgeStyle | undefined;
    if (relationType === 'works_at' && !isCurrent) {
      if (hideFormerEmployment) return;
      style = OVERLAY_STYLES.works_at_former;
    } else if (relationType === 'tagged_with') {
      style = OVERLAY_STYLES.tagged_with;
    } else if (relationType === 'knows') {
      style = OVERLAY_STYLES.knows;
    } else if (relationType === INFERRED_EDGE_TYPE) {
      style = OVERLAY_STYLES[INFERRED_EDGE_TYPE];
    }

    if (!style) return;

    // Respect relation type filter
    if (
      filterByRelationType &&
      filterByRelationType.length > 0 &&
      relationType &&
      !filterByRelationType.includes(relationType)
    )
      return;

    // Skip if either endpoint is hidden — declutter-hidden, or isolated-`out`
    // (isolate never writes the declutter-owned `hidden` attribute, so the
    // raw flag alone is blind to it; this is the ONLY place `tagged_with`
    // edges get drawn at all, since Sigma's WebGL renderer never sees them).
    if (
      isHiddenUnderIsolate(
        graph.getNodeAttribute(src, 'isolateState') as IsolateState,
        graph.getNodeAttribute(src, 'hidden') === true
      ) ||
      isHiddenUnderIsolate(
        graph.getNodeAttribute(tgt, 'isolateState') as IsolateState,
        graph.getNodeAttribute(tgt, 'hidden') === true
      )
    )
      return;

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
  });

  // Reset dash state for any subsequent canvas operations
  ctx.setLineDash([]);
}
