// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Snapshot Service
 * Handles snapshot creation and restoration for merge operations
 */

import { randomUUID } from 'node:crypto';
import { logger } from '../../../../utils/logger';
import { DatabaseError } from '../../../../utils/errors';
import type { Entity } from '../../EntityService.types';
import type { ContactSnapshot } from '../../../../repositories/ContactSnapshotRepository';
import { ContactSnapshotRepository } from '../../../../repositories/ContactSnapshotRepository';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';

/**
 * Minimal relation shape captured in merge snapshots.
 * Used for structured relationship backup and restoration.
 */
export interface SnapshotRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties?: Record<string, unknown>;
}

/** Minimal interface for entity operations during snapshot/restore */
interface EntityServiceLike {
  createEntity(
    type: string,
    data: Record<string, unknown>,
    options?: any
  ): Promise<ServiceResult<Entity>>;
  /**
   * Flip is_current=1 on the most recent soft-deleted row for this entity ID.
   * Used by undo to restore the ORIGINAL entity (preserving its ID and FKs)
   * rather than creating a fresh clone with a new UUID.
   */
  restoreSoftDeletedEntityById(
    id: string,
    userId?: string
  ): Promise<ServiceResult<boolean>>;
  /** Look up an entity by ID (live row only). */
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  /**
   * Update an entity's properties. Used by undo to revert the merge target
   * back to its pre-merge property values from snapshot. Accepts the legacy
   * options-bag signature so the service can pass userId through.
   */
  updateEntity(args: {
    id: string;
    data: { properties?: Record<string, unknown> };
    userId?: string;
  }): Promise<ServiceResult<Entity>>;
}

/**
 * `EntityUpdateService.mergeProperties` shallow-merges the patch onto the
 * live row and only deletes a key when the patch value is `null`. Passing
 * the snapshot bag alone therefore leaves every field the merge *filled*
 * (linkedin_url, company, …) on the survivor after undo.
 *
 * Null every live key the snapshot does not own so the stored properties
 * match the pre-merge bag. Snapshot values win for shared keys.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function buildRevertPropertyPatch(
  currentProperties: Record<string, unknown>,
  snapshotProperties: Record<string, unknown>
): Record<string, unknown> {
  const patch: Record<string, unknown> = { ...snapshotProperties };
  for (const key of Object.keys(currentProperties)) {
    if (!Object.hasOwn(snapshotProperties, key)) {
      patch[key] = null;
      continue;
    }
    const currentVal = currentProperties[key];
    const snapshotVal = snapshotProperties[key];
    // mergeEntityData deep-merges nested objects, so a top-level shared
    // key is not enough: merge-filled nested fields (dedupe_keys.linkedin_url_key)
    // would survive undo unless we null them here too.
    if (isPlainObject(currentVal) && isPlainObject(snapshotVal)) {
      patch[key] = buildRevertPropertyPatch(currentVal, snapshotVal);
    }
  }
  return patch;
}

function asPropertyBag(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
    return {};
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/** Minimal interface for relationship operations during snapshot/restore */
interface RelationshipServiceLike {
  getEntityRelations(
    entityId: string
  ): Promise<ServiceResult<SnapshotRelation[]>>;
  createRelation(options: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, unknown>;
    userId?: string;
  }): Promise<ServiceResult<unknown>>;
}

/** Id for a new `contact_snapshots` row. */
function newSnapshotId(): string {
  return `snap_${randomUUID()}`;
}

export class MergeSnapshotService {
  /**
   * @param sensitivityOf Story 72.1: the entity's current Sensitive flag,
   *   recorded per snapshot so undo restores it; `undefined` (or no reader)
   *   records nothing and undo then leaves the flag untouched.
   */
  constructor(
    private readonly entityService: EntityServiceLike,
    private readonly relationshipService: RelationshipServiceLike,
    private readonly snapshotRepo: ContactSnapshotRepository,
    private readonly sensitivityOf?: (entityId: string) => boolean | undefined
  ) {}

  /**
   * Create snapshots for entities before merge, including relationships.
   * Relationships are grouped by relation_type for structured restoration.
   *
   * `movedInteractionIds` (keyed by duplicate id) records which
   * `contact_interactions` rows the merge re-homed off each duplicate, so
   * undo can move exactly those back (see `reassignInteractions.ts`).
   */
  async createMergeSnapshots(
    primary: Entity,
    duplicates: Entity[],
    mergeHistoryId: string,
    movedInteractionIds: ReadonlyMap<string, string[]> = new Map()
  ): Promise<string[]> {
    // Create snapshots for duplicate entities. Each one catches its own
    // failure, so Promise.all never rejects early: every insert settles before
    // this returns, still inside the caller's merge transaction.
    const duplicateSnapshotIds = await Promise.all(
      duplicates.map((duplicate) =>
        this.snapshotDuplicate(
          duplicate,
          mergeHistoryId,
          movedInteractionIds.get(duplicate.id)
        )
      )
    );
    const snapshotIds = duplicateSnapshotIds.filter(
      (id): id is string => id !== null
    );

    // Create snapshot for primary entity
    try {
      const relationships = await this.fetchGroupedRelationships(primary.id);
      const primarySnapshot = await this.snapshotRepo.create({
        id: newSnapshotId(),
        entity_id: primary.id,
        entity_type: primary.type as 'Contact' | 'Company',
        snapshot_data: primary.properties || {},
        snapshot_relationships: relationships,
        snapshot_reason: 'pre_merge',
        merge_history_id: mergeHistoryId,
        expires_at: null,
        sensitive: this.sensitivityOf?.(primary.id),
      });
      snapshotIds.push(primarySnapshot.id);
    } catch (error) {
      logger.warn('Failed to create snapshot for primary entity', {
        entityId: primary.id,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }

    return snapshotIds;
  }

  /**
   * Snapshot one duplicate before merge. Returns the snapshot id, or null
   * (logged) when the snapshot could not be written.
   */
  private async snapshotDuplicate(
    duplicate: Entity,
    mergeHistoryId: string,
    movedInteractionIds: string[] | undefined
  ): Promise<string | null> {
    try {
      const relationships = await this.fetchGroupedRelationships(duplicate.id);
      const snapshot = await this.snapshotRepo.create({
        id: newSnapshotId(),
        entity_id: duplicate.id,
        entity_type: duplicate.type as 'Contact' | 'Company',
        snapshot_data: duplicate.properties || {},
        snapshot_relationships: relationships,
        snapshot_reason: 'pre_merge',
        merge_history_id: mergeHistoryId,
        expires_at: null,
        moved_interaction_ids: movedInteractionIds,
        sensitive: this.sensitivityOf?.(duplicate.id),
      });
      return snapshot.id;
    } catch (error) {
      logger.warn('Failed to create snapshot for duplicate entity', {
        entityId: duplicate.id,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Fetch relationships for an entity, grouped by relation_type.
   * Returns an empty object if relationships cannot be fetched.
   */
  private async fetchGroupedRelationships(
    entityId: string
  ): Promise<Record<string, SnapshotRelation[]>> {
    try {
      const result =
        await this.relationshipService.getEntityRelations(entityId);
      const relations: SnapshotRelation[] = result?.data || [];

      // Group by relation_type
      const grouped: Record<string, SnapshotRelation[]> = {};
      for (const rel of relations) {
        const type = rel.relation_type;
        if (!grouped[type]) {
          grouped[type] = [];
        }
        grouped[type].push(rel);
      }
      return grouped;
    } catch (error) {
      logger.warn('Failed to fetch relationships for snapshot', {
        entityId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return {};
    }
  }

  /**
   * Load and validate snapshots for undo operation
   */
  async loadUndoSnapshots(mergeHistoryId: string): Promise<ContactSnapshot[]> {
    const snapshots =
      await this.snapshotRepo.findByMergeHistory(mergeHistoryId);
    if (snapshots.length === 0) {
      logger.error('No snapshots found for merge history', {
        mergeHistoryId,
        operation: 'undoMerge',
      });
      throw new DatabaseError(
        `No snapshots found for merge ${mergeHistoryId}`,
        {
          mergeHistoryId,
          operation: 'undoMerge',
        }
      );
    }
    return snapshots;
  }

  /**
   * Restore an entity that was soft-deleted by a merge.
   *
   * Flips is_current=1 on the ORIGINAL row (preserving its UUID and any
   * external FK references) rather than creating a fresh clone with a new
   * UUID. The previous implementation used createEntity, which orphaned
   * the original soft-deleted row and produced a different ID — see the
   * notes in tests/e2e/duplicates/merge-undo.spec.ts for the user-visible
   * symptom.
   *
   * EntityLifecycleService.restore() also restores relations soft-deleted
   * at the same timestamp, so emails/phones/works_at relations come back
   * automatically when the merge soft-deleted them in the same transaction.
   *
   * If the merge didn't actually soft-delete the entity (e.g. snapshot
   * created but merge aborted), restoreSoftDeletedEntityById returns a
   * failure ServiceResult; we surface that as a DatabaseError so the
   * surrounding transaction rolls back.
   */
  async restoreEntityFromSnapshot(
    snapshot: ContactSnapshot,
    userId: string
  ): Promise<Entity> {
    const restoreResult = await this.entityService.restoreSoftDeletedEntityById(
      snapshot.entity_id,
      userId
    );
    if (!restoreResult.success || !restoreResult.data) {
      logger.error('Failed to restore soft-deleted entity', {
        entityId: snapshot.entity_id,
        snapshotId: snapshot.id,
        operation: 'undoMerge',
        error: restoreResult.error,
      });
      throw new DatabaseError(
        `Failed to restore entity ${snapshot.entity_id} from snapshot`,
        {
          entityId: snapshot.entity_id,
          snapshotId: snapshot.id,
          operation: 'undoMerge',
          error: restoreResult.error,
        }
      );
    }

    // Read back the restored entity so callers get the live row.
    const fetched = await this.entityService.getEntity(snapshot.entity_id);
    if (!fetched.success || !fetched.data) {
      throw new DatabaseError(
        `Restored entity ${snapshot.entity_id} could not be re-fetched`,
        {
          entityId: snapshot.entity_id,
          operation: 'undoMerge',
          error: fetched.error,
        }
      );
    }
    return fetched.data;
  }

  /**
   * Revert a merge target's properties to its pre-merge snapshot.
   *
   * The merge process modifies the target (representative) entity's
   * properties to incorporate field selections from the duplicates. Undo
   * needs to roll those property changes back so the target is exactly
   * as it was pre-merge. The target itself is NOT soft-deleted (it stays
   * as a current entity in the graph), only its properties revert.
   *
   * Silently no-ops if the target snapshot wasn't captured (defensive —
   * pre-merge snapshot creation can fail per createMergeSnapshots'
   * try/catch logging).
   *
   * `updateEntity` merges properties and only drops a key on explicit
   * `null`, so the patch must null merge-filled fields the snapshot
   * never had. Reading the live row first is required to know those keys.
   */
  async revertTargetPropertiesFromSnapshot(
    targetEntityId: string,
    snapshots: ContactSnapshot[],
    userId: string
  ): Promise<void> {
    const targetSnapshot = snapshots.find(
      (s) => s.entity_id === targetEntityId
    );
    if (!targetSnapshot) {
      logger.warn('Target snapshot missing — cannot revert target properties', {
        targetEntityId,
        operation: 'undoMerge',
      });
      return;
    }

    const currentResult = await this.entityService.getEntity(targetEntityId);
    if (!currentResult.success || !currentResult.data) {
      throw new DatabaseError(
        `Failed to load merge target ${targetEntityId} before reverting properties`,
        {
          targetEntityId,
          operation: 'undoMerge',
          error: currentResult.error,
        }
      );
    }

    const properties = buildRevertPropertyPatch(
      asPropertyBag(currentResult.data.properties),
      asPropertyBag(targetSnapshot.snapshot_data)
    );
    const updateResult = await this.entityService.updateEntity({
      id: targetEntityId,
      data: { properties },
      userId,
    });
    if (!updateResult.success) {
      logger.error('Failed to revert target properties from snapshot', {
        targetEntityId,
        snapshotId: targetSnapshot.id,
        operation: 'undoMerge',
        error: updateResult.error,
      });
      throw new DatabaseError(
        `Failed to revert target ${targetEntityId} properties from snapshot`,
        {
          targetEntityId,
          snapshotId: targetSnapshot.id,
          operation: 'undoMerge',
          error: updateResult.error,
        }
      );
    }
  }

  /**
   * Restore relationships from snapshot
   */
  async restoreSnapshotRelationships(
    snapshot: ContactSnapshot,
    userId: string
  ): Promise<void> {
    if (!snapshot.snapshot_relationships) return;

    for (const [relationType, relations] of Object.entries(
      snapshot.snapshot_relationships
    )) {
      for (const relation of relations as SnapshotRelation[]) {
        try {
          await this.relationshipService.createRelation({
            from: relation.from_entity_id,
            to: relation.to_entity_id,
            type: relation.relation_type,
            properties: relation.properties,
            userId,
          });
        } catch (error) {
          logger.warn('Failed to restore relationship during undo', {
            entityId: snapshot.entity_id,
            relationType,
            relation,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
    }
  }

  /**
   * Restore entities from snapshots
   */
  async restoreEntitiesFromSnapshots(
    sourceEntityIds: string[],
    snapshots: ContactSnapshot[],
    userId: string,
    mergeHistoryId: string
  ): Promise<Entity[]> {
    const restoredEntities: Entity[] = [];

    for (const sourceEntityId of sourceEntityIds) {
      const snapshot = snapshots.find((s) => s.entity_id === sourceEntityId);
      if (!snapshot) {
        logger.warn('Snapshot not found for source entity', {
          sourceEntityId,
          mergeHistoryId,
          operation: 'undoMerge',
        });
        continue;
      }

      const restoredEntity = await this.restoreEntityFromSnapshot(
        snapshot,
        userId
      );
      restoredEntities.push(restoredEntity);

      await this.restoreSnapshotRelationships(snapshot, userId);
    }

    return restoredEntities;
  }
}
