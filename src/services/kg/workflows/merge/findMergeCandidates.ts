// SPDX-License-Identifier: EUPL-1.2
/**
 * The body of `EntityMergeService.findMergeCandidates`: the entities that are
 * candidates for merging with `entityId`, scored by the canonical
 * duplicate-finding pipeline against every other entity of the same type.
 * Moved out unchanged (EntityMergeService sits at the `max-lines` budget);
 * the service keeps the `safeExecute` wrapper. Throws on a missing entity or
 * a failed lookup.
 *
 * @module workflows/merge/findMergeCandidates
 */
import type { Entity } from '../../EntityService.types';
import { DatabaseError, ValidationError } from '../../../../utils/errors';
import type {
  DeduplicationServiceLike,
  EntityServiceLike,
} from '../EntityMergeService.types';

export async function findMergeCandidates(
  deps: {
    entityService: EntityServiceLike;
    deduplicationService: DeduplicationServiceLike;
  },
  entityId: string,
  threshold: number
): Promise<Entity[]> {
  const entityResult = await deps.entityService.getEntity(entityId);
  if (!entityResult.data) {
    throw new ValidationError(`Entity ${entityId} not found`, {
      entityId,
      operation: 'findMergeCandidates',
    });
  }

  const entity = entityResult.data;

  // DeduplicationService only compares against the candidate pool it's
  // given — load same-type entities so there's something to compare to.
  const poolResult = await deps.entityService.getEntitiesByType(entity.type);
  if (!poolResult.success || !poolResult.data) {
    throw new DatabaseError(
      `Failed to load candidate pool: ${poolResult.error ?? 'unknown'}`,
      {
        entityId,
        entityType: entity.type,
        operation: 'findMergeCandidates',
      }
    );
  }
  const candidates = poolResult.data.filter((e) => e.id !== entityId);

  const flatResult = await deps.deduplicationService.findDuplicatesFlat(
    entity,
    { threshold, candidates }
  );

  if (!flatResult.success) {
    throw new DatabaseError(`Failed to find duplicates: ${flatResult.error}`, {
      entityId,
      entityType: entity.type,
      operation: 'findMergeCandidates',
      error: flatResult.error,
    });
  }

  return (flatResult.data || []).filter((e: Entity) => e.id !== entityId);
}
