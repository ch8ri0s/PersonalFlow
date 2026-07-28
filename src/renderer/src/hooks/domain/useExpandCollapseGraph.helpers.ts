// SPDX-License-Identifier: EUPL-1.2
// Helper functions for useExpandCollapseGraph — extracted to keep hook file under max-lines limit.

import { MultiGraph } from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import forceLayout from 'graphology-layout-force';
import louvain from 'graphology-communities-louvain';
import betweennessCentrality from 'graphology-metrics/centrality/betweenness';
import type {
  GraphNode,
  GraphEdge,
} from '../../components/RelationshipGraph/types';
import {
  DEFAULT_GRAPH_NODE_MODE,
  type GraphNodeMode,
} from './useExpandCollapseGraph.positionCache';

// ── Constants ──────────────────────────────────────────────────────────────────

/** Radius (graph units) for deterministic initial position of new nodes.
 * Larger radius ensures contacts spread apart from company nodes. */
export const INITIAL_POSITION_RADIUS = 200;
/** Fallback Y positions (Sigma Y-up: positive = top). Tags top, Contacts middle, Companies bottom. */
export const LAYERED_Y_BANDS: Record<string, number> = {
  Tag: 300,
  Contact: 0,
  Company: -300,
};
/** Minimum horizontal gap between nodes in the same band */
export const LAYERED_X_GAP = 60;
/** Graph coordinate space height used for layered layout Y assignment (legacy, kept for compat) */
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
    label: ne.relationType.replaceAll('_', ' '),
    data: {
      // Derive from properties when present (see relationEdgeIsCurrent);
      // otherwise pass the wire value through untouched.
      isCurrent: ne.properties
        ? relationEdgeIsCurrent({
            is_current: ne.isCurrent,
            properties: ne.properties,
          })
        : ne.isCurrent,
    },
  };
}

/**
 * Employment currency for a relation edge.
 *
 * For `works_at`, currency lives in the relation's properties JSON
 * (`is_current`, arriving as `isCurrent` when the IPC deep transform has
 * camelCased it) — NOT in the row-level `is_current` column. That column is
 * the soft-delete flag and is always true for rows the graph queries return
 * (they filter on it), so reading it would render every former job as
 * current. The property wins; the row flag is only a fallback for relation
 * types that never carry the property.
 */
export function relationEdgeIsCurrent(rel: {
  is_current?: boolean;
  properties?: Record<string, unknown>;
}): boolean {
  const propValue = rel.properties?.is_current ?? rel.properties?.isCurrent;
  if (typeof propValue === 'boolean') return propValue;
  return rel.is_current ?? true;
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

/**
 * Count visible (non-hidden) nodes in the graph.
 * When filterByRelationType is provided, also excludes nodes that have
 * no edges matching the filter (mirrors the nodeReducer visual filter).
 */
export function countVisibleNodes(
  graph: MultiGraph,
  filterByRelationType?: string[],
  showOnlyCurrentEmployment?: boolean
): number {
  let count = 0;
  graph.forEachNode((id, attrs) => {
    if (attrs.hidden) return;

    // "Show past employment" toggle off (Story 61.1, AC6) — mirrors the
    // SigmaGraphCanvas nodeReducer's orphan-hide rule so stats stay accurate:
    // a Contact whose only edge(s) are former employment is not visible.
    if (showOnlyCurrentEmployment && attrs.entityType === 'Contact') {
      let hasOtherVisibleEdge = false;
      graph.forEachEdge(id, (_edge, edgeAttrs) => {
        if (hasOtherVisibleEdge || edgeAttrs.hidden) return;
        const isFormerEmployment =
          edgeAttrs.relationType === 'works_at' &&
          edgeAttrs.isCurrent === false;
        if (!isFormerEmployment) hasOtherVisibleEdge = true;
      });
      if (!hasOtherVisibleEdge) return;
    }

    // When a relation type filter is active, skip nodes with no matching edges.
    // Seed nodes are exempt — they're anchor points and are never hidden by the
    // relation type filter (mirrors the SigmaGraphCanvas nodeReducer exemption),
    // so a company-only seed set (e.g. Work Relationships) with zero seed-to-seed
    // edges still reports its real visible count instead of 0.
    if (
      filterByRelationType &&
      filterByRelationType.length > 0 &&
      !attrs.isSeed
    ) {
      let hasMatchingEdge = false;
      graph.forEachEdge(id, (_edge, edgeAttrs) => {
        if (hasMatchingEdge) return;
        const relType = edgeAttrs.relationType as string | undefined;
        if (relType && filterByRelationType.includes(relType)) {
          hasMatchingEdge = true;
        }
      });
      if (!hasMatchingEdge) return;
    }
    count++;
  });
  return count;
}

export function countVisibleEdges(
  graph: MultiGraph,
  filterByRelationType?: string[],
  showOnlyCurrentEmployment?: boolean
): number {
  let count = 0;
  graph.forEachEdge((_id, attrs, src, tgt) => {
    if (attrs.hidden) return;
    // Only count edges where both endpoints are visible
    if (
      graph.getNodeAttribute(src, 'hidden') ||
      graph.getNodeAttribute(tgt, 'hidden')
    )
      return;
    // "Show past employment" toggle off (Story 61.1, AC6) — former employment
    // edges are visually suppressed (drawDashedEdges `hideFormerEmployment`),
    // so they must not count as visible either.
    if (
      showOnlyCurrentEmployment &&
      attrs.relationType === 'works_at' &&
      attrs.isCurrent === false
    ) {
      return;
    }
    if (filterByRelationType && filterByRelationType.length > 0) {
      const relType = attrs.relationType as string | undefined;
      if (!relType || !filterByRelationType.includes(relType)) return;
    }
    count++;
  });
  return count;
}

/**
 * Hides seed nodes that don't meet the minimum connection threshold.
 * minConnections:
 *   0 = show all tagged nodes (orphan contacts shown, untagged-with nodes hidden)
 *   1 = show tags with at least 1 contact, and their connected contacts/companies
 *   2 = show tags with at least 2 contacts, and their connected contacts/companies
 *
 * In tag mode (isTagMode=true) the filter is ALWAYS applied from the Tag node
 * perspective, even for minConnections=0:
 *   - Company nodes are hidden (they have no tagged_with edges and corrupt the
 *     camera extent if left visible in the graphology graph)
 *   - Contact nodes with no tagged_with edges are hidden (consistent with the
 *     Sigma nodeReducer which hides nodes with no matching-filter edges)
 *   - minConnections additionally gates how many contacts a Tag must have
 *
 * This ensures graphExtent() only measures the visible layered bands,
 * preventing camera zoom-out to huge Company Y-coordinates.
 */
export function applyMinConnectionsFilter(
  graph: MultiGraph,
  seedIdSet: Set<string>,
  minConnections: number,
  isTagMode = false,
  filterByRelationType?: string[]
): void {
  if (!isTagMode && minConnections <= 0) return;

  if (isTagMode) {
    // Tag mode: tag-centered cascade.
    // Step 1: Show only Tag nodes that have >= minConnections tagged_with contacts.
    // (minConnections=0 means any tag with ≥0 contacts, i.e. all tags)
    const effectiveMin = Math.max(0, minConnections);
    const visibleTagIds = new Set<string>();
    graph.forEachNode((id, attrs) => {
      if (!attrs.isSeed || attrs.entityType !== 'Tag') return;
      let contactCount = 0;
      graph.forEachEdge(id, (_edge, edgeAttrs, src, tgt) => {
        const relType = edgeAttrs.relationType as string | undefined;
        if (relType !== 'tagged_with') return;
        const neighborId = src === id ? tgt : src;
        if (seedIdSet.has(neighborId)) contactCount++;
      });
      const show = contactCount >= effectiveMin;
      graph.setNodeAttribute(id, 'hidden', !show);
      if (show) visibleTagIds.add(id);
    });

    // Step 2: Show only Contact nodes that have at least one tagged_with edge
    // pointing to a visible Tag. Contacts with no tagged_with edges at all are
    // hidden so they don't bloat the camera extent.
    const visibleContactIds = new Set<string>();
    graph.forEachNode((id, attrs) => {
      if (!attrs.isSeed || attrs.entityType !== 'Contact') return;
      let hasVisibleTag = false;
      graph.forEachEdge(id, (_edge, edgeAttrs, src, tgt) => {
        if (hasVisibleTag) return;
        const relType = edgeAttrs.relationType as string | undefined;
        if (relType !== 'tagged_with') return;
        const neighborId = src === id ? tgt : src;
        if (visibleTagIds.has(neighborId)) hasVisibleTag = true;
      });
      graph.setNodeAttribute(id, 'hidden', !hasVisibleTag);
      if (hasVisibleTag) visibleContactIds.add(id);
    });

    // Step 3: Hide ALL Company nodes in tag mode — they have no tagged_with
    // edges and are already hidden by the Sigma nodeReducer. Keeping them
    // graphology-visible would corrupt graphExtent() and zoom the camera out
    // to the Company Y-band coordinates, making the tag/contact bands invisible.
    graph.forEachNode((id, attrs) => {
      if (!attrs.isSeed || attrs.entityType !== 'Company') return;
      graph.setNodeAttribute(id, 'hidden', true);
    });

    void visibleContactIds; // suppress unused-var warning (kept for future cascade use)
    return;
  }

  // All/Work mode: filter all seed nodes by their seed-to-seed edge count.
  // Only count edges matching the active relation type filter (if any).
  const neighborSets = new Map<string, Set<string>>();
  graph.forEachEdge((_edge, edgeAttrs, src, tgt) => {
    if (!seedIdSet.has(src) || !seedIdSet.has(tgt)) return;
    if (filterByRelationType && filterByRelationType.length > 0) {
      const relType = edgeAttrs.relationType as string | undefined;
      if (!relType || !filterByRelationType.includes(relType)) return;
    }
    if (!neighborSets.has(src)) neighborSets.set(src, new Set());
    if (!neighborSets.has(tgt)) neighborSets.set(tgt, new Set());
    neighborSets.get(src)!.add(tgt);
    neighborSets.get(tgt)!.add(src);
  });
  const connectionCounts = new Map<string, number>(
    [...neighborSets.entries()].map(([id, neighbors]) => [id, neighbors.size])
  );

  // Company-only seed sets (Work Relationships view mode — see useGraphSeed.ts)
  // can never have a seed-to-seed works_at edge: Contacts, the other side of
  // every works_at relation, aren't seeded until a Company node is expanded.
  // Gating on a count that's structurally always 0 would hide every seeded
  // Company regardless of real data, so skip the gate for this topology.
  let hasNonCompanySeed = false;
  graph.forEachNode((id, attrs) => {
    if (seedIdSet.has(id) && attrs.entityType !== 'Company') {
      hasNonCompanySeed = true;
    }
  });

  graph.forEachNode((id, attrs) => {
    if (attrs.isSeed) {
      if (!hasNonCompanySeed) {
        graph.setNodeAttribute(id, 'hidden', false);
        return;
      }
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
  const MIN_X_GAP = 50;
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

/** Fallback when the canvas cannot be measured (unit tests, pre-mount). */
const DEFAULT_VIEWPORT_ASPECT = 16 / 9;

/**
 * Width/height ratio of the graph canvas. The layered layout shapes its
 * bounding box to this ratio so Sigma's aspect-preserving zoom-to-fit fills
 * the screen in BOTH dimensions instead of leaving empty side margins.
 */
export function measureViewportAspect(): number {
  if (typeof document === 'undefined') return DEFAULT_VIEWPORT_ASPECT;
  const rect = document
    .querySelector('[data-testid="sigma-canvas-container"]')
    ?.getBoundingClientRect();
  if (!rect || rect.width < 50 || rect.height < 50) {
    return DEFAULT_VIEWPORT_ASPECT;
  }
  return rect.width / rect.height;
}

/**
 * Layered layout for Tags mode:
 * 1. Assign fixed Y coordinates by entity type band
 *    (Tags top, Contacts middle, Companies bottom)
 * 2. Distribute nodes evenly across X within each band
 * 3. Choose the band separation so the layout's bounding box matches the
 *    viewport aspect ratio — the camera's zoom-to-fit preserves aspect, so
 *    a matching box renders full-width AND full-height, centered, at any
 *    screen size.
 */
export function runLayeredLayout(
  graph: MultiGraph,
  viewportAspect: number = measureViewportAspect()
): void {
  const bands: Record<string, string[]> = { Tag: [], Contact: [], Company: [] };

  graph.forEachNode((id, attrs) => {
    if (attrs.hidden) {
      // Park hidden nodes at the origin. Seed pre-positioning spreads ALL
      // nodes across the band width before the tag-mode filter hides most of
      // them; leaving hidden nodes at those far-flung coordinates inflates
      // the camera extent so the visible bands compress below minCameraRatio
      // and can never be zoomed apart.
      graph.setNodeAttribute(id, 'x', 0);
      graph.setNodeAttribute(id, 'y', 0);
      return;
    }
    const entityType = attrs.entityType as string;
    if (bands[entityType] !== undefined) {
      bands[entityType].push(id);
    } else {
      bands['Contact'].push(id);
    }
  });

  // Minimum gap = 2× max node size so nodes never overlap.
  // Node sizes: Company=14, Contact/Tag=10 → min gap = 30 units.
  // IDEAL_GAP is large enough to prevent visual crowding at any zoom level.
  // No upper cap — the camera will zoom to fit regardless of total width.
  const MIN_GAP = 30;
  const IDEAL_GAP = 150; // generous spacing — camera zooms to fit

  const computedBandWidths: number[] = [];

  for (const ids of Object.values(bands)) {
    if (ids.length === 0) {
      computedBandWidths.push(0);
      continue;
    }
    if (ids.length === 1) {
      graph.setNodeAttribute(ids[0], 'x', 0);
      computedBandWidths.push(0);
      continue;
    }
    // Use IDEAL_GAP but never less than MIN_GAP (no overlap guarantee)
    const gap = Math.max(MIN_GAP, IDEAL_GAP);
    const totalWidth = (ids.length - 1) * gap;
    const startX = -(totalWidth / 2);
    ids.forEach((id, idx) => {
      graph.setNodeAttribute(id, 'x', startX + idx * gap);
    });
    computedBandWidths.push(totalWidth);
  }

  // Y separation: derived from the viewport aspect so the layout's bounding
  // box (width × height) matches the screen's shape. Height in band-level
  // units is the span between the highest and lowest OCCUPIED level (+1
  // Tags / 0 Contacts / −1 Companies — usually 1, since companies are hidden
  // in tag mode). A fixed separation (the old `max(width×1.5, 2000)`) made
  // the graph portrait-shaped, so on landscape screens the fit left huge
  // empty side margins.
  // Sigma uses math coordinates (Y-up): positive Y = top of screen.
  // The camera fits the ACTUAL node extent, so the aspect must be computed
  // from the real widest band — a virtual floor here would reshape the box
  // without moving any node and reintroduce empty side margins. The 600
  // fallback only applies when every band is a single node (zero width).
  const measuredWidth = Math.max(...computedBandWidths);
  const layoutWidth = measuredWidth > 0 ? measuredWidth : 600;
  const occupiedLevels: number[] = [];
  if (bands.Tag.length > 0) occupiedLevels.push(1);
  if (bands.Contact.length > 0) occupiedLevels.push(0);
  if (bands.Company.length > 0) occupiedLevels.push(-1);
  const levelSpan =
    occupiedLevels.length > 1
      ? Math.max(...occupiedLevels) - Math.min(...occupiedLevels)
      : 1;
  const safeAspect =
    Number.isFinite(viewportAspect) && viewportAspect > 0.1
      ? viewportAspect
      : DEFAULT_VIEWPORT_ASPECT;
  const ySeparation = layoutWidth / safeAspect / levelSpan;

  const yBands: Record<string, number> = {
    Tag: ySeparation,
    Contact: 0,
    Company: -ySeparation,
  };

  graph.forEachNode((id, attrs) => {
    if (attrs.hidden) return;
    const entityType = attrs.entityType as string;
    graph.setNodeAttribute(id, 'y', yBands[entityType] ?? 0);
  });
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

/** Node count above which ForceAtlas2's Barnes-Hut approximation kicks in (FR-NG10: ~2k, up from the prior 500). */
export const FORCE_ATLAS2_BARNES_HUT_THRESHOLD = 2000;
/** Node count above which the (higher) iteration tier applies. */
const FORCE_ATLAS2_LARGE_GRAPH_THRESHOLD = 2000;
/** Iteration budget per tier — node-count-scaled (FR-NG10). */
const FORCE_ATLAS2_ITERATIONS_LARGE = 100;
const FORCE_ATLAS2_ITERATIONS_SMALL = 50;
/** Iterations run per animation frame by the chunked runner — small enough to
 * keep each frame under budget, large enough to converge in a few seconds
 * at 5k nodes (NFR-NG6). */
export const FORCE_ATLAS2_ITERATIONS_PER_FRAME = 5;

/**
 * Extra iterations Tag mode gets (Story 61.2). A contact↔tag-hub graph is
 * more strongly bipartite than contact↔company — a handful of very high-degree
 * hubs — so it needs a slightly longer budget to stop drifting.
 */
const FORCE_ATLAS2_TAG_ITERATION_MULTIPLIER = 1.2;

/**
 * Node-count-scaled ForceAtlas2 iteration budget (FR-NG10), tuned per mode
 * (Story 61.2).
 */
export function computeForceAtlas2IterationBudget(
  nodeCount: number,
  mode: GraphNodeMode = DEFAULT_GRAPH_NODE_MODE
): number {
  const base =
    nodeCount > FORCE_ATLAS2_LARGE_GRAPH_THRESHOLD
      ? FORCE_ATLAS2_ITERATIONS_LARGE
      : FORCE_ATLAS2_ITERATIONS_SMALL;
  if (mode === 'tagLinked') {
    return Math.round(base * FORCE_ATLAS2_TAG_ITERATION_MULTIPLIER);
  }
  return base;
}

/** Scaling ratio tiers by node count — larger graphs need more spread. */
function computeScalingRatio(nodeCount: number): number {
  if (nodeCount > 500) return 20;
  if (nodeCount > 100) return 15;
  return 10;
}

/**
 * Per-mode gravity. Tag hubs are fewer and much higher-degree than companies,
 * so a slightly stronger pull keeps their spokes from flying off-canvas.
 */
const FORCE_ATLAS2_GRAVITY_BY_MODE: Record<GraphNodeMode, number> = {
  workRelationships: 0.05,
  tagLinked: 0.08,
};

/** Per-mode spread multiplier applied on top of the node-count tier. */
const FORCE_ATLAS2_SCALING_MULTIPLIER_BY_MODE: Record<GraphNodeMode, number> = {
  workRelationships: 1,
  tagLinked: 1.5,
};

/**
 * ForceAtlas2 settings tuned for the bipartite contact↔hub topology
 * (Story 61.1), per mode (Story 61.2 — both modes are contact↔hub graphs, but
 * with different hub counts and degree distributions).
 */
export function buildForceAtlas2Settings(
  nodeCount: number,
  mode: GraphNodeMode = DEFAULT_GRAPH_NODE_MODE
) {
  return {
    gravity: FORCE_ATLAS2_GRAVITY_BY_MODE[mode],
    scalingRatio:
      computeScalingRatio(nodeCount) *
      FORCE_ATLAS2_SCALING_MULTIPLIER_BY_MODE[mode],
    barnesHutOptimize: nodeCount > FORCE_ATLAS2_BARNES_HUT_THRESHOLD,
    strongGravityMode: false,
    slowDown: 5,
    linLogMode: true,
  };
}

/** Build the visible-nodes-only subgraph ForceAtlas2 runs against, preserving fixed/mass attributes. */
function buildVisibleSubgraph(graph: MultiGraph): MultiGraph {
  const sub = new MultiGraph();
  graph.forEachNode((id, attrs) => {
    if (attrs.hidden) return;
    sub.addNode(id, {
      x: attrs.x as number,
      y: attrs.y as number,
      mass: attrs.entityType === 'Company' ? COMPANY_MASS : 1,
      fixed: attrs.fixed === true,
    });
  });
  graph.forEachEdge((_edge, attrs, src, tgt) => {
    if (attrs.hidden) return;
    if (!sub.hasNode(src) || !sub.hasNode(tgt)) return;
    sub.addEdge(src, tgt);
  });
  return sub;
}

/**
 * Run ForceAtlas2 on only the visible (non-hidden) nodes.
 *
 * Builds a temporary subgraph with visible nodes and their visible edges,
 * runs FA2, then copies the computed positions back to the main graph.
 * This prevents hidden nodes from occupying space in the force simulation
 * and produces a cleaner, more spread-out layout for filtered views.
 *
 * Synchronous — blocks the main thread for the full iteration budget. Fine
 * for the smaller working sets this is used for (min-connections re-apply,
 * partial layout after expand, reset-to-seed). The INITIAL seed layout at
 * full-load scale uses `runForceLayoutOnVisibleNodesChunked` instead, so the
 * canvas can paint seeded positions before layout starts moving nodes.
 */
export function runForceLayoutOnVisibleNodes(
  graph: MultiGraph,
  mode: GraphNodeMode = DEFAULT_GRAPH_NODE_MODE
): void {
  const sub = buildVisibleSubgraph(graph);
  if (sub.order < 2) return;

  const iterations = computeForceAtlas2IterationBudget(sub.order, mode);
  forceAtlas2.assign(sub, {
    iterations,
    settings: buildForceAtlas2Settings(sub.order, mode),
  });

  sub.forEachNode((id, attrs) => {
    graph.setNodeAttribute(id, 'x', attrs.x);
    graph.setNodeAttribute(id, 'y', attrs.y);
  });
}

/**
 * Chunked ForceAtlas2: same layout as `runForceLayoutOnVisibleNodes`, but the
 * iteration budget is spread across `requestAnimationFrame` callbacks instead
 * of one blocking call, so the browser gets to paint the seeded (pre-layout)
 * positions first (NFR-NG6: canvas interactive at seeded positions < 1s) and
 * the UI thread stays responsive while layout converges (freezes ≤ 5s at 5k
 * nodes). Positions are copied back to `graph` after every frame, so
 * `onFrame` can re-render mid-layout if desired; `onComplete` fires once the
 * iteration budget is exhausted — after that, positions are frozen (nothing
 * further touches them) until the next explicit re-layout.
 *
 * There is no Web Worker infrastructure for graph layout in this codebase
 * (Story 61.1 research) — this is the intentional alternative, not a stopgap.
 */
export function runForceLayoutOnVisibleNodesChunked(
  graph: MultiGraph,
  options?: {
    iterationsPerFrame?: number;
    /** Active graph node mode — drives per-mode FA2 tuning (Story 61.2). */
    mode?: GraphNodeMode;
    onFrame?: () => void;
    onComplete?: () => void;
  }
): { cancel: () => void } {
  const sub = buildVisibleSubgraph(graph);

  if (sub.order < 2) {
    options?.onComplete?.();
    return { cancel: () => {} };
  }

  const mode = options?.mode ?? DEFAULT_GRAPH_NODE_MODE;
  const totalIterations = computeForceAtlas2IterationBudget(sub.order, mode);
  const perFrame =
    options?.iterationsPerFrame ?? FORCE_ATLAS2_ITERATIONS_PER_FRAME;
  const settings = buildForceAtlas2Settings(sub.order, mode);

  let completedIterations = 0;
  let cancelled = false;
  let rafId: number | null = null;

  const copyPositionsBack = () => {
    sub.forEachNode((id, attrs) => {
      graph.setNodeAttribute(id, 'x', attrs.x);
      graph.setNodeAttribute(id, 'y', attrs.y);
    });
  };

  const step = () => {
    if (cancelled) return;
    const remaining = totalIterations - completedIterations;
    const thisFrame = Math.min(perFrame, remaining);
    forceAtlas2.assign(sub, { iterations: thisFrame, settings });
    completedIterations += thisFrame;
    copyPositionsBack();
    options?.onFrame?.();

    if (completedIterations < totalIterations) {
      rafId = window.requestAnimationFrame(step);
    } else {
      options?.onComplete?.();
    }
  };

  rafId = window.requestAnimationFrame(step);

  return {
    cancel: () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    },
  };
}

// ── Community detection ────────────────────────────────────────────────────────

/** Last topology fingerprint for which community detection ran — guards against redundant Louvain passes. */
let _lastCommunityFingerprint = '';
/** Monotonic generation counter — ensures fingerprint changes even when order/size are identical. */
let _communityGeneration = 0;

/** Reset the community fingerprint — call when a new graph instance is created to avoid stale cache. */
export function resetCommunityFingerprint(): void {
  _lastCommunityFingerprint = '';
  _communityGeneration++;
}

/**
 * Run Louvain community detection on an undirected projection of the graph.
 * Stores `communityId: number` on each node attribute.
 * Nodes in the graph with no visible edges get communityId = -1.
 *
 * No-ops when graph topology (order + size) is unchanged since last call.
 */
export function detectCommunities(graph: MultiGraph): void {
  const fingerprint = `${_communityGeneration}:${graph.order}:${graph.size}`;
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
/** Monotonic generation counter — ensures fingerprint changes even when order/size are identical. */
let _bridgeGeneration = 0;

/** Reset the bridge fingerprint — call when a new graph instance is created to avoid stale cache. */
export function resetBridgeFingerprint(): void {
  _lastBridgeFingerprint = '';
  _bridgeGeneration++;
}

/**
 * Compute betweenness centrality and mark true bridge nodes —
 * those whose score exceeds 3× the median non-zero score.
 * This dynamic threshold adapts to graph density, avoiding the
 * "almost every node is highlighted" problem of fixed cutoffs.
 */
export function markBridges(graph: MultiGraph): void {
  const fingerprint = `${_bridgeGeneration}:${graph.order}:${graph.size}`;
  if (fingerprint === _lastBridgeFingerprint) return;
  _lastBridgeFingerprint = fingerprint;
  if (graph.order < 3) {
    graph.forEachNode((id) => graph.setNodeAttribute(id, 'isBridge', false));
    return;
  }
  try {
    const scores = betweennessCentrality(graph);
    const nonZero = Object.values(scores)
      .filter((v) => v > 0)
      .sort((a, b) => a - b);
    // Median of non-zero scores — robust against the many zero-score leaf nodes
    const median =
      nonZero.length > 0 ? nonZero[Math.floor(nonZero.length / 2)] : 0;
    // 3× median picks only clear outliers; cap at 5% of nodes max
    const dynamicThreshold = median * 3;
    const sorted = Object.values(scores).sort((a, b) => b - a);
    const top5Threshold = sorted[Math.floor(sorted.length * 0.05)] ?? 0;
    const threshold = Math.max(dynamicThreshold, top5Threshold);
    graph.forEachNode((id) => {
      const score = scores[id] ?? 0;
      graph.setNodeAttribute(id, 'isBridge', score > threshold && score > 0);
    });
  } catch {
    graph.forEachNode((id) => graph.setNodeAttribute(id, 'isBridge', false));
  }
}

// ── Degree sizing ──────────────────────────────────────────────────────────────

/** Radius a tag hub with no tagged contacts gets (matches `sigmaNodeSize`). */
export const TAG_HUB_MIN_SIZE = 10;
/** Upper clamp so a 10 000-contact tag cannot swallow the canvas. */
export const TAG_HUB_MAX_SIZE = 34;
/** √-scaling coefficient: size = MIN + SCALE × √(contact count). */
export const TAG_HUB_SIZE_SCALE = 4;

/**
 * Tag hub radius from its tagged-contact count (Story 61.2 / FR-NG: "tag hubs
 * sized by √(contact count)"). Monotonic growth from `TAG_HUB_MIN_SIZE`,
 * clamped at `TAG_HUB_MAX_SIZE`; a negative, NaN or zero count is the minimum.
 */
export function computeTagHubSize(contactCount: number): number {
  if (!Number.isFinite(contactCount) || contactCount <= 0) {
    return TAG_HUB_MIN_SIZE;
  }
  return Math.min(
    TAG_HUB_MIN_SIZE + TAG_HUB_SIZE_SCALE * Math.sqrt(contactCount),
    TAG_HUB_MAX_SIZE
  );
}

/**
 * Count `contactId` toward `tagId`'s hub size when the pair really is a
 * visible Tag↔Contact edge. Extracted so `applyDegreeSizing`'s edge pass stays
 * inside the cognitive-complexity budget.
 */
function tallyTaggedContact(
  graph: MultiGraph,
  counts: Map<string, number>,
  tagId: string,
  contactId: string
): void {
  if (graph.getNodeAttribute(tagId, 'entityType') !== 'Tag') return;
  if (graph.getNodeAttribute(contactId, 'entityType') !== 'Contact') return;
  if (graph.getNodeAttribute(contactId, 'hidden') === true) return;
  counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
}

/**
 * Set node `size` based on visible edge degree (single-pass O(E+N)).
 * - Contact: clamp(8 + degree × 1.5, 8, 22)
 * - Company: clamp(14 + degree × 0.8, 14, 28)
 * - Tag: √(count of `tagged_with` edges to visible contacts) — see
 *   `computeTagHubSize` (Story 61.2). Tags used to be left at their seed size.
 * Base values match `sigmaNodeSize()` so zero-degree nodes keep their seed size.
 */
export function applyDegreeSizing(graph: MultiGraph): void {
  // Single pass over edges to build visible-degree and tag-hub counts
  const visibleDegree = new Map<string, number>();
  const taggedContactCounts = new Map<string, number>();
  graph.forEachEdge((_e, eAttrs, src, tgt) => {
    if (eAttrs.hidden || src === tgt) return; // skip self-loops
    visibleDegree.set(src, (visibleDegree.get(src) ?? 0) + 1);
    visibleDegree.set(tgt, (visibleDegree.get(tgt) ?? 0) + 1);
    if (eAttrs.relationType !== 'tagged_with') return;
    tallyTaggedContact(graph, taggedContactCounts, src, tgt);
    tallyTaggedContact(graph, taggedContactCounts, tgt, src);
  });
  graph.forEachNode((id, attrs) => {
    if (attrs.entityType === 'Tag') {
      graph.setNodeAttribute(
        id,
        'size',
        computeTagHubSize(taggedContactCounts.get(id) ?? 0)
      );
      return;
    }
    const degree = visibleDegree.get(id) ?? 0;
    const isCompany = attrs.entityType === 'Company';
    const base = isCompany ? 14 : 8;
    const multiplier = isCompany ? 0.8 : 1.5;
    const max = isCompany ? 28 : 22;
    graph.setNodeAttribute(
      id,
      'size',
      Math.min(Math.max(base + degree * multiplier, base), max)
    );
  });
}
