// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Merge Service
 * Handles entity merging operations with different strategies and relation management
 */

import { randomUUID } from 'node:crypto';
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity } from '../EntityService.types';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../utils/errors';
import {
  MergeHistoryRepository,
  type MergeHistory,
} from '../../../repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../../repositories/FieldProvenanceRepository';
import {
  tapMergeEntities,
  tapMergeWithFieldSelections,
} from './merge/mergeAggregationRuleTap';
import { writeProvenanceFromMerge } from './merge/mergeProvenanceHelpers';
import { pinChangedMergeFields } from './merge/mergeSurvivorshipTap';
import { MergeValidationService } from './merge/MergeValidationService';
import { MergeSnapshotService } from './merge/MergeSnapshotService';
import { MergeHistoryService } from './merge/MergeHistoryService';
import { MergeOperationsService } from './merge/MergeOperationsService';
import type {
  MergeWithFieldSelectionsRequest,
  MergeWithFieldSelectionsResponse,
} from '../../../types/merge';
import {
  buildFieldUpdateData,
  overlayFieldSelections,
} from './merge/mergeFieldSelectionProperties';
import type {
  EntityServiceLike,
  RelationshipServiceLike,
  EntityMergeOptions,
  EntityMergeResult,
  EntityMergeServiceDependencies,
  DeduplicationServiceLike,
} from './EntityMergeService.types';

// Re-export types for backward compatibility
export type {
  EntityServiceLike,
  RelationshipServiceLike,
  EntityMergeOptions,
  EntityMergeResult,
  EntityMergeServiceDependencies,
} from './EntityMergeService.types';

export class EntityMergeService extends BaseService {
  private readonly entityService: EntityServiceLike;
  private readonly relationshipService: RelationshipServiceLike;
  private readonly deduplicationService: DeduplicationServiceLike;
  private readonly transactionManager: TransactionManager;
  private readonly mergeHistoryRepo: MergeHistoryRepository;
  private readonly snapshotRepo: ContactSnapshotRepository;
  private readonly fieldProvenanceRepo: FieldProvenanceRepository;
  private readonly validationService: MergeValidationService;
  private readonly snapshotService: MergeSnapshotService;
  private readonly historyService: MergeHistoryService;
  private readonly operationsService: MergeOperationsService;

  constructor(
    db: IDatabaseAccess,
    dependencies: EntityMergeServiceDependencies
  ) {
    super('EntityMergeService', db as any);
    this.entityService = dependencies.entityService;
    this.relationshipService = dependencies.relationshipService;
    this.deduplicationService = dependencies.deduplicationService;
    this.transactionManager = dependencies.transactionManager;
    this.mergeHistoryRepo = dependencies.mergeHistoryRepo;
    this.snapshotRepo = dependencies.snapshotRepo;
    this.fieldProvenanceRepo = dependencies.fieldProvenanceRepo;

    // Initialize helper services
    this.validationService = new MergeValidationService(
      this.entityService,
      this.mergeHistoryRepo
    );
    this.snapshotService = new MergeSnapshotService(
      this.entityService,
      this.relationshipService,
      this.snapshotRepo
    );
    this.historyService = new MergeHistoryService(
      this.mergeHistoryRepo,
      this.snapshotRepo,
      this.entityService
    );
    this.operationsService = new MergeOperationsService(
      this.relationshipService
    );
  }

  protected async initializeService(): Promise<void> {
    logger.info('EntityMergeService initialized');
  }

  /**
   * Transfer relations from duplicates to primary entity
   */
  private async transferRelationsToPrimary(
    duplicates: Entity[],
    primary_entity_id: string,
    user_id?: string
  ): Promise<number> {
    let transferred_relations = 0;

    for (const duplicate of duplicates) {
      const relationTransferCount =
        await this.operationsService.transferEntityRelations(
          duplicate.id,
          primary_entity_id,
          user_id
        );
      transferred_relations += relationTransferCount;
    }

    return transferred_relations;
  }

  /**
   * Delete duplicate entities after merge
   */
  private async deleteDuplicateEntities(
    duplicates: Entity[]
  ): Promise<{ deleted: string[]; warnings: string[] }> {
    const deleted: string[] = [];
    const warnings: string[] = [];

    for (const duplicate of duplicates) {
      const deleteResult = await this.entityService.deleteEntity(duplicate.id);
      // Throw so the merge rolls back instead of committing a live "duplicate"
      if (!deleteResult.success) {
        throw new DatabaseError(
          `Failed to delete duplicate ${duplicate.id} during merge`,
          { duplicateEntityId: duplicate.id, error: deleteResult.error }
        );
      }
      deleted.push(duplicate.id);
    }

    return { deleted, warnings };
  }

  /**
   * Merge multiple entities into a primary entity
   */
  async mergeEntities(
    options: EntityMergeOptions
  ): Promise<ServiceResult<EntityMergeResult>> {
    const result = await safeExecute(
      async () => {
        return await this.transactionManager.withTransaction(async (_tx) => {
          const {
            primary_entity_id,
            duplicate_entity_ids,
            merge_strategy,
            merge_relations = true,
            custom_properties,
            user_id,
          } = options;

          // Fetch and validate entities
          const { primary, duplicates } =
            await this.validationService.fetchAndValidateEntities(
              primary_entity_id,
              duplicate_entity_ids
            );

          // Create merge history ID for linking snapshots
          const mergeHistoryId = randomUUID();

          // Create merge history record FIRST so the FK target
          // (merge_history.id) exists before snapshot rows reference it.
          // SQLite enforces FK on INSERT, so creating snapshots first
          // would silently fail and break undo.
          const historyResult =
            await this.historyService.createMergeHistoryRecord({
              mergeHistoryId,
              primary,
              primary_entity_id,
              duplicate_entity_ids,
              custom_properties,
              merge_relations,
              merge_strategy,
              user_id,
            });

          // Create pre-merge snapshots
          await this.snapshotService.createMergeSnapshots(
            primary,
            duplicates,
            mergeHistoryId
          );

          // Merge properties based on strategy
          const mergedProperties = this.operationsService.mergeProperties(
            primary,
            duplicates,
            merge_strategy,
            custom_properties
          );

          // Update primary entity with merged properties
          const updateResult = await this.entityService.updateEntity({
            id: primary_entity_id,
            data: mergedProperties,
            userId: user_id,
          });

          if (!updateResult.data) {
            throw new DatabaseError(
              'Failed to update primary entity with merged properties',
              {
                primaryEntityId: primary_entity_id,
                duplicateEntityIds: duplicate_entity_ids,
                operation: 'mergeEntities',
                error: updateResult.error,
              }
            );
          }

          // Pin merge-decided values BEFORE provenance so the read overlay
          // cannot resurrect the survivor's pre-merge source-record payload.
          pinChangedMergeFields(
            this.db as IDatabaseAccess,
            primary_entity_id,
            primary.properties ?? {},
            updateResult.data.properties ?? mergedProperties
          );

          // Persist field provenance in same transaction (throws → rolls back).
          // Story 52.5 Phase B: passing `db` lets the helper delegate to the
          // survivorship engine when the primary entity has raw source
          // records; otherwise it keeps the pre-52.5 GoldenRecordBuilder path
          // unchanged (see mergeProvenanceHelpers.ts).
          writeProvenanceFromMerge(
            this.fieldProvenanceRepo,
            primary_entity_id,
            [primary, ...duplicates],
            {
              db: this.db as IDatabaseAccess,
              existingProperties: updateResult.data.properties ?? {},
            }
          );

          const result: EntityMergeResult = {
            merged_entity: updateResult.data,
            merged_count: duplicates.length,
            transferred_relations: 0,
            deleted_entities: [],
            warnings: [],
          };

          // Transfer relations from duplicates to primary
          if (merge_relations) {
            result.transferred_relations =
              await this.transferRelationsToPrimary(
                duplicates,
                primary_entity_id,
                user_id
              );
          }

          // Soft delete duplicate entities
          const deleteResults = await this.deleteDuplicateEntities(duplicates);
          result.deleted_entities = deleteResults.deleted;
          result.warnings.push(...deleteResults.warnings);

          // Propagate merge_history_id and warnings from the record created
          // earlier (before snapshots, see comment above).
          if (historyResult.merge_history_id) {
            result.merge_history_id = historyResult.merge_history_id;
          }
          if (historyResult.warning) {
            result.warnings.push(historyResult.warning);
          }

          return result;
        });
      },
      {
        service: this.serviceName,
        operation: 'mergeEntities',
      }
    );

    // Story 52.2 Phase B tap: never mutates `result` (see mergeAggregationRuleTap.ts).
    if (result.success) tapMergeEntities(this.db, options);
    return result;
  }

  /** Find entities that are candidates for merging */
  async findMergeCandidates(
    entityId: string,
    threshold: number = 0.8
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const entityResult = await this.entityService.getEntity(entityId);
        if (!entityResult.data) {
          throw new ValidationError(`Entity ${entityId} not found`, {
            entityId,
            operation: 'findMergeCandidates',
          });
        }

        const entity = entityResult.data;

        // DeduplicationService only compares against the candidate pool it's
        // given — load same-type entities so there's something to compare to.
        const poolResult = await this.entityService.getEntitiesByType(
          entity.type
        );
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

        const flatResult = await this.deduplicationService.findDuplicatesFlat(
          entity,
          { threshold, candidates }
        );

        if (!flatResult.success) {
          throw new DatabaseError(
            `Failed to find duplicates: ${flatResult.error}`,
            {
              entityId,
              entityType: entity.type,
              operation: 'findMergeCandidates',
              error: flatResult.error,
            }
          );
        }

        return (flatResult.data || []).filter((e: Entity) => e.id !== entityId);
      },
      { service: this.serviceName, operation: 'findMergeCandidates' }
    );
  }

  /** Preview merge result without executing */
  async previewMerge(options: EntityMergeOptions): Promise<
    ServiceResult<{
      merged_properties: Record<string, unknown>;
      relation_count: number;
    }>
  > {
    return safeExecute(
      async () => {
        const {
          primary_entity_id,
          duplicate_entity_ids,
          merge_strategy,
          custom_properties,
        } = options;

        const primaryResult =
          await this.entityService.getEntity(primary_entity_id);
        if (!primaryResult.data) {
          throw new ValidationError(
            `Primary entity ${primary_entity_id} not found`,
            { primaryEntityId: primary_entity_id, operation: 'previewMerge' }
          );
        }

        const primary = primaryResult.data;
        const duplicates: Entity[] = [];
        for (const id of duplicate_entity_ids) {
          const dupResult = await this.entityService.getEntity(id);
          if (dupResult.data) duplicates.push(dupResult.data);
        }

        const merged_properties = this.operationsService.mergeProperties(
          primary,
          duplicates,
          merge_strategy,
          custom_properties
        );

        let relation_count = 0;
        for (const duplicate of duplicates) {
          const relationsResult =
            await this.relationshipService.getEntityRelations(
              duplicate.id,
              'both'
            );
          if (relationsResult.data)
            relation_count += relationsResult.data.length;
        }

        return { merged_properties, relation_count };
      },
      { service: this.serviceName, operation: 'previewMerge' }
    );
  }

  /** Undo a merge operation and restore original entities */
  async undoMerge(
    mergeHistoryId: string,
    userId: string,
    reason?: string
  ): Promise<
    ServiceResult<{ restored_entities: Entity[]; deleted_entity_id: string }>
  > {
    return safeExecute(
      async () => {
        return await this.transactionManager.withTransaction(async (_tx) => {
          const mergeHistory =
            await this.validationService.validateMergeHistoryForUndo(
              mergeHistoryId
            );
          const snapshots =
            await this.snapshotService.loadUndoSnapshots(mergeHistoryId);
          // Step 1: restore the source entities (the duplicates that were
          // soft-deleted by the merge). After this they're current again
          // with their original IDs and (cascade-restored) relations.
          const restoredEntities =
            await this.snapshotService.restoreEntitiesFromSnapshots(
              mergeHistory.source_entity_ids,
              snapshots,
              userId,
              mergeHistoryId
            );

          // Step 2: revert the target's properties to its pre-merge
          // snapshot. The merge mutated the target to incorporate field
          // selections from the duplicates; undo rolls those mutations
          // back so the target is exactly as it was pre-merge.
          //
          // The target is NOT soft-deleted (the prior implementation did
          // soft-delete it as a workaround for createEntity-based
          // restoration producing clones with new IDs). Net effect of
          // undo is now: pre-merge entity count restored, source IDs
          // preserved, target identity preserved.
          await this.snapshotService.revertTargetPropertiesFromSnapshot(
            mergeHistory.target_entity_id,
            snapshots,
            userId
          );

          await this.mergeHistoryRepo.markAsUndone(
            mergeHistoryId,
            userId,
            reason
          );
          return {
            restored_entities: restoredEntities,
            // deleted_entity_id retains the API field name for backward
            // compatibility with callers (notification UI etc.) that key
            // off it. Semantically it's now the "merge target" whose
            // properties were reverted, NOT a deleted entity.
            deleted_entity_id: mergeHistory.target_entity_id,
          };
        });
      },
      { service: this.serviceName, operation: 'undoMerge' }
    );
  }

  /**
   * Check if a merge can be undone
   */
  async canUndoMerge(mergeHistoryId: string): Promise<
    ServiceResult<{
      can_undo: boolean;
      reason?: string;
      expires_at?: string;
      has_modifications?: boolean;
    }>
  > {
    return safeExecute(
      async () => this.historyService.canUndoMerge(mergeHistoryId),
      { service: this.serviceName, operation: 'canUndoMerge' }
    );
  }

  /**
   * Get merge history with optional filtering and pagination
   */
  async getMergeHistory(options?: {
    entityId?: string;
    limit?: number;
    offset?: number;
  }): Promise<
    ServiceResult<{
      history: MergeHistory[];
      total_count: number;
      has_more: boolean;
    }>
  > {
    return safeExecute(
      async () => this.historyService.getMergeHistory(options),
      { service: this.serviceName, operation: 'getMergeHistory' }
    );
  }

  /**
   * Get recent merge operations (not undone)
   */
  async getRecentMerges(
    limit: number = 10
  ): Promise<ServiceResult<MergeHistory[]>> {
    return safeExecute(async () => this.historyService.getRecentMerges(limit), {
      service: this.serviceName,
      operation: 'getRecentMerges',
    });
  }

  /** Merge contacts with explicit field selections (N-way merge) */
  async mergeWithFieldSelections(
    request: MergeWithFieldSelectionsRequest
  ): Promise<ServiceResult<MergeWithFieldSelectionsResponse>> {
    const result = await safeExecute(
      async () => {
        return await this.transactionManager.withTransaction(async (_tx) => {
          const {
            representative_entity_id,
            duplicate_entity_ids,
            field_selections,
          } = request;

          const { primary: representative, duplicates } =
            await this.validationService.fetchAndValidateEntities(
              representative_entity_id,
              duplicate_entity_ids
            );

          const mergeHistoryId = randomUUID();

          // History stores explicit picks; the entity also gets filled
          // duplicate-only scalars the N-way UI cannot select.
          const fieldUpdateData = buildFieldUpdateData(field_selections);
          const updateData = overlayFieldSelections(
            this.operationsService.mergeProperties(
              representative,
              duplicates,
              'properties'
            ),
            fieldUpdateData
          );

          // Create merge history record FIRST so the FK target
          // (merge_history.id) exists before snapshot rows reference it.
          // SQLite enforces FK on INSERT, so creating snapshots first
          // would silently fail and break undo.
          await this.historyService.createMergeHistoryRecord({
            mergeHistoryId,
            primary: representative,
            primary_entity_id: representative_entity_id,
            duplicate_entity_ids,
            custom_properties: fieldUpdateData,
            merge_relations: true,
            merge_strategy: 'manual',
          });

          await this.snapshotService.createMergeSnapshots(
            representative,
            duplicates,
            mergeHistoryId
          );

          const updateResult = await this.entityService.updateEntity({
            id: representative_entity_id,
            data: updateData,
          });
          if (!updateResult.data) {
            throw new DatabaseError('Failed to update representative entity', {
              representative_entity_id,
            });
          }

          pinChangedMergeFields(
            this.db as IDatabaseAccess,
            representative_entity_id,
            representative.properties ?? {},
            updateResult.data.properties ?? updateData
          );
          writeProvenanceFromMerge(
            this.fieldProvenanceRepo,
            representative_entity_id,
            [representative, ...duplicates],
            {
              db: this.db as IDatabaseAccess,
              existingProperties: updateResult.data.properties ?? updateData,
            }
          );

          const relationResult =
            await this.operationsService.mergeRelationsSelectively(
              representative_entity_id,
              duplicate_entity_ids,
              field_selections.selected_email_ids,
              field_selections.selected_phone_ids,
              field_selections.selected_meeting_ids ?? []
            );
          const deletedRelationCount = relationResult.data?.deleted_count || 0;
          const { deleted } = await this.deleteDuplicateEntities(duplicates);

          logger.info('Merge with field selections completed', {
            representative_entity_id,
            deletedEntityCount: deleted.length,
            mergeHistoryId,
          });
          return {
            success: true,
            merged_entity_id: representative_entity_id,
            merge_history_id: mergeHistoryId,
            deleted_entity_count: deleted.length,
            deleted_relation_count: deletedRelationCount,
          };
        });
      },
      { service: this.serviceName, operation: 'mergeWithFieldSelections' }
    );

    // Story 52.2 Phase B tap (see mergeAggregationRuleTap.ts).
    if (result.success) tapMergeWithFieldSelections(this.db, request);

    return result;
  }
}
