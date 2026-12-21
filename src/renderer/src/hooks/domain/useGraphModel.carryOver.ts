// SPDX-License-Identifier: EUPL-1.2
/**
 * Position carry-over for a refresh rebuild (Story 86.5; AR8 / AD-108).
 *
 * A `kg:change` refresh that changes the node set builds a new graph. Laying
 * it out again would move every node: the id-set position cache misses on the
 * new id, ForceAtlas2 restarts from index-based seeds, the restored camera
 * (relative to the bounding box) then frames other nodes, and manual drags
 * are undone. Instead each surviving node starts from its LIVE position on the
 * outgoing graph and only new nodes are placed — near the survivors' centroid
 * at first, then next to their already-placed neighbours once edges load. No
 * layout runs; the caller files the result in the position cache.
 *
 * Plain graph-in / graph-out, testable without a renderer.
 */

import type { MultiGraph } from 'graphology';

interface Point {
  x: number;
  y: number;
}

/** Golden angle: successive placements around one anchor never overlap. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Placement radius, as a fraction of the placed nodes' larger extent. */
const PLACEMENT_FRACTION = 0.03;

function readPoint(graph: MultiGraph, nodeId: string): Point | null {
  const { x, y } = graph.getNodeAttributes(nodeId);
  return Number.isFinite(x) && Number.isFinite(y)
    ? { x: x as number, y: y as number }
    : null;
}

function centroid(points: readonly Point[]): Point | null {
  if (points.length === 0) return null;
  const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), {
    x: 0,
    y: 0,
  });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/** Placement radius for new nodes around an anchor among `points`. */
function placementRadius(points: readonly Point[]): number {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const extent = Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
    1
  );
  return extent * PLACEMENT_FRACTION;
}

/** The `index`-th spot on a sunflower spiral around `anchor`. */
function spotAround(anchor: Point, index: number, radius: number): Point {
  const angle = index * GOLDEN_ANGLE;
  const distance = radius * Math.sqrt(index + 1);
  return {
    x: anchor.x + distance * Math.cos(angle),
    y: anchor.y + distance * Math.sin(angle),
  };
}

/**
 * Start `incoming` from `outgoing`'s live positions. Returns the ids that are
 * new (placed around the survivors' centroid), or `null` when no node
 * survived — the caller then lays the graph out as usual.
 */
export function carrySurvivingPositions(
  incoming: MultiGraph,
  outgoing: MultiGraph | null
): Set<string> | null {
  if (outgoing === null) return null;
  const survivors: Point[] = [];
  const newIds = new Set<string>();
  incoming.forEachNode((nodeId) => {
    const point = outgoing.hasNode(nodeId) ? readPoint(outgoing, nodeId) : null;
    if (point === null) {
      newIds.add(nodeId);
      return;
    }
    incoming.mergeNodeAttributes(nodeId, point);
    survivors.push(point);
  });
  const anchor = centroid(survivors);
  if (anchor === null) return null;
  const radius = placementRadius(survivors);
  [...newIds].forEach((nodeId, index) =>
    incoming.mergeNodeAttributes(nodeId, spotAround(anchor, index, radius))
  );
  return newIds;
}

/**
 * Once edges are in, move each new node next to the centroid of its
 * surviving neighbours. A new node with none stays where
 * `carrySurvivingPositions` put it. Surviving nodes are never moved.
 */
export function placeNewNodes(
  graph: MultiGraph,
  newIds: ReadonlySet<string>
): void {
  const placed: Point[] = [];
  graph.forEachNode((nodeId) => {
    const point = newIds.has(nodeId) ? null : readPoint(graph, nodeId);
    if (point) placed.push(point);
  });
  if (placed.length === 0) return;
  const radius = placementRadius(placed);
  let index = 0;
  for (const nodeId of newIds) {
    if (!graph.hasNode(nodeId)) continue;
    const neighbours: Point[] = [];
    graph.forEachNeighbor(nodeId, (neighbourId) => {
      const point = newIds.has(neighbourId)
        ? null
        : readPoint(graph, neighbourId);
      if (point) neighbours.push(point);
    });
    const anchor = centroid(neighbours);
    if (anchor === null) continue;
    graph.mergeNodeAttributes(nodeId, spotAround(anchor, index, radius));
    index += 1;
  }
}
