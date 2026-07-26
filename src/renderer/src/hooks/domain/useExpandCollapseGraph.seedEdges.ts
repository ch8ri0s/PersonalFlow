// SPDX-License-Identifier: EUPL-1.2
/**
 * Seed-to-seed edge fetching and merging for useExpandCollapseGraph —
 * extracted to keep the hook file under the max-lines limit.
 */

import type { MultiGraph } from 'graphology';
import { logger } from '../../utils/logger';
import { relationDirectClient } from '../../ipc/clients';
import { relationEdgeIsCurrent } from './useExpandCollapseGraph.helpers';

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
): Promise<Record<string, RelationRow[]>> {
  const mergedMap: Record<string, RelationRow[]> = {};
  if (seedIds.length === 0 || isCancelledFn()) return mergedMap;

  const result = await relationDirectClient.getGraphEdges({
    entity_ids: seedIds,
    limit: GRAPH_EDGE_FETCH_LIMIT,
  });
  if (isCancelledFn()) return mergedMap;

  if (!result.success || !result.data) {
    logger.error('useExpandCollapseGraph: graph edge fetch failed', {
      error: result.error || 'No data',
    });
    return mergedMap;
  }

  const rawEdges = Array.isArray(result.data) ? result.data : [];
  if (rawEdges.length >= GRAPH_EDGE_FETCH_LIMIT) {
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
  return mergedMap;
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

/** Merge seed-to-seed edges from a batch result map into the graph. */
export function mergeSeedEdges(
  graph: MultiGraph,
  mergedMap: Record<string, RelationRow[]>,
  seedIdSet: Set<string>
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

  for (const rel of dedupeCurrentOverPastEmployment(flatRelations)) {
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
