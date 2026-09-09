// SPDX-License-Identifier: EUPL-1.2
/**
 * SVG overlay for community halos and bridge glow rings. Sigma renders the graph
 * on WebGL; the grouping halos (ellipses around Louvain communities) and the
 * amber bridge highlights are drawn as SVG above it, redrawn from the Sigma
 * `afterRender` hook. Extracted from SigmaGraphCanvas (mirrors drawDashedEdges)
 * to keep that component within size limits.
 *
 * PERF-01: reuse SVG ellipse/circle elements across frames instead of
 * destroy+recreate on every afterRender (camera pan / FA2 ticks).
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
const HALO_ATTR = 'data-community-id';
const BRIDGE_ATTR = 'data-bridge-node';

function clearSvg(svg: SVGSVGElement): void {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
}

function indexSvgChildren(
  svg: SVGSVGElement,
  attr: string
): Map<string, SVGElement> {
  const map = new Map<string, SVGElement>();
  for (const child of Array.from(svg.children)) {
    const key = child.getAttribute(attr);
    if (key != null) map.set(key, child as SVGElement);
  }
  return map;
}

function syncEllipse(options: {
  svg: SVGSVGElement;
  existing: Map<string, SVGElement>;
  seen: Set<string>;
  cid: number;
  geometry: { cx: number; cy: number; rx: number; ry: number };
  color: string;
}): void {
  const { svg, existing, seen, cid, geometry, color } = options;
  const key = String(cid);
  seen.add(key);
  let ellipse = existing.get(key) as SVGEllipseElement | undefined;
  if (!ellipse) {
    ellipse = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
    ellipse.setAttribute(HALO_ATTR, key);
    ellipse.setAttribute('fill-opacity', '0.08');
    ellipse.setAttribute('stroke-opacity', '0.20');
    ellipse.setAttribute('stroke-width', '1.5');
    ellipse.setAttribute('stroke-dasharray', '5,3');
    svg.appendChild(ellipse);
  }
  ellipse.setAttribute('cx', String(geometry.cx));
  ellipse.setAttribute('cy', String(geometry.cy));
  ellipse.setAttribute('rx', String(geometry.rx));
  ellipse.setAttribute('ry', String(geometry.ry));
  ellipse.setAttribute('fill', color);
  ellipse.setAttribute('stroke', color);
}

function syncBridgeCircle(options: {
  svg: SVGSVGElement;
  existing: Map<string, SVGElement>;
  seen: Set<string>;
  nodeId: string;
  vp: { x: number; y: number };
  glowR: number;
}): void {
  const { svg, existing, seen, nodeId, vp, glowR } = options;
  seen.add(nodeId);
  let circle = existing.get(nodeId) as SVGCircleElement | undefined;
  if (!circle) {
    circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute(BRIDGE_ATTR, nodeId);
    circle.setAttribute('fill', '#f59e0b');
    circle.setAttribute('fill-opacity', '0.25');
    circle.setAttribute('stroke', '#f59e0b');
    circle.setAttribute('stroke-opacity', '0.50');
    circle.setAttribute('stroke-width', '1');
    svg.appendChild(circle);
  }
  circle.setAttribute('cx', String(vp.x));
  circle.setAttribute('cy', String(vp.y));
  circle.setAttribute('r', String(Math.max(glowR, 6)));
}

function removeUnseen(
  existing: Map<string, SVGElement>,
  seen: Set<string>
): void {
  for (const [key, el] of existing) {
    if (!seen.has(key)) el.remove();
  }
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

  // Group visible nodes by communityId; collect bridges in the same pass.
  const communityNodes = new Map<number, string[]>();
  const bridgeNodes: string[] = [];
  graph.forEachNode((id, attrs) => {
    if (
      isHiddenUnderIsolate(
        attrs.isolateState as IsolateState,
        attrs.hidden === true
      )
    )
      return;
    const cid = attrs.communityId as number | undefined;
    if (cid !== undefined && cid !== -1) {
      if (!communityNodes.has(cid)) communityNodes.set(cid, []);
      communityNodes.get(cid)!.push(id);
    }
    if (attrs.isBridge === true) bridgeNodes.push(id);
  });

  const existingEllipses = indexSvgChildren(svg, HALO_ATTR);
  const existingCircles = indexSvgChildren(svg, BRIDGE_ATTR);
  const seenEllipses = new Set<string>();
  const seenCircles = new Set<string>();

  communityNodes.forEach((nodeIds, cid) => {
    if (nodeIds.length < 2) return;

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

    const color = COMMUNITY_COLORS[cid % COMMUNITY_COLORS.length]!;
    syncEllipse({
      svg,
      existing: existingEllipses,
      seen: seenEllipses,
      cid,
      geometry: {
        cx: (minX + maxX) / 2,
        cy: (minY + maxY) / 2,
        rx: Math.max((maxX - minX) / 2 + PADDING, PADDING),
        ry: Math.max((maxY - minY) / 2 + PADDING, PADDING),
      },
      color,
    });
  });

  const cameraRatio = renderer.getCamera().ratio;
  for (const id of bridgeNodes) {
    const attrs = graph.getNodeAttributes(id);
    const gx = attrs.x as number | undefined;
    const gy = attrs.y as number | undefined;
    const nodeSize = attrs.size as number | undefined;
    if (gx == null || gy == null || nodeSize == null) continue;
    if (
      !Number.isFinite(gx) ||
      !Number.isFinite(gy) ||
      !Number.isFinite(nodeSize)
    )
      continue;
    const vp = renderer.graphToViewport({ x: gx, y: gy });
    const glowR =
      cameraRatio > 0 ? (nodeSize * 1.8) / cameraRatio : nodeSize * 1.8;
    syncBridgeCircle({
      svg,
      existing: existingCircles,
      seen: seenCircles,
      nodeId: id,
      vp,
      glowR,
    });
  }

  removeUnseen(existingEllipses, seenEllipses);
  removeUnseen(existingCircles, seenCircles);
}
