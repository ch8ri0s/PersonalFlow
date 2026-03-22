// SPDX-License-Identifier: EUPL-1.2
/**
 * Canvas overlay for dashed edges — draws former-employment (isCurrent=false)
 * edges as dashed lines, since Sigma's WebGL renderer has no built-in dash support.
 */

import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';

/**
 * Draw dashed lines for former works_at edges on a 2D canvas overlay.
 * Called from the Sigma `afterRender` hook.
 */
export function drawDashedEdges(options: {
  canvas: HTMLCanvasElement | null;
  container: HTMLElement | null;
  graph: MultiGraph;
  renderer: Sigma;
  filterByRelationType?: string[];
}): void {
  const { canvas, container, graph, renderer, filterByRelationType } = options;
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
    // Only draw former (non-current) works_at edges
    if (attrs.hidden) return;
    if (attrs.relationType !== 'works_at') return;
    if (attrs.isCurrent !== false) return;
    // Respect relation type filter
    if (
      filterByRelationType &&
      filterByRelationType.length > 0 &&
      !filterByRelationType.includes('works_at')
    )
      return;
    // Skip if either node is hidden
    if (
      graph.getNodeAttribute(src, 'hidden') ||
      graph.getNodeAttribute(tgt, 'hidden')
    )
      return;

    const srcX = graph.getNodeAttribute(src, 'x') as number;
    const srcY = graph.getNodeAttribute(src, 'y') as number;
    const tgtX = graph.getNodeAttribute(tgt, 'x') as number;
    const tgtY = graph.getNodeAttribute(tgt, 'y') as number;
    const vpSrc = renderer.graphToViewport({ x: srcX, y: srcY });
    const vpTgt = renderer.graphToViewport({ x: tgtX, y: tgtY });

    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#10b98199'; // teal with 60% opacity
    ctx.lineWidth = 1.5;
    ctx.moveTo(vpSrc.x, vpSrc.y);
    ctx.lineTo(vpTgt.x, vpTgt.y);
    ctx.stroke();
    ctx.setLineDash([]);
  });
}
