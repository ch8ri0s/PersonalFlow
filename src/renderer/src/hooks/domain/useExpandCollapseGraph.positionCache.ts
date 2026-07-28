// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-mode node-position cache for `useExpandCollapseGraph` (Story 61.2).
 *
 * Returning to a previously visited mode must restore its frozen positions
 * instead of re-running ForceAtlas2. The graphology `MultiGraph` itself cannot
 * hold the cache — it is rebuilt from scratch on every mode switch
 * (`useMemo([seedNodes])`) — so the cache lives in a `useRef` on the hook and
 * is keyed by mode + a *seed signature*.
 *
 * The signature is what makes a stale entry detectable: it covers the seed
 * node id-set (order-independent), the node count AND the merged edge count.
 * Edge count matters because tag-hub / company sizing is edge-count derived —
 * a relation added between two already-seeded contacts changes nothing about
 * the node set but must still invalidate the cached layout.
 *
 * Everything here is pure: no React, no Sigma, no IPC.
 */

import type { MultiGraph } from 'graphology';

/**
 * The two graph node modes Epic 61 exposes. Deliberately narrower than the
 * store's legacy 3-value `GraphViewMode` — `'allRelationships'` is Story
 * 61.6's to delete, and it never reaches the cache (see
 * `normalizeGraphNodeMode`).
 */
export type GraphNodeMode = 'workRelationships' | 'tagLinked';

/** Mode used when nothing is persisted, or when a stored value is unusable. */
export const DEFAULT_GRAPH_NODE_MODE: GraphNodeMode = 'workRelationships';

export interface CachedNodePosition {
  x: number;
  y: number;
}

export interface CachedLayoutEntry {
  signature: string;
  positions: Record<string, CachedNodePosition>;
}

export type GraphPositionCache = Map<GraphNodeMode, CachedLayoutEntry>;

/** Signature returned for an empty seed set — stable, so it never throws. */
export const EMPTY_SEED_SIGNATURE = 'seed:empty';

/** Create an empty cache (the hook holds one of these in a ref). */
export function createGraphPositionCache(): GraphPositionCache {
  return new Map<GraphNodeMode, CachedLayoutEntry>();
}

/** FNV-1a 32-bit hash of a node id. */
function hashNodeId(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Order-independent signature of a seeded graph.
 *
 * Combines the id-set through two commutative accumulators (XOR + sum) so the
 * same ids in a different order produce an identical signature, then pins the
 * node count, the merged edge count and the min-connections threshold in front
 * of them.
 *
 * The threshold belongs in the key because the cached layout is computed over
 * the VISIBLE subgraph, and the threshold is what decides which nodes those
 * are. Changing it while another mode is on screen leaves the id-set and edge
 * count untouched, so without it the stale layout would still read as a hit.
 */
export function computeSeedSignature(
  seedNodeIds: readonly string[] | null | undefined,
  edgeCount: number,
  minConnections = 0
): string {
  if (!seedNodeIds || seedNodeIds.length === 0) return EMPTY_SEED_SIGNATURE;

  const unique = new Set(seedNodeIds);
  let xor = 0;
  let sum = 0;
  for (const id of unique) {
    const hash = hashNodeId(id);
    xor ^= hash;
    sum = (sum + hash) >>> 0;
  }

  const safeEdgeCount = Number.isFinite(edgeCount) ? edgeCount : 0;
  const safeMinConnections = Number.isFinite(minConnections)
    ? minConnections
    : 0;
  return `n${unique.size}:e${safeEdgeCount}:m${safeMinConnections}:${(xor >>> 0).toString(36)}:${sum.toString(36)}`;
}

/**
 * Cached positions for `mode`, or `null` on a miss (unvisited mode, or the
 * underlying data changed so the signature no longer matches).
 */
export function readCachedPositions(
  cache: GraphPositionCache,
  mode: GraphNodeMode,
  signature: string
): Record<string, CachedNodePosition> | null {
  const entry = cache.get(mode);
  if (entry?.signature !== signature) return null;
  return entry.positions;
}

/** Snapshot the graph's current node positions under `mode` + `signature`. */
export function writeCachedPositions(
  cache: GraphPositionCache,
  mode: GraphNodeMode,
  signature: string,
  graph: MultiGraph
): void {
  const positions: Record<string, CachedNodePosition> = {};
  graph.forEachNode((id, attrs) => {
    const x = attrs.x as unknown;
    const y = attrs.y as unknown;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    ) {
      return;
    }
    positions[id] = { x, y };
  });
  cache.set(mode, { signature, positions });
}

/**
 * Re-snapshot the graph under an existing entry, tolerating a not-yet-known
 * signature. Later re-layouts (min-connections change, reset-to-seed) must
 * call this: the entry written at seed-settle time no longer matches what the
 * user sees, and its signature has NOT changed — so it would still be a "hit"
 * and would restore a layout the user has not seen since.
 */
export function refreshCachedPositions(
  cache: GraphPositionCache,
  mode: GraphNodeMode,
  signature: string | null,
  graph: MultiGraph
): void {
  if (!signature) return;
  writeCachedPositions(cache, mode, signature, graph);
}

/**
 * Write cached positions back onto the graph. Nodes that are not in the graph
 * are skipped — a cache entry is only ever *approximately* aligned with the
 * live graph, and a partial restore is still better than a full re-layout.
 *
 * @returns how many nodes were repositioned.
 */
export function applyCachedPositions(
  graph: MultiGraph,
  positions: Record<string, CachedNodePosition>
): number {
  let applied = 0;
  for (const [id, position] of Object.entries(positions)) {
    if (!graph.hasNode(id)) continue;
    graph.setNodeAttribute(id, 'x', position.x);
    graph.setNodeAttribute(id, 'y', position.y);
    applied++;
  }
  return applied;
}
