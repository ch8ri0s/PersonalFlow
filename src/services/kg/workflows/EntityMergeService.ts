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
import {
  persistMergedSurvivorship,
  pinReassignedSourceConflicts,
} from './merge/mergeSurvivorshipTap';
import { executeUndoMerge } from './merge/executeUndoMerge';
import { MergeValidationService } from './merge/MergeValidationService';
import { MergeSnapshotService } from './merge/MergeSnapshotService';
import { MergeHistoryService } from './merge/MergeHistoryService';
import { MergeOperationsService } from './merge/MergeOperationsService';
import { findMergeCandidates } from './merge/findMergeCandidates';
import type {
  MergeWithFieldSelectionsRequest,
  MergeWithFieldSelectionsResponse,
} from '../../../types/merge';
import { buildSelectionUpdateData } from './merge/mergeFieldSelectionProperties';
import { deleteMergedDuplicates } from './merge/deleteMergedDuplicates';
import { rehomeDuplicates } from './merge/carryOverAttributeValues';
import { readSensitivity } from './merge/carrySensitivity';
import type { GraphChangePort } from '../graphChange/GraphChangePort';
import { rekeyContacts } from './deduplication/blocking/rekeyContacts';
import type {
  EntityServiceLike,
  RelationshipServiceLike,
  EntityMergeOptions,
  EntityMergeResult,
  EntityMergeServiceDependencies,
  DeduplicationServiceLike,
  BlockingKeyRekeyer,
} from './EntityMergeService.types';

// Re-export types for backward compatibility
export type * from './EntityMergeService.types';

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
  private readonly graphChangePort?: GraphChangePort;
  private readonly blockingKeyService?: BlockingKeyRekeyer;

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
    this.graphChangePort = dependencies.graphChangePort;
    this.blockingKeyService = dependencies.blockingKeyService;

    // Initialize helper services
    this.validationService = new MergeValidationService(
      this.entityService,
      this.mergeHistoryRepo
    );
    this.snapshotService = new MergeSnapshotService(
      this.entityService,
      this.relationshipService,
      this.snapshotRepo,
      (entityId) => readSensitivity(db, entityId)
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

          // Re-home the losers' interactions (and copy custom values, ADR-0047)
          // BEFORE snapshotting so each loser snapshot records the moved rows.
          const movedInteractionIds = rehomeDuplicates(
            this.db as IDatabaseAccess,
            duplicates.map((duplicate) => duplicate.id),
            primary_entity_id,
            mergeHistoryId
          );

          // Create pre-merge snapshots
          await this.snapshotService.createMergeSnapshots(
            primary,
            duplicates,
            mergeHistoryId,
            movedInteractionIds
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

          persistMergedSurvivorship({
            db: this.db as IDatabaseAccess,
            fieldProvenanceRepo: this.fieldProvenanceRepo,
            entityId: primary_entity_id,
            originalProperties: primary.properties ?? {},
            mergedProperties: updateResult.data.properties ?? mergedProperties,
            entities: [primary, ...duplicates],
          });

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
          const deleteResults = await deleteMergedDuplicates({
            db: this.db as IDatabaseAccess,
            entityService: this.entityService,
            duplicates,
            primaryId: primary_entity_id,
          });
          pinReassignedSourceConflicts(
            this.db as IDatabaseAccess,
            primary_entity_id,
            updateResult.data.properties ?? mergedProperties
          );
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
    if (result.success) {
      tapMergeEntities(this.db, options);
      this.rekeyAfterCommit(
        [options.primary_entity_id, ...options.duplicate_entity_ids],
        'mergeEntities'
      );
    }
    return result;
  }

  /** Find entities that are candidates for merging */
  async findMergeCandidates(
    entityId: string,
    threshold: number = 0.8
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () =>
        findMergeCandidates(
          {
            entityService: this.entityService,
            deduplicationService: this.deduplicationService,
          },
          entityId,
          threshold
        ),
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
    const result = await safeExecute(
      async () =>
        this.transactionManager.withTransaction(() =>
          executeUndoMerge({
            db: this.db as IDatabaseAccess,
            validationService: this.validationService,
            snapshotService: this.snapshotService,
            entityService: this.entityService,
            relationshipService: this.relationshipService,
            mergeHistoryRepo: this.mergeHistoryRepo,
            mergeHistoryId,
            userId,
            reason,
            graphChangePort: this.graphChangePort,
          })
        ),
      { service: this.serviceName, operation: 'undoMerge' }
    );
    // DW-301: `deleted_entity_id` is the survivor (legacy field name).
    if (result.success && result.data) {
      this.rekeyAfterCommit(
        [
          result.data.deleted_entity_id,
          ...result.data.restored_entities.map((entity) => entity.id),
        ],
        'undoMerge'
      );
    }
    return result;
  }

  /**
   * DW-301: re-key the survivor from its merged stored state and drop the
   * key rows of losers that are no longer current (or re-key restored ones
   * after an undo). Runs only after the merge transaction committed;
   * best-effort — `rekeyContacts` logs and never throws.
   */
  private rekeyAfterCommit(entityIds: string[], operation: string): void {
    if (!this.blockingKeyService) return;
    rekeyContacts(
      this.blockingKeyService,
      entityIds,
      `EntityMergeService.${operation}`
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
          const { fieldUpdateData, updateData } =
            await buildSelectionUpdateData({
              filled: this.operationsService.mergeProperties(
                representative,
                duplicates,
                'properties'
              ),
              selections: field_selections,
              entityIds: [representative_entity_id, ...duplicate_entity_ids],
              entityService: this.entityService,
              relationshipService: this.relationshipService,
            });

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

          // Same ordering as mergeEntities: re-home interactions first so
          // the loser snapshots can record the moved row ids.
          const movedInteractionIds = rehomeDuplicates(
            this.db as IDatabaseAccess,
            duplicates.map((duplicate) => duplicate.id),
            representative_entity_id,
            mergeHistoryId
          );

          await this.snapshotService.createMergeSnapshots(
            representative,
            duplicates,
            mergeHistoryId,
            movedInteractionIds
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

          persistMergedSurvivorship({
            db: this.db as IDatabaseAccess,
            fieldProvenanceRepo: this.fieldProvenanceRepo,
            entityId: representative_entity_id,
            originalProperties: representative.properties ?? {},
            mergedProperties: updateResult.data.properties ?? updateData,
            entities: [representative, ...duplicates],
          });

          const relationResult =
            await this.operationsService.mergeRelationsSelectively(
              representative_entity_id,
              duplicate_entity_ids,
              field_selections.selected_email_ids,
              field_selections.selected_phone_ids,
              field_selections.selected_meeting_ids ?? []
            );
          const deletedRelationCount = relationResult.data?.deleted_count || 0;
          const { deleted } = await deleteMergedDuplicates({
            db: this.db as IDatabaseAccess,
            entityService: this.entityService,
            duplicates,
            primaryId: representative_entity_id,
          });
          pinReassignedSourceConflicts(
            this.db as IDatabaseAccess,
            representative_entity_id,
            updateResult.data.properties ?? updateData
          );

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
    if (result.success) {
      tapMergeWithFieldSelections(this.db, request);
      this.rekeyAfterCommit(
        [request.representative_entity_id, ...request.duplicate_entity_ids],
        'mergeWithFieldSelections'
      );
    }

    return result;
  }
}
