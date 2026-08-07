// SPDX-License-Identifier: EUPL-1.2
/**
 * Seed-to-seed edge fetching and merging for useExpandCollapseGraph —
 * extracted to keep the hook file under the max-lines limit.
 */

import type { MultiGraph } from 'graphology';
import { logger } from '../../utils/logger';
import { relationDirectClient } from '../../ipc/clients';
import { relationEdgeIsCurrent } from './useExpandCollapseGraph.helpers';
import type { GraphNodeMode } from './useExpandCollapseGraph.positionCache';

/** UUID regex — matches both standard UUID (8-4-4-4-12) and legacy 32-char hex IDs. */
export const UUID_RE =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32})$/i;

/**
 * Wire-format row returned by kg:relation:* IPC channels. Fields are
 * snake_case because they mirror SQL columns. Consumers must transform
 * to camelCase (e.g., `isCurrent`) before writing to the graphology graph.
 */
export type RelationRow = {
  /** Relation row id — present on `getGraphEdges` rows, used to dedupe the
   * same relation appearing under both of its endpoints' mergedMap entries. */
  id?: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  is_current?: boolean;
  properties?: Record<string, unknown>;
};

/**
 * Normalize a relation row to snake_case. The direct IPC clients camelCase-
 * transform responses, so a row may arrive with either `from_entity_id` or
 * `fromEntityId`; downstream code reads the snake_case shape declared above.
 */
function normalizeRelationRow(raw: Record<string, unknown>): RelationRow {
  return {
    id: raw.id as string | undefined,
    from_entity_id: (raw.from_entity_id ?? raw.fromEntityId ?? '') as string,
    to_entity_id: (raw.to_entity_id ?? raw.toEntityId ?? '') as string,
    relation_type: (raw.relation_type ?? raw.relationType ?? '') as string,
    is_current: (raw.is_current ?? raw.isCurrent) as boolean | undefined,
    properties:
      raw.properties && typeof raw.properties === 'object'
        ? (raw.properties as Record<string, unknown>)
        : undefined,
  };
}

/**
 * Cap passed to `getGraphEdges` for seed-to-seed edge population. Higher than
 * the server's own default (5000) because full-load Company mode (Story 61.1)
 * can have more relations than nodes once reports_to/manages/colleagues are
 * populated — the server truncates silently past this count, so a returned
 * edge count at (or above) the cap logs a warning rather than corrupting the
 * graph invisibly.
 */
const GRAPH_EDGE_FETCH_LIMIT = 10000;

/**
 * Outcome of the seed-edge fetch.
 *
 * `complete` is the difference between "this contact has no employer" and "we
 * never learned whether this contact has an employer". The declutter policy
 * (Story 61.5) keys entirely on these edges, so a failed or truncated fetch
 * makes every tag look like a zero-contact tag and every contact look
 * employer-less. An empty state is a claim about the user's data and may only
 * be made from a complete graph — callers must not prune when this is `false`.
 */
export interface SeedRelationsResult {
  /** Relations touching each seed id, keyed by seed id. */
  relationsBySeedId: Record<string, RelationRow[]>;
  /** False when the fetch failed or the server truncated at the limit. */
  complete: boolean;
}

/**
 * Fetch all relations touching any of the given seed IDs in a single bulk
 * call, returning the same per-seed-ID map shape the batch-based fetch used
 * to produce (so `mergeSeedEdges`/`updateHiddenNeighborCounts` are unchanged).
 *
 * Replaces the previous 1000-ID-chunked `kgRelationClient.getBatch` loop with
 * `relationDirectClient.getGraphEdges` — a purpose-built bulk edge-list
 * endpoint that already existed but had zero callers (Story 61.1 research).
 * It returns a flat, deduped edge list rather than a per-entity map, so the
 * map is reconstructed here from each edge's endpoints.
 */
export async function fetchSeedRelations(
  seedIds: string[],
  isCancelledFn: () => boolean
): Promise<SeedRelationsResult> {
  const mergedMap: Record<string, RelationRow[]> = {};
  // Nothing to fetch is a complete answer; a cancelled fetch is not, but the
  // caller discards the whole run in that case.
  if (seedIds.length === 0 || isCancelledFn()) {
    return { relationsBySeedId: mergedMap, complete: seedIds.length === 0 };
  }

  const result = await relationDirectClient.getGraphEdges({
    entity_ids: seedIds,
    limit: GRAPH_EDGE_FETCH_LIMIT,
  });
  if (isCancelledFn()) return { relationsBySeedId: mergedMap, complete: false };

  if (!result.success || !result.data) {
    logger.error('useExpandCollapseGraph: graph edge fetch failed', {
      error: result.error || 'No data',
    });
    return { relationsBySeedId: mergedMap, complete: false };
  }

  const rawEdges = Array.isArray(result.data) ? result.data : [];
  let complete = true;
  if (rawEdges.length >= GRAPH_EDGE_FETCH_LIMIT) {
    complete = false;
    logger.error(
      'useExpandCollapseGraph: getGraphEdges result hit the fetch limit — edges may be truncated',
      { limit: GRAPH_EDGE_FETCH_LIMIT, seedCount: seedIds.length }
    );
  }

  const seedIdSet = new Set(seedIds);
  for (const raw of rawEdges as Record<string, unknown>[]) {
    const rel = normalizeRelationRow(raw);
    if (seedIdSet.has(rel.from_entity_id)) {
      mergedMap[rel.from_entity_id] ??= [];
      mergedMap[rel.from_entity_id].push(rel);
    }
    if (
      rel.to_entity_id !== rel.from_entity_id &&
      seedIdSet.has(rel.to_entity_id)
    ) {
      mergedMap[rel.to_entity_id] ??= [];
      mergedMap[rel.to_entity_id].push(rel);
    }
  }
  return { relationsBySeedId: mergedMap, complete };
}

/** Compute hiddenNeighborCount for each seed node and set it as a graph attribute. */
export function updateHiddenNeighborCounts(
  graph: MultiGraph,
  seedIdSet: Set<string>,
  mergedMap: Record<string, RelationRow[]>
): void {
  for (const seedId of seedIdSet) {
    if (!graph.hasNode(seedId)) continue;
    const rels = mergedMap[seedId];
    if (!rels) continue;
    const allNeighborIds = new Set<string>();
    for (const rel of rels) {
      const otherId =
        rel.from_entity_id === seedId ? rel.to_entity_id : rel.from_entity_id;
      if (otherId !== seedId) allNeighborIds.add(otherId);
    }
    const totalNeighbors = allNeighborIds.size;
    const visibleNeighbors = graph.degree(seedId);
    const hiddenCount = Math.max(0, totalNeighbors - visibleNeighbors);
    graph.setNodeAttribute(seedId, 'hiddenNeighborCount', hiddenCount);
  }
}

/**
 * Drop the past `works_at` edge whenever the same (from, to) pair also has a
 * current one (Story 61.1, AC4) — a contact never shows both a solid and a
 * dashed line to the same company. Other relation types pass through
 * untouched. Relations without an `id` (should not happen for `getGraphEdges`
 * rows, but defends against a malformed response) are never deduped away.
 */
export function dedupeCurrentOverPastEmployment(
  relations: RelationRow[]
): RelationRow[] {
  const currentPairKeys = new Set<string>();
  for (const rel of relations) {
    if (
      rel.relation_type === 'works_at' &&
      relationEdgeIsCurrent(rel) &&
      rel.id
    ) {
      currentPairKeys.add(`${rel.from_entity_id}--${rel.to_entity_id}`);
    }
  }
  return relations.filter((rel) => {
    if (rel.relation_type !== 'works_at' || relationEdgeIsCurrent(rel)) {
      return true;
    }
    return !currentPairKeys.has(`${rel.from_entity_id}--${rel.to_entity_id}`);
  });
}

/**
 * Relation types a mode is allowed to draw (Story 61.2). Absent = no
 * restriction (Company mode keeps `works_at` plus the subordinate
 * contact↔contact types).
 *
 * `getGraphEdges` returns EVERY edge incident to a seed id with no type
 * filter, and `mergeSeedEdges` only drops edges whose other endpoint is not a
 * seed. Dropping Companies from the Tag-mode seed therefore kills `works_at`
 * for free — but `knows` / `colleagues` / `reports_to` are contact↔contact,
 * i.e. seed-to-seed, and would otherwise survive into Tag mode.
 */
export const MODE_RELATION_ALLOWLIST: Partial<
  Record<GraphNodeMode, readonly string[]>
> = {
  tagLinked: ['tagged_with'],
};

/**
 * Entity types a mode is allowed to render. Absent = no restriction.
 *
 * Relation type alone is NOT enough: `tagged_with` is written by
 * `TagNormalizationService.normalizeEntityTags`, which reads `properties.tags`
 * off ANY entity — so a tagged Company carries a genuine `tagged_with` edge and
 * would pass the relation allowlist. It never appears as a Tag-mode *seed*
 * (only Contacts and Tags are fetched), but expanding a tag hub would pull it
 * in, and the declutter policy's (`applyMinConnectionsFilter`) Company-hiding
 * step only touches
 * `isSeed` nodes — so nothing downstream would hide it. AC1 says only Contact
 * and Tag nodes render.
 */
export const MODE_ENTITY_ALLOWLIST: Partial<
  Record<GraphNodeMode, readonly string[]>
> = {
  tagLinked: ['Contact', 'Tag'],
};

/** Minimal shape of an expansion edge — matches `NetworkEdge`. */
interface ModeFilterEdge {
  from: string;
  to: string;
  relationType: string;
}

/**
 * Predicate deciding whether an expansion may pull `neighborId` into the graph
 * (Story 61.2). In Tag mode the graph is contacts + tag hubs joined by
 * `tagged_with` only, so clicking a contact must not drag its employer in as a
 * Company node. Modes with no allowlist admit every neighbour.
 *
 * The allowed-neighbour set is built in ONE pass over `edges` rather than
 * re-scanning them per candidate: a well-connected contact's 2-hop network
 * returns hundreds of nodes and thousands of edges, and the per-candidate scan
 * this replaces was O(nodes × edges) on the main thread for every click.
 */
export function makeModeNeighborFilter(
  mode: GraphNodeMode,
  edges: readonly ModeFilterEdge[],
  nodeId: string
): {
  allowedRelations: readonly string[] | undefined;
  isAllowedNeighbor: (neighborId: string, entityType?: string) => boolean;
} {
  const allowedRelations = MODE_RELATION_ALLOWLIST[mode];
  const allowedEntityTypes = MODE_ENTITY_ALLOWLIST[mode];

  let allowedNeighborIds: Set<string> | null = null;
  if (allowedRelations) {
    allowedNeighborIds = new Set<string>();
    for (const edge of edges) {
      if (!allowedRelations.includes(edge.relationType)) continue;
      if (edge.from === nodeId) allowedNeighborIds.add(edge.to);
      else if (edge.to === nodeId) allowedNeighborIds.add(edge.from);
    }
  }

  return {
    allowedRelations,
    isAllowedNeighbor: (neighborId: string, entityType?: string) => {
      if (allowedNeighborIds && !allowedNeighborIds.has(neighborId)) {
        return false;
      }
      // Fail CLOSED on a missing type: this is an allowlist, and admitting an
      // unidentifiable node is exactly the AC1 breach it exists to prevent.
      // `NetworkNode.entity.type` is a required string, so this only fires if
      // the network response violates its own contract.
      if (
        allowedEntityTypes &&
        !allowedEntityTypes.includes(entityType ?? '')
      ) {
        return false;
      }
      return true;
    },
  };
}

/** Keep only the relation types the given mode renders. */
export function filterRelationsForMode(
  relations: RelationRow[],
  mode?: GraphNodeMode
): RelationRow[] {
  const allowed = mode ? MODE_RELATION_ALLOWLIST[mode] : undefined;
  if (!allowed) return relations;
  return relations.filter((rel) => allowed.includes(rel.relation_type));
}

/** Merge seed-to-seed edges from a batch result map into the graph. */
export function mergeSeedEdges(
  graph: MultiGraph,
  mergedMap: Record<string, RelationRow[]>,
  seedIdSet: Set<string>,
  mode?: GraphNodeMode
): void {
  // A relation between two seeds appears once per endpoint in mergedMap —
  // flatten + dedupe by id before applying the current-over-past filter so a
  // pair with (current, past) isn't evaluated twice with a partial view.
  const seenIds = new Set<string>();
  const flatRelations: RelationRow[] = [];
  for (const relations of Object.values(mergedMap)) {
    for (const rel of relations) {
      const key =
        rel.id ??
        `${rel.from_entity_id}--${rel.to_entity_id}--${rel.relation_type}`;
      if (seenIds.has(key)) continue;
      seenIds.add(key);
      flatRelations.push(rel);
    }
  }

  const modeRelations = filterRelationsForMode(flatRelations, mode);

  for (const rel of dedupeCurrentOverPastEmployment(modeRelations)) {
    const from = rel.from_entity_id;
    const to = rel.to_entity_id;
    if (from === to) continue; // skip self-referential edges
    if (!seedIdSet.has(from) || !seedIdSet.has(to)) continue;
    if (!graph.hasNode(from) || !graph.hasNode(to)) continue;
    try {
      graph.mergeEdge(from, to, {
        relationType: rel.relation_type,
        label: rel.relation_type.replaceAll('_', ' '),
        hidden: false,
        isCurrent: relationEdgeIsCurrent(rel),
      });
    } catch {
      // duplicate edge in multigraph — ignore
    }
  }
}
