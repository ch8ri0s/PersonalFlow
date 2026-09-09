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
const HALO_LAYER_ATTR = 'data-halo-layer';
const BRIDGE_LAYER_ATTR = 'data-bridge-layer';

function clearSvg(svg: SVGSVGElement): void {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
}

function indexKeyedChildren(
  parent: SVGElement,
  attr: string
): Map<string, SVGElement> {
  const map = new Map<string, SVGElement>();
  for (const child of Array.from(parent.children)) {
    const key = child.getAttribute(attr);
    if (key != null) map.set(key, child as SVGElement);
  }
  return map;
}

function findDirectLayer(svg: SVGSVGElement, attr: string): SVGGElement | null {
  for (const child of Array.from(svg.children)) {
    if (child.localName === 'g' && child.hasAttribute(attr)) {
      return child as SVGGElement;
    }
  }
  return null;
}

function createLayer(attr: string): SVGGElement {
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  layer.setAttribute(attr, '');
  return layer;
}

/**
 * Pin community washes under amber bridge glows. Reused SVG nodes keep their
 * original DOM order, so a newly created ellipse would otherwise append after
 * leftover circles after isolate/clear or other halo membership churn.
 */
function ensurePaintLayers(svg: SVGSVGElement): {
  haloLayer: SVGGElement;
  bridgeLayer: SVGGElement;
} {
  const haloLayer =
    findDirectLayer(svg, HALO_LAYER_ATTR) ?? createLayer(HALO_LAYER_ATTR);
  const bridgeLayer =
    findDirectLayer(svg, BRIDGE_LAYER_ATTR) ?? createLayer(BRIDGE_LAYER_ATTR);
  if (svg.firstChild !== haloLayer) svg.insertBefore(haloLayer, svg.firstChild);
  if (haloLayer.nextSibling !== bridgeLayer) {
    svg.insertBefore(bridgeLayer, haloLayer.nextSibling);
  }
  for (const child of Array.from(svg.children)) {
    if (child === haloLayer || child === bridgeLayer) continue;
    if (child.hasAttribute(HALO_ATTR)) haloLayer.appendChild(child);
    else if (child.hasAttribute(BRIDGE_ATTR)) bridgeLayer.appendChild(child);
  }
  return { haloLayer, bridgeLayer };
}

function syncEllipse(options: {
  parent: SVGElement;
  existing: Map<string, SVGElement>;
  seen: Set<string>;
  cid: number;
  geometry: { cx: number; cy: number; rx: number; ry: number };
  color: string;
}): void {
  const { parent, existing, seen, cid, geometry, color } = options;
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
    parent.appendChild(ellipse);
  }
  ellipse.setAttribute('cx', String(geometry.cx));
  ellipse.setAttribute('cy', String(geometry.cy));
  ellipse.setAttribute('rx', String(geometry.rx));
  ellipse.setAttribute('ry', String(geometry.ry));
  ellipse.setAttribute('fill', color);
  ellipse.setAttribute('stroke', color);
}

function syncBridgeCircle(options: {
  parent: SVGElement;
  existing: Map<string, SVGElement>;
  seen: Set<string>;
  nodeId: string;
  vp: { x: number; y: number };
  glowR: number;
}): void {
  const { parent, existing, seen, nodeId, vp, glowR } = options;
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
    parent.appendChild(circle);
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

/** Visible nodes grouped by community, plus the visible bridge nodes. */
export interface HaloGroups {
  communityNodes: Map<number, string[]>;
  bridgeNodes: string[];
}

/**
 * Group visible nodes by `communityId` and collect visible bridges in one
 * pass. PERF-01: this is the only O(N) walk in the halo redraw, and its
 * inputs (visibility, community, bridge flags) do not change on a camera pan
 * or a layout tick — callers cache the result and rebuild it only when a
 * non-position node attribute changes (see `isPositionOnlyNodeUpdate`).
 */
export function collectHaloGroups(graph: MultiGraph): HaloGroups {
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
  return { communityNodes, bridgeNodes };
}

const POSITION_ATTRS = new Set(['x', 'y']);

/** Structural subset of graphology's `AttributeUpdatePayload` we inspect. */
export interface NodeUpdatePayload {
  type: string;
  name?: PropertyKey;
  data?: Record<string, unknown>;
}

/**
 * True when a graphology `nodeAttributesUpdated` payload only moved the node
 * (`x`/`y`) — such updates cannot change `HaloGroups`. `replace`/`update`/
 * `remove` payloads are treated as grouping changes (conservative).
 */
export function isPositionOnlyNodeUpdate(payload: NodeUpdatePayload): boolean {
  if (payload.type === 'set') {
    return typeof payload.name === 'string' && POSITION_ATTRS.has(payload.name);
  }
  if (payload.type === 'merge' && payload.data) {
    return Object.keys(payload.data).every((k) => POSITION_ATTRS.has(k));
  }
  return false;
}

/**
 * Draw community halos + bridge glow rings into `svg`. `sizeCache` is a caller-
 * owned mutable `{ w, h }` so the SVG dimensions are only re-set when the
 * container actually resizes (avoids a forced layout every frame).
 *
 * `dimensions` come from `renderer.getDimensions()` — Sigma's cached container
 * size — never from `offsetWidth`, which would force a synchronous layout on
 * every frame right after the previous frame dirtied the SVG.
 */
export function drawCommunityHalos(options: {
  svg: SVGSVGElement | null;
  dimensions: { width: number; height: number };
  graph: MultiGraph;
  renderer: Sigma;
  filterByRelationType?: string[];
  sizeCache: { w: number; h: number };
  /** Cached grouping (PERF-01); computed on the fly when absent. */
  groups?: HaloGroups;
}): void {
  const { svg, dimensions, graph, renderer, filterByRelationType, sizeCache } =
    options;
  if (!svg) return;

  // No halos in Tags mode — layered bands provide visual grouping
  if (filterByRelationType?.includes('tagged_with') === true) {
    clearSvg(svg);
    return;
  }

  // Sync SVG dimensions to the Sigma container (only when changed)
  const { width: w, height: h } = dimensions;
  if (w !== sizeCache.w || h !== sizeCache.h) {
    sizeCache.w = w;
    sizeCache.h = h;
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
  }

  const { communityNodes, bridgeNodes } =
    options.groups ?? collectHaloGroups(graph);

  const { haloLayer, bridgeLayer } = ensurePaintLayers(svg);
  const existingEllipses = indexKeyedChildren(haloLayer, HALO_ATTR);
  const existingCircles = indexKeyedChildren(bridgeLayer, BRIDGE_ATTR);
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
      parent: haloLayer,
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
      parent: bridgeLayer,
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
