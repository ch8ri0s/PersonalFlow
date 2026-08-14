// SPDX-License-Identifier: EUPL-1.2
/**
 * SVG overlay for community halos and bridge glow rings. Sigma renders the graph
 * on WebGL; the grouping halos (ellipses around Louvain communities) and the
 * amber bridge highlights are drawn as SVG above it, redrawn from the Sigma
 * `afterRender` hook. Extracted from SigmaGraphCanvas (mirrors drawDashedEdges)
 * to keep that component within size limits.
 */

import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';
import {
  isHiddenUnderIsolate,
  type IsolateState,
} from '../../hooks/domain/useExpandCollapseGraph.helpers';

/** Community halo color palette — cycled by communityId % COMMUNITY_COLORS.length */
export const COMMUNITY_COLORS = [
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

const PADDING = 20;

function clearSvg(svg: SVGSVGElement): void {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
}

/**
 * Draw community halos + bridge glow rings into `svg`. `sizeCache` is a caller-
 * owned mutable `{ w, h }` so the SVG dimensions are only re-set when the
 * container actually resizes (avoids a forced layout every frame).
 */
export function drawCommunityHalos(options: {
  svg: SVGSVGElement | null;
  container: HTMLElement | null;
  graph: MultiGraph;
  renderer: Sigma;
  filterByRelationType?: string[];
  sizeCache: { w: number; h: number };
}): void {
  const { svg, container, graph, renderer, filterByRelationType, sizeCache } =
    options;
  if (!svg) return;

  // No halos in Tags mode — layered bands provide visual grouping
  if (filterByRelationType?.includes('tagged_with') === true) {
    clearSvg(svg);
    return;
  }

  // Sync SVG dimensions to the Sigma container (only when changed)
  if (container) {
    const w = container.offsetWidth;
    const h = container.offsetHeight;
    if (w !== sizeCache.w || h !== sizeCache.h) {
      sizeCache.w = w;
      sizeCache.h = h;
      svg.setAttribute('width', String(w));
      svg.setAttribute('height', String(h));
    }
  }

  // Group visible nodes by communityId — a node is hidden here when either
  // declutter or the isolate overlay (`isolateState: 'out'`) says so; isolate
  // never writes the declutter-owned `hidden` flag, so the raw flag alone
  // would leak isolated-out nodes into a halo.
  const communityNodes = new Map<number, string[]>();
  graph.forEachNode((id, attrs) => {
    if (
      isHiddenUnderIsolate(
        attrs.isolateState as IsolateState,
        attrs.hidden === true
      )
    )
      return;
    const cid = attrs.communityId as number | undefined;
    if (cid === undefined || cid === -1) return;
    if (!communityNodes.has(cid)) communityNodes.set(cid, []);
    communityNodes.get(cid)!.push(id);
  });

  clearSvg(svg);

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
  graph.forEachNode((_id, attrs) => {
    if (
      isHiddenUnderIsolate(
        attrs.isolateState as IsolateState,
        attrs.hidden === true
      ) ||
      attrs.isBridge !== true
    )
      return;
    const gx = attrs.x as number | undefined;
    const gy = attrs.y as number | undefined;
    const nodeSize = attrs.size as number | undefined;
    if (gx == null || gy == null || nodeSize == null) return;
    if (!isFinite(gx) || !isFinite(gy) || !isFinite(nodeSize)) return;
    const vp = renderer.graphToViewport({ x: gx, y: gy });
    // Divide by ratio so the glow ring tracks node size at all zoom levels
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
}
