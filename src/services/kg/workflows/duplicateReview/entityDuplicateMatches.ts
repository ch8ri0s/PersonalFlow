// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1318: the answer of `duplicate:find-for-entity`, in the shape spec 002
 * (`FindDuplicatesForEntityResponseSchema`) and the renderer hook expect:
 * the other members of the detected cluster that holds the entity.
 *
 * Built from detection clusters, not from created review groups, so asking
 * about one contact never writes to (or wipes) the review queue.
 *
 * @module duplicateReview/entityDuplicateMatches
 */
import type { Entity } from '../../../../types/kg/entity.types';
import type { EntityCluster } from '../deduplication/orchestration/ClusteringService';

export interface EntityDuplicateMatch {
  entity: Entity;
  confidence_score: number;
  field_scores: Record<string, number>;
}

export interface EntityDuplicateMatches {
  has_duplicates: boolean;
  potential_duplicates: EntityDuplicateMatch[];
}

/**
 * The cluster members other than `entityId`, at most `maxResults`, each with
 * the cluster's confidence (`fallbackConfidence` when the cluster carries
 * none) and its field scores. A member `loadEntity` cannot read is skipped.
 */
export async function toEntityDuplicateMatches(options: {
  entityId: string;
  clusters: EntityCluster[];
  loadEntity: (id: string) => Promise<Entity | null>;
  fallbackConfidence: number;
  maxResults: number;
}): Promise<EntityDuplicateMatches> {
  const cluster = options.clusters.find((c) =>
    c.entityIds.includes(options.entityId)
  );
  const otherIds = (cluster?.entityIds ?? [])
    .filter((id) => id !== options.entityId)
    .slice(0, options.maxResults);

  const potential_duplicates: EntityDuplicateMatch[] = [];
  for (const id of otherIds) {
    const entity = await options.loadEntity(id);
    if (!entity) continue;
    potential_duplicates.push({
      entity,
      confidence_score: cluster?.confidence ?? options.fallbackConfidence,
      field_scores: cluster?.fieldScores?.[id] ?? {},
    });
  }
  return {
    has_duplicates: potential_duplicates.length > 0,
    potential_duplicates,
  };
}
