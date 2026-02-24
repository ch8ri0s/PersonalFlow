// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Snapshot Service
 * Handles snapshot creation and restoration for merge operations
 */

import { logger } from '../../../../utils/logger';
import { DatabaseError } from '../../../../utils/errors';
import type { Entity } from '../../EntityService.types';
import type { ContactSnapshot } from '../../../../repositories/ContactSnapshotRepository';
import { ContactSnapshotRepository } from '../../../../repositories/ContactSnapshotRepository';

export class MergeSnapshotService {
  constructor(
    private entityService: any,
    private relationshipService: any,
    private snapshotRepo: ContactSnapshotRepository
  ) {}

  /**
   * Create snapshots for entities before merge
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
        const snapshot = await this.snapshotRepo.create({
          id: `snap_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          entity_id: duplicate.id,
          entity_type: duplicate.type as 'Contact' | 'Company',
          snapshot_data: duplicate.properties || {},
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
      const primarySnapshot = await this.snapshotRepo.create({
        id: `snap_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        entity_id: primary.id,
        entity_type: primary.type as 'Contact' | 'Company',
        snapshot_data: primary.properties || {},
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
      for (const relation of relations as any[]) {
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
