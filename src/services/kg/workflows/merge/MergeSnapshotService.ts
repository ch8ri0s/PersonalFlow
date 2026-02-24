/**
 * Merge Snapshot Service
 * Handles snapshot creation and restoration for merge operations
 */

import { logger } from '../../../../utils/logger';
import { DatabaseError } from '../../../../utils/errors';
import type { Entity } from '../../EntityService.types';
import type { ContactSnapshot } from '../../../../repositories/ContactSnapshotRepository';
import { ContactSnapshotRepository } from '../../../../repositories/ContactSnapshotRepository';
import type { ServiceResult } from '../../../../types/services';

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

/** Minimal interface for entity creation during restore */
interface EntityServiceLike {
  createEntity(params: {
    type: string;
    properties: Record<string, unknown>;
    userId: string;
  }): Promise<ServiceResult<Entity>>;
}

/** Minimal interface for relationship operations during snapshot/restore */
interface RelationshipServiceLike {
  getEntityRelations(
    entityId: string
  ): Promise<ServiceResult<SnapshotRelation[]>>;
  createRelation(params: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, unknown>;
    userId: string;
  }): Promise<ServiceResult<unknown>>;
}

export class MergeSnapshotService {
  constructor(
    private entityService: EntityServiceLike,
    private relationshipService: RelationshipServiceLike,
    private snapshotRepo: ContactSnapshotRepository
  ) {}

  /**
   * Create snapshots for entities before merge, including relationships.
   * Relationships are grouped by relation_type for structured restoration.
   */
  async createMergeSnapshots(
    primary: Entity,
    duplicates: Entity[],
    mergeHistoryId: string
  ): Promise<string[]> {
    const snapshotIds: string[] = [];

    // Create snapshots for duplicate entities
    for (const duplicate of duplicates) {
      try {
        const relationships = await this.fetchGroupedRelationships(
          duplicate.id
        );
        const snapshot = await this.snapshotRepo.create({
          id: `snap_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`,
          entity_id: duplicate.id,
          entity_type: duplicate.type as 'Contact' | 'Company',
          snapshot_data: duplicate.properties || {},
          snapshot_relationships: relationships,
          snapshot_reason: 'pre_merge',
          merge_history_id: mergeHistoryId,
          expires_at: null,
        });
        snapshotIds.push(snapshot.id);
      } catch (error) {
        logger.warn('Failed to create snapshot for duplicate entity', {
          entityId: duplicate.id,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // Create snapshot for primary entity
    try {
      const relationships = await this.fetchGroupedRelationships(primary.id);
      const primarySnapshot = await this.snapshotRepo.create({
        id: `snap_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`,
        entity_id: primary.id,
        entity_type: primary.type as 'Contact' | 'Company',
        snapshot_data: primary.properties || {},
        snapshot_relationships: relationships,
        snapshot_reason: 'pre_merge',
        merge_history_id: mergeHistoryId,
        expires_at: null,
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
   * Fetch relationships for an entity, grouped by relation_type.
   * Returns an empty object if relationships cannot be fetched.
   */
  private async fetchGroupedRelationships(
    entityId: string
  ): Promise<Record<string, SnapshotRelation[]>> {
    try {
      const result = await this.relationshipService.getEntityRelations(
        entityId
      );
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
   * Restore entity from snapshot
   */
  async restoreEntityFromSnapshot(
    snapshot: ContactSnapshot,
    userId: string
  ): Promise<Entity> {
    const restoreResult = await this.entityService.createEntity({
      type: snapshot.entity_type,
      properties: snapshot.snapshot_data,
      userId,
    });

    if (!restoreResult.data) {
      logger.error('Failed to restore entity from snapshot', {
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

    return restoreResult.data;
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
