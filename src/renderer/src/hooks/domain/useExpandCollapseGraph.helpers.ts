// SPDX-License-Identifier: EUPL-1.2
// Helper functions for useExpandCollapseGraph — extracted to keep hook file under max-lines limit.

import { MultiGraph } from 'graphology';
import forceLayout from 'graphology-layout-force';
import louvain from 'graphology-communities-louvain';
import betweennessCentrality from 'graphology-metrics/centrality/betweenness';
import type {
  GraphNode,
  GraphEdge,
} from '../../components/RelationshipGraph/types';

// ── Constants ──────────────────────────────────────────────────────────────────

/** Radius (px) for deterministic initial position of new nodes */
export const INITIAL_POSITION_RADIUS = 100;
/** Y-band assignments for layered (Tags mode) layout — fraction of graph space */
export const LAYERED_Y_BANDS: Record<string, number> = {
  Tag: 0.15,
  Contact: 0.5,
  Company: 0.85,
};
/** Graph coordinate space height used for layered layout Y assignment */
export const LAYERED_GRAPH_HEIGHT = 10;
/** Mass multiplier for Company nodes in hub-spoke (All/Work) layout */
export const COMPANY_MASS = 5;
/** Number of force-layout ticks for partial layout after expand */
export const PARTIAL_LAYOUT_TICKS = 50;

// ── Types ──────────────────────────────────────────────────────────────────────

export interface NetworkNode {
  entity: {
    id: string;
    name: string;
    type: string;
    properties?: Record<string, unknown>;
    confidence?: number;
  };
  depth: number;
}

export interface NetworkEdge {
  from: string;
  to: string;
  relationType: string;
  properties?: Record<string, unknown>;
  isCurrent?: boolean;
}

export interface NetworkResponse {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
}

// ── Transform helpers ──────────────────────────────────────────────────────────

export function networkNodeToGraphNode(nn: NetworkNode): GraphNode {
  return {
    id: nn.entity.id,
    label: nn.entity.name || `${nn.entity.type} ${nn.entity.id.slice(0, 8)}`,
    type: nn.entity.type,
    data: {
      entity: {
        id: nn.entity.id,
        type: nn.entity.type,
        name: nn.entity.name,
        properties: (nn.entity.properties ?? {}) as Record<
          string,
          string | number | boolean
        >,
      },
    },
  };
}

export function networkEdgeToGraphEdge(
  ne: NetworkEdge,
  index: number
): GraphEdge {
  return {
    id: `${ne.from}-${ne.to}-${ne.relationType}-${index}`,
    source: ne.from,
    target: ne.to,
    type: ne.relationType,
    label: ne.relationType.replace(/_/g, ' '),
    data: {
      isCurrent: ne.isCurrent,
    },
  };
}

/** Compute deterministic position for a new node around its parent. */
export function computeInitialPosition(
  parentX: number,
  parentY: number,
  index: number,
  total: number
): { x: number; y: number } {
  const angle = (2 * Math.PI * index) / Math.max(total, 1);
  return {
    x: parentX + INITIAL_POSITION_RADIUS * Math.cos(angle),
    y: parentY + INITIAL_POSITION_RADIUS * Math.sin(angle),
  };
}

// ── Graph traversal helpers ────────────────────────────────────────────────────

/**
 * Build the set of visible node IDs reachable from seed nodes via BFS.
 *
 * @param excludeNodeId - When collapsing, temporarily exclude this node from
 *   BFS roots so its exclusive children become orphans. The node itself is
 *   re-added to the survivor set afterwards (seeds are always visible).
 */
export function bfsReachableFromSeeds(
  graph: MultiGraph,
  excludeNodeId?: string
): Set<string> {
  const survivors = new Set<string>();
  const queue: string[] = [];

  graph.forEachNode((nodeId, attrs) => {
    if (attrs.isSeed && !attrs.hidden && nodeId !== excludeNodeId) {
      queue.push(nodeId);
      survivors.add(nodeId);
    }
  });

  while (queue.length > 0) {
    const current = queue.shift()!;
    graph.forEachNeighbor(current, (neighbor, attrs) => {
      if (!attrs.hidden && !survivors.has(neighbor)) {
        survivors.add(neighbor);
        queue.push(neighbor);
      }
    });
  }

  // The excluded node is always a survivor (seeds are always visible)
  if (excludeNodeId) {
    survivors.add(excludeNodeId);
  }

  return survivors;
}

/** Count visible (non-hidden) nodes in the graph. */
export function countVisibleNodes(graph: MultiGraph): number {
  let count = 0;
  graph.forEachNode((_id, attrs) => {
    if (!attrs.hidden) count++;
  });
  return count;
}

/**
 * Hides seed nodes that don't meet the minimum connection threshold.
 * minConnections:
 *   0 = show all nodes (orphans included)
 *   1 = show nodes with at least 1 seed-to-seed edge
 *   2 = show nodes with at least 2 seed-to-seed edges (default)
 */
export function applyMinConnectionsFilter(
  graph: MultiGraph,
  seedIdSet: Set<string>,
  minConnections: number
): void {
  if (minConnections <= 0) return;

  const neighborSets = new Map<string, Set<string>>();
  graph.forEachEdge((_edge, _attrs, src, tgt) => {
    if (seedIdSet.has(src) && seedIdSet.has(tgt)) {
      if (!neighborSets.has(src)) neighborSets.set(src, new Set());
      if (!neighborSets.has(tgt)) neighborSets.set(tgt, new Set());
      neighborSets.get(src)!.add(tgt);
      neighborSets.get(tgt)!.add(src);
    }
  });
  const connectionCounts = new Map<string, number>(
    [...neighborSets.entries()].map(([id, neighbors]) => [id, neighbors.size])
  );

  graph.forEachNode((id, attrs) => {
    if (attrs.isSeed) {
      const count = connectionCounts.get(id) ?? 0;
      graph.setNodeAttribute(id, 'hidden', count < minConnections);
    }
  });
}

/** Collect all currently expanded node IDs. */
export function collectExpandedNodeIds(graph: MultiGraph): Set<string> {
  const expanded = new Set<string>();
  graph.forEachNode((id, attrs) => {
    if (attrs.expanded) expanded.add(id);
  });
  return expanded;
}

// ── Layout helpers ─────────────────────────────────────────────────────────────

/**
 * Spread nodes horizontally within their Y-band using simple O(n²) repulsion.
 * Each pair of nodes in the same band pushes apart on X until MIN_X_GAP apart.
 */
export function spreadHorizontally(graph: MultiGraph, nodeIds: string[]): void {
  const MIN_X_GAP = 1.5;
  const MAX_PASSES = 20;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < nodeIds.length; i++) {
      for (let j = i + 1; j < nodeIds.length; j++) {
        const xi = graph.getNodeAttribute(nodeIds[i], 'x') as number;
        const xj = graph.getNodeAttribute(nodeIds[j], 'x') as number;
        const dx = xj - xi;
        const dist = Math.abs(dx);
        if (dist < MIN_X_GAP) {
          const push = (MIN_X_GAP - dist) / 2 + 0.01;
          const dir = dx >= 0 ? 1 : -1;
          graph.setNodeAttribute(nodeIds[i], 'x', xi - dir * push);
          graph.setNodeAttribute(nodeIds[j], 'x', xj + dir * push);
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
}

/**
 * Layered layout for Tags mode:
 * 1. Assign Y coordinates by entity type band (Tag → Contact → Company)
 * 2. Spread nodes horizontally within each band via simple repulsion
 */
export function runLayeredLayout(graph: MultiGraph): void {
  const xs: number[] = [];
  graph.forEachNode((_, attrs) => {
    if (!attrs.hidden) xs.push(attrs.x as number);
  });
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : LAYERED_GRAPH_HEIGHT;
  const spread = Math.max(maxX - minX, LAYERED_GRAPH_HEIGHT);

  const bands: Record<string, string[]> = { Tag: [], Contact: [], Company: [] };
  graph.forEachNode((id, attrs) => {
    if (attrs.hidden) return;
    const entityType = attrs.entityType as string;
    const yFraction = LAYERED_Y_BANDS[entityType] ?? LAYERED_Y_BANDS['Contact'];
    graph.setNodeAttribute(id, 'y', yFraction * spread);
    if (bands[entityType] !== undefined) {
      bands[entityType].push(id);
    } else {
      bands['Contact'].push(id);
    }
  });

  for (const ids of Object.values(bands)) {
    if (ids.length > 1) {
      const step = spread / (ids.length + 1);
      ids.forEach((id, idx) => {
        graph.setNodeAttribute(id, 'x', minX + step * (idx + 1));
      });
      spreadHorizontally(graph, ids);
    }
  }
}

/**
 * Run hub-spoke (All/Work) layout: set Company node mass then run force layout.
 */
export function runHubSpokeLayout(
  graph: MultiGraph,
  ticks: number,
  settings?: { attraction?: number; repulsion?: number; gravity?: number }
): void {
  graph.forEachNode((id, attrs) => {
    if (attrs.entityType === 'Company') {
      graph.setNodeAttribute(id, 'mass', COMPANY_MASS);
    }
  });
  forceLayout.assign(graph, {
    maxIterations: ticks,
    settings: {
      attraction: settings?.attraction ?? 0.0005,
      repulsion: settings?.repulsion ?? 0.1,
      gravity: settings?.gravity ?? 0.0001,
    },
  });
}

// ── Community detection ────────────────────────────────────────────────────────

/** Last topology fingerprint for which community detection ran — guards against redundant Louvain passes. */
let _lastCommunityFingerprint = '';

/** Reset the community fingerprint — call when a new graph instance is created to avoid stale cache. */
export function resetCommunityFingerprint(): void {
  _lastCommunityFingerprint = '';
}

/**
 * Run Louvain community detection on an undirected projection of the graph.
 * Stores `communityId: number` on each node attribute.
 * Nodes in the graph with no visible edges get communityId = -1.
 *
 * No-ops when graph topology (order + size) is unchanged since last call.
 */
export function detectCommunities(graph: MultiGraph): void {
  const fingerprint = `${graph.order}:${graph.size}`;
  if (fingerprint === _lastCommunityFingerprint) return;
  _lastCommunityFingerprint = fingerprint;

  if (graph.order < 3) {
    // Too few nodes for meaningful communities
    graph.forEachNode((id) => {
      graph.setNodeAttribute(id, 'communityId', -1);
    });
    return;
  }
  try {
    const communities = louvain(graph);
    graph.forEachNode((id) => {
      graph.setNodeAttribute(id, 'communityId', communities[id] ?? -1);
    });
  } catch {
    // If Louvain fails (e.g. disconnected graph), mark all -1
    graph.forEachNode((id) => {
      graph.setNodeAttribute(id, 'communityId', -1);
    });
  }
}

// ── Bridge detection ───────────────────────────────────────────────────────────

/** Last topology fingerprint for which bridge detection ran — guards against redundant passes. */
let _lastBridgeFingerprint = '';

/** Reset the bridge fingerprint — call when a new graph instance is created to avoid stale cache. */
export function resetBridgeFingerprint(): void {
  _lastBridgeFingerprint = '';
}

/**
 * Compute betweenness centrality and mark nodes in the top 10% (or score > 0.15)
 * as `isBridge: true`. All other nodes get `isBridge: false`.
 */
export function markBridges(graph: MultiGraph): void {
  const fingerprint = `${graph.order}:${graph.size}`;
  if (fingerprint === _lastBridgeFingerprint) return;
  _lastBridgeFingerprint = fingerprint;
  if (graph.order < 3) {
    graph.forEachNode((id) => graph.setNodeAttribute(id, 'isBridge', false));
    return;
  }
  try {
    const scores = betweennessCentrality(graph);
    const values = Object.values(scores).sort((a, b) => b - a);
    // Top-10% threshold: node qualifies if score >= 0.15 OR in top 10% by rank
    const top10Threshold = values[Math.floor(values.length * 0.1)] ?? 0;
    graph.forEachNode((id) => {
      const score = scores[id] ?? 0;
      graph.setNodeAttribute(
        id,
        'isBridge',
        score >= 0.15 || score >= top10Threshold
      );
    });
  } catch {
    graph.forEachNode((id) => graph.setNodeAttribute(id, 'isBridge', false));
  }
}

// ── Degree sizing ──────────────────────────────────────────────────────────────

/**
 * Set node `size` based on visible edge degree (single-pass O(E+N)).
 * - Contact: clamp(10 + degree × 1.5, 10, 22)
 * - Company: clamp(14 + degree × 0.8, 14, 28)
 * - Tag: fixed size (unchanged)
 * Base values match `sigmaNodeSize()` so zero-degree nodes keep their seed size.
 */
export function applyDegreeSizing(graph: MultiGraph): void {
  // Single pass over edges to build visible-degree counts
  const visibleDegree = new Map<string, number>();
  graph.forEachEdge((_e, eAttrs, src, tgt) => {
    if (eAttrs.hidden) return;
    visibleDegree.set(src, (visibleDegree.get(src) ?? 0) + 1);
    visibleDegree.set(tgt, (visibleDegree.get(tgt) ?? 0) + 1);
  });
  graph.forEachNode((id, attrs) => {
    if (attrs.entityType === 'Tag') return;
    const degree = visibleDegree.get(id) ?? 0;
    const isCompany = attrs.entityType === 'Company';
    const base = isCompany ? 14 : 10;
    const multiplier = isCompany ? 0.8 : 1.5;
    const max = isCompany ? 28 : 22;
    graph.setNodeAttribute(
      id,
      'size',
      Math.min(Math.max(base + degree * multiplier, base), max)
    );
  });
}
