// SPDX-License-Identifier: EUPL-1.2
/**
 * Sigma/graphology glue for inferred (suggested) co-attendance edges.
 *
 * The inferred-connections feature was originally built for the ReactFlow
 * renderer (see `hooks/useInferredConnections`). Sigma has no dashed-edge
 * program, so suggested edges are drawn on the 2D canvas overlay
 * (`drawDashedEdges`) and hidden from WebGL — which means Sigma's native edge
 * events never fire for them. These pure helpers (a) sync inferred edges into
 * the graphology graph so the overlay renders them, and (b) hit-test a viewport
 * point against those edges so a DOM `contextmenu` listener can drive the
 * Confirm/Dismiss menu. Pure and unit-testable — no React, no Sigma instance.
 */

import type { MultiGraph } from 'graphology';
import type { InferredConnection } from '../../ipc/operations/relationOperations';
import { INFERRED_EDGE_TYPE } from './hooks/useInferredConnections';

/** Lightweight handle to an inferred edge, used for hit-testing and actions. */
export interface InferredEdgeRef {
  /** Deterministic graphology edge key. */
  key: string;
  source: string;
  target: string;
  evidence: string;
  confidence: number;
  signalType: InferredConnection['signalType'];
}

/** Deterministic edge key so we can find/remove a specific inferred edge. */
export function inferredEdgeKey(source: string, target: string): string {
  return `inferred:${source}:${target}`;
}

/** Drop every inferred edge currently in the graph. Returns how many were removed. */
export function clearInferredEdges(graph: MultiGraph): number {
  const keys: string[] = [];
  graph.forEachEdge((edge, attrs) => {
    if (attrs.relationType === INFERRED_EDGE_TYPE) keys.push(edge);
  });
  for (const key of keys) {
    if (graph.hasEdge(key)) graph.dropEdge(key);
  }
  return keys.length;
}

/**
 * Replace the graph's inferred edges with the given connections. Only adds an
 * edge when both endpoints already exist as nodes (the Sigma "all relationships"
 * seed contains every contact) and the pair has no edge yet. Edges are stored
 * with `hidden: false` so the dashed overlay draws them, and tagged with the
 * `relationType` the overlay/edge-reducer key on. Returns the refs to hit-test.
 */
export function syncInferredEdges(
  graph: MultiGraph,
  connections: InferredConnection[],
  focalId: string
): InferredEdgeRef[] {
  clearInferredEdges(graph);

  const refs: InferredEdgeRef[] = [];
  for (const c of connections) {
    const source = c.fromEntityId;
    const target = c.toEntityId;
    if (!source || !target || source === target) continue;
    // Anchor must be the focal contact; skip anything that isn't about it.
    if (source !== focalId && target !== focalId) continue;
    if (!graph.hasNode(source) || !graph.hasNode(target)) continue;
    // Don't shadow a real relationship with a suggestion.
    if (graph.hasEdge(source, target) || graph.hasEdge(target, source))
      continue;

    const key = inferredEdgeKey(source, target);
    if (graph.hasEdge(key)) continue;
    graph.addEdgeWithKey(key, source, target, {
      relationType: INFERRED_EDGE_TYPE,
      hidden: false,
      label: c.evidence,
      inferred: {
        signalType: c.signalType,
        confidence: c.confidence,
        evidence: c.evidence,
        sharedMeetingCount: c.breakdown.coAttendance.sharedMeetingCount,
        organizerLink: c.breakdown.coAttendance.organizerLink,
        recurringLink: c.breakdown.coAttendance.recurringLink,
      },
    });
    refs.push({
      key,
      source,
      target,
      evidence: c.evidence,
      confidence: c.confidence,
      signalType: c.signalType,
    });
  }
  return refs;
}

type Point = { x: number; y: number };

/** Shortest distance from point `p` to segment `a`→`b`. */
export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Find the inferred edge closest to a viewport point within `threshold` px.
 * `positions` maps node id → viewport coordinates (caller resolves via
 * `renderer.graphToViewport`). Returns the nearest matching ref or null.
 */
export function hitTestInferredEdges(
  refs: InferredEdgeRef[],
  positions: Map<string, { x: number; y: number }>,
  point: { x: number; y: number },
  threshold = 6
): InferredEdgeRef | null {
  let best: InferredEdgeRef | null = null;
  let bestDist = threshold;
  for (const ref of refs) {
    const a = positions.get(ref.source);
    const b = positions.get(ref.target);
    if (!a || !b) continue;
    const dist = pointToSegmentDistance(point, a, b);
    if (dist <= bestDist) {
      best = ref;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Build a DOM `contextmenu` listener that hit-tests inferred edges and, on a
 * hit, invokes `onHit` with the edge ref and the native client position. On a
 * miss it does nothing (no `preventDefault`), so Sigma's own node right-click
 * handling still runs. `graphToViewport` is injected (Sigma's) for testability.
 */
export function createInferredEdgeContextMenuHandler(deps: {
  container: HTMLElement;
  graph: MultiGraph;
  graphToViewport: (coords: { x: number; y: number }) => {
    x: number;
    y: number;
  };
  refsRef: { current: InferredEdgeRef[] };
  onHit: (ref: InferredEdgeRef, clientPos: { x: number; y: number }) => void;
}): (e: MouseEvent) => void {
  const { container, graph, graphToViewport, refsRef, onHit } = deps;
  return (e: MouseEvent) => {
    const refs = refsRef.current;
    if (refs.length === 0) return;
    const rect = container.getBoundingClientRect();
    const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const positions = new Map<string, { x: number; y: number }>();
    for (const ref of refs) {
      for (const id of [ref.source, ref.target]) {
        if (positions.has(id) || !graph.hasNode(id)) continue;
        const gx = graph.getNodeAttribute(id, 'x') as number | undefined;
        const gy = graph.getNodeAttribute(id, 'y') as number | undefined;
        if (typeof gx !== 'number' || typeof gy !== 'number') continue;
        positions.set(id, graphToViewport({ x: gx, y: gy }));
      }
    }
    const hit = hitTestInferredEdges(refs, positions, point);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    onHit(hit, { x: e.clientX, y: e.clientY });
  };
}
