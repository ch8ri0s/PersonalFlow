// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Merge Service
 * Handles entity merging operations with different strategies and relation management
 */

import { randomUUID } from 'node:crypto';
import { BaseService } from '../../BaseService';
import type { ServiceResult, DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity } from '../EntityService.types';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../utils/errors';
import { MergeHistoryRepository, type MergeHistory } from '../../../repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../repositories/ContactSnapshotRepository';
import { MergeValidationService } from './merge/MergeValidationService';
import { MergeSnapshotService } from './merge/MergeSnapshotService';
import { MergeHistoryService } from './merge/MergeHistoryService';
import { MergeOperationsService } from './merge/MergeOperationsService';
import type {
  MergeWithFieldSelectionsRequest,
  MergeWithFieldSelectionsResponse,
} from '../../../types/merge';

/** Minimal interface for EntityService dependency (avoids circular imports) */
export interface EntityServiceLike {
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  updateEntity(
    idOrOptions: string | { id: string; data: Record<string, unknown>; userId?: string },
    updates?: Record<string, any>
  ): Promise<ServiceResult<Entity>>;
  deleteEntity(id: string, userId?: string): Promise<ServiceResult<{ deleted: boolean; entityId: string }>>;
}

/** Minimal interface for RelationshipService dependency */
export interface RelationshipServiceLike {
  getEntityRelations(entityId: string, options?: any): Promise<ServiceResult<any[]>>;
}

/** Minimal interface for SearchService dependency */
export interface SearchServiceLike {
  findDuplicates(options: { entity_type: any; properties: Record<string, any>; similarity_threshold?: number; max_results?: number }): Promise<ServiceResult<any[]>>;
}

// Entity merge types
export interface EntityMergeOptions {
  primary_entity_id: string;
  duplicate_entity_ids: string[];
  merge_strategy: 'properties' | 'confidence' | 'manual';
  merge_relations?: boolean;
  custom_properties?: Record<string, unknown>;
  user_id?: string;
}

export interface EntityMergeResult {
  merged_entity: Entity;
  merged_count: number;
  transferred_relations: number;
  deleted_entities: string[];
  warnings: string[];
  merge_history_id?: string; // Added for audit trail
}

/** Dependencies for EntityMergeService */
export interface EntityMergeServiceDependencies {
  entityService: EntityServiceLike;
  relationshipService: RelationshipServiceLike;
  searchService: SearchServiceLike;
  transactionManager: TransactionManager;
  mergeHistoryRepo: MergeHistoryRepository;
  snapshotRepo: ContactSnapshotRepository;
}

export class EntityMergeService extends BaseService {
  private entityService: EntityServiceLike;
  private relationshipService: RelationshipServiceLike;
  private searchService: SearchServiceLike;
  private transactionManager: TransactionManager;
  private mergeHistoryRepo: MergeHistoryRepository;
  private snapshotRepo: ContactSnapshotRepository;
  private validationService: MergeValidationService;
  private snapshotService: MergeSnapshotService;
  private historyService: MergeHistoryService;
  private operationsService: MergeOperationsService;

  constructor(
    db: DatabaseService,
    dependencies: EntityMergeServiceDependencies
  ) {
    super('EntityMergeService', db);
    this.entityService = dependencies.entityService;
    this.relationshipService = dependencies.relationshipService;
    this.searchService = dependencies.searchService;
    this.transactionManager = dependencies.transactionManager;
    this.mergeHistoryRepo = dependencies.mergeHistoryRepo;
    this.snapshotRepo = dependencies.snapshotRepo;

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
    this.historyService = new MergeHistoryService(this.mergeHistoryRepo, this.snapshotRepo, this.entityService);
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
      if (deleteResult.success) {
        deleted.push(duplicate.id);
      } else {
        warnings.push(
          `Failed to delete entity ${duplicate.id}: ${deleteResult.error}`
        );
      }
    }

    return { deleted, warnings };
  }

  /**
   * Merge multiple entities into a primary entity
   */
  async mergeEntities(
    options: EntityMergeOptions
  ): Promise<ServiceResult<EntityMergeResult>> {
    return safeExecute(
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
            logger.error(
              'Failed to update primary entity with merged properties',
              {
                primaryEntityId: primary_entity_id,
                duplicateEntityIds: duplicate_entity_ids,
                operation: 'mergeEntities',
                error: updateResult.error,
              }
            );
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

          // Create merge history record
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
  }

  /**
   * Find entities that are candidates for merging
   */
  async findMergeCandidates(
    entityId: string,
    threshold: number = 0.8
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const entityResult = await this.entityService.getEntity(entityId);
        if (!entityResult.data) {
          logger.error('Entity not found when searching for merge candidates', {
            entityId,
            operation: 'findMergeCandidates',
          });
          throw new ValidationError(`Entity ${entityId} not found`, {
            entityId,
            operation: 'findMergeCandidates',
          });
        }

        const entity = entityResult.data;

        // Use search service to find potential duplicates
        const duplicatesResult = await this.searchService.findDuplicates({
          entity_type: entity.type,
          properties: entity.properties ?? {},
          similarity_threshold: threshold,
          max_results: 10,
        });

        if (!duplicatesResult.success) {
          logger.error(
            'Failed to find duplicates when searching for merge candidates',
            {
              entityId,
              entityType: entity.type,
              threshold,
              operation: 'findMergeCandidates',
              error: duplicatesResult.error,
            }
          );
          throw new DatabaseError(
            `Failed to find duplicates: ${duplicatesResult.error}`,
            {
              entityId,
              entityType: entity.type,
              operation: 'findMergeCandidates',
              error: duplicatesResult.error,
            }
          );
        }

        // Extract entities from search results and filter out the original entity
        return (duplicatesResult.data || [])
          .map((result: { entity: Entity }) => result.entity)
          .filter((e: Entity) => e.id !== entityId);
      },
      {
        service: this.serviceName,
        operation: 'findMergeCandidates',
      }
    );
  }

  /**
   * Preview merge result without executing
   */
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

        // Get all entities
        const primaryResult =
          await this.entityService.getEntity(primary_entity_id);
        if (!primaryResult.data) {
          logger.error('Primary entity not found during merge preview', {
            primaryEntityId: primary_entity_id,
            operation: 'previewMerge',
          });
          throw new ValidationError(
            `Primary entity ${primary_entity_id} not found`,
            {
              primaryEntityId: primary_entity_id,
              operation: 'previewMerge',
            }
          );
        }

        const primary = primaryResult.data;
        const duplicates: Entity[] = [];

        for (const id of duplicate_entity_ids) {
          const duplicateResult = await this.entityService.getEntity(id);
          if (duplicateResult.data) {
            duplicates.push(duplicateResult.data);
          }
        }

        // Preview merged properties
        const merged_properties = this.operationsService.mergeProperties(
          primary,
          duplicates,
          merge_strategy,
          custom_properties
        );

        // Count relations that would be transferred
        let relation_count = 0;
        for (const duplicate of duplicates) {
          const relationsResult =
            await this.relationshipService.getEntityRelations(
              duplicate.id,
              'both'
            );

          if (relationsResult.data) {
            relation_count += relationsResult.data.length;
          }
        }

        return {
          merged_properties,
          relation_count,
        };
      },
      {
        service: this.serviceName,
        operation: 'previewMerge',
      }
    );
  }

  /**
   * Undo a merge operation and restore original entities
   */
  async undoMerge(
    mergeHistoryId: string,
    userId: string,
    reason?: string
  ): Promise<
    ServiceResult<{
      restored_entities: Entity[];
      deleted_entity_id: string;
    }>
  > {
    return safeExecute(
      async () => {
        return await this.transactionManager.withTransaction(async (_tx) => {
          // Validate merge history
          const mergeHistory =
            await this.validationService.validateMergeHistoryForUndo(
              mergeHistoryId
            );

          // Load snapshots
          const snapshots =
            await this.snapshotService.loadUndoSnapshots(mergeHistoryId);

          // Restore entities from snapshots
          const restoredEntities =
            await this.snapshotService.restoreEntitiesFromSnapshots(
              mergeHistory.source_entity_ids,
              snapshots,
              userId,
              mergeHistoryId
            );

          // Delete the merged entity
          const deleteResult = await this.entityService.deleteEntity(
            mergeHistory.target_entity_id
          );
          if (!deleteResult.success) {
            logger.error('Failed to delete merged entity during undo', {
              targetEntityId: mergeHistory.target_entity_id,
              mergeHistoryId,
              operation: 'undoMerge',
              error: deleteResult.error,
            });
            throw new DatabaseError(
              `Failed to delete merged entity ${mergeHistory.target_entity_id}`,
              {
                targetEntityId: mergeHistory.target_entity_id,
                mergeHistoryId,
                operation: 'undoMerge',
                error: deleteResult.error,
              }
            );
          }

          // Mark merge history as undone
          await this.mergeHistoryRepo.markAsUndone(
            mergeHistoryId,
            userId,
            reason
          );

          return {
            restored_entities: restoredEntities,
            deleted_entity_id: mergeHistory.target_entity_id,
          };
        });
      },
      {
        service: this.serviceName,
        operation: 'undoMerge',
      }
    );
  }

  /**
   * Check if a merge can be undone
   */
  async canUndoMerge(
    mergeHistoryId: string
  ): Promise<ServiceResult<{ can_undo: boolean; reason?: string; expires_at?: string; has_modifications?: boolean }>> {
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
  }): Promise<ServiceResult<{ history: MergeHistory[]; total_count: number; has_more: boolean }>> {
    return safeExecute(
      async () => this.historyService.getMergeHistory(options),
      { service: this.serviceName, operation: 'getMergeHistory' }
    );
  }

  /**
   * Get recent merge operations (not undone)
   */
  async getRecentMerges(limit: number = 10): Promise<ServiceResult<MergeHistory[]>> {
    return safeExecute(
      async () => this.historyService.getRecentMerges(limit),
      { service: this.serviceName, operation: 'getRecentMerges' }
    );
  }

  /** Merge contacts with explicit field selections (N-way merge) */
  async mergeWithFieldSelections(
    request: MergeWithFieldSelectionsRequest
  ): Promise<ServiceResult<MergeWithFieldSelectionsResponse>> {
    return safeExecute(
      async () => {
        return await this.transactionManager.withTransaction(async (_tx) => {
          const { representative_entity_id, duplicate_entity_ids, field_selections } = request;

          // Validate representative and fetch duplicates
          const { representative, duplicates } =
            await this.fetchMergeEntities(representative_entity_id, duplicate_entity_ids, request.duplicate_group_id);

          const mergeHistoryId = randomUUID();
          await this.snapshotService.createMergeSnapshots(representative, duplicates, mergeHistoryId);

          // Apply field selections to representative
          const updateData = this.buildFieldUpdateData(field_selections);
          const updateResult = await this.entityService.updateEntity({ id: representative_entity_id, data: updateData });
          if (!updateResult.data) {
            throw new DatabaseError('Failed to update representative entity', { representative_entity_id });
          }

          // Merge relations and delete duplicates
          const relationResult = await this.operationsService.mergeRelationsSelectively(
            representative_entity_id, duplicate_entity_ids,
            field_selections.selected_email_ids, field_selections.selected_phone_ids
          );
          const deletedRelationCount = relationResult.data?.deleted_count || 0;
          const deletedEntityCount = await this.softDeleteDuplicates(duplicates);

          await this.historyService.createMergeHistoryRecord({
            mergeHistoryId, primary: representative, primary_entity_id: representative_entity_id,
            duplicate_entity_ids, custom_properties: updateData, merge_relations: true, merge_strategy: 'manual',
          });

          logger.info('Merge with field selections completed', { representative_entity_id, deletedEntityCount, mergeHistoryId });
          return { success: true, merged_entity_id: representative_entity_id, merge_history_id: mergeHistoryId,
            deleted_entity_count: deletedEntityCount, deleted_relation_count: deletedRelationCount };
        });
      },
      { service: this.serviceName, operation: 'mergeWithFieldSelections' }
    );
  }

  private async fetchMergeEntities(repId: string, dupIds: string[], groupId: string) {
    const repResult = await this.entityService.getEntity(repId);
    if (!repResult.data) throw new ValidationError(`Representative entity ${repId} not found`);
    const duplicates: Entity[] = [];
    for (const dupId of dupIds) {
      const dupResult = await this.entityService.getEntity(dupId);
      if (dupResult.data) duplicates.push(dupResult.data);
      else logger.warn(`Duplicate ${dupId} not found, skipping`, { duplicate_group_id: groupId });
    }
    return { representative: repResult.data, duplicates };
  }

  private buildFieldUpdateData(selections: MergeWithFieldSelectionsRequest['field_selections']) {
    const data: Record<string, unknown> = {};
    if (selections.first_name) data.first_name = selections.first_name;
    if (selections.last_name) data.last_name = selections.last_name;
    if (selections.company_id !== undefined) data.company_id = selections.company_id;
    return data;
  }

  private async softDeleteDuplicates(duplicates: Entity[]): Promise<number> {
    let count = 0;
    for (const dup of duplicates) {
      const result = await this.entityService.deleteEntity(dup.id);
      if (result.success) count++;
      else logger.warn(`Failed to delete duplicate ${dup.id}`, { error: result.error });
    }
    return count;
  }
}
