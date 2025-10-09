/* eslint-disable max-lines-per-function, max-depth, complexity, sonarjs/cognitive-complexity */
/**
 * Entity Merge Service
 * Handles entity merging operations with different strategies and relation management
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity, CreateEntityOptions } from '../EntityService';
import type { Relation, CreateRelationOptions } from '../RelationshipService';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../utils/errors';

// Entity merge types
export interface EntityMergeOptions {
  primary_entity_id: string;
  duplicate_entity_ids: string[];
  merge_strategy: 'properties' | 'confidence' | 'manual';
  merge_relations?: boolean;
  custom_properties?: Record<string, any>;
  user_id?: string;
}

export interface EntityMergeResult {
  merged_entity: Entity;
  merged_count: number;
  transferred_relations: number;
  deleted_entities: string[];
  warnings: string[];
}

export class EntityMergeService extends BaseService {
  private entityService: any;
  private relationshipService: any;
  private searchService: any;
  private transactionManager: TransactionManager;

  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    searchService: any,
    transactionManager: TransactionManager
  ) {
    super('EntityMergeService', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.transactionManager = transactionManager;
  }

  protected async initializeService(): Promise<void> {
    logger.info('EntityMergeService initialized');
  }

  /**
   * Merge multiple entities into a primary entity
   */
  async mergeEntities(
    options: EntityMergeOptions
  ): Promise<ServiceResult<EntityMergeResult>> {
    return safeExecute(
      async () => {
        return await this.transactionManager.withTransaction(async (tx) => {
          const {
            primary_entity_id,
            duplicate_entity_ids,
            merge_strategy,
            merge_relations = true,
            custom_properties,
            user_id,
          } = options;

          // Get all entities to merge
          const primaryResult =
            await this.entityService.getEntity(primary_entity_id);
          if (!primaryResult.data) {
            logger.error('Primary entity not found during merge operation', {
              primaryEntityId: primary_entity_id,
              operation: 'mergeEntities',
            });
            throw new ValidationError(
              `Primary entity ${primary_entity_id} not found`,
              {
                primaryEntityId: primary_entity_id,
                operation: 'mergeEntities',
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

          if (duplicates.length === 0) {
            logger.error('No duplicate entities found to merge', {
              primaryEntityId: primary_entity_id,
              duplicateEntityIds: duplicate_entity_ids,
              operation: 'mergeEntities',
            });
            throw new ValidationError('No duplicate entities found to merge', {
              primaryEntityId: primary_entity_id,
              duplicateEntityIds: duplicate_entity_ids,
              operation: 'mergeEntities',
            });
          }

          // Merge properties based on strategy
          const mergedProperties = this.mergeProperties(
            primary,
            duplicates,
            merge_strategy,
            custom_properties
          );

          // Update primary entity with merged properties
          const updateResult = await this.entityService.updateEntity(
            primary_entity_id,
            { properties: mergedProperties },
            { userId: user_id }
          );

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
            for (const duplicate of duplicates) {
              const relationTransferCount = await this.transferEntityRelations(
                duplicate.id,
                primary_entity_id,
                user_id
              );
              result.transferred_relations += relationTransferCount;
            }
          }

          // Soft delete duplicate entities
          for (const duplicate of duplicates) {
            const deleteResult = await this.entityService.deleteEntity(
              duplicate.id
            );
            if (deleteResult.success) {
              result.deleted_entities.push(duplicate.id);
            } else {
              result.warnings.push(
                `Failed to delete entity ${duplicate.id}: ${deleteResult.error}`
              );
            }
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
   * Merge properties from multiple entities based on strategy
   */
  private mergeProperties(
    primary: Entity,
    duplicates: Entity[],
    strategy: 'properties' | 'confidence' | 'manual',
    customProperties?: Record<string, any>
  ): Record<string, any> {
    let merged = { ...primary.properties };

    // Apply custom properties first (highest priority)
    if (customProperties) {
      merged = { ...merged, ...customProperties };
    }

    for (const duplicate of duplicates) {
      for (const [key, value] of Object.entries(duplicate.properties)) {
        if (strategy === 'properties') {
          // Keep non-empty values, prefer primary unless empty
          if (value && (!merged[key] || merged[key] === '')) {
            merged[key] = value;
          }
        } else if (strategy === 'confidence') {
          // Use value from entity with highest confidence
          if ((duplicate.confidence || 0) > (primary.confidence || 0)) {
            merged[key] = value;
          }
        }
        // For 'manual' strategy, keep primary values unless overridden by customProperties
      }
    }

    return merged;
  }

  /**
   * Transfer all relations from source entity to target entity
   */
  private async transferEntityRelations(
    sourceEntityId: string,
    targetEntityId: string,
    userId?: string
  ): Promise<number> {
    let transferCount = 0;

    try {
      // Get all relations where source entity is involved
      const outgoingRelations =
        await this.relationshipService.getRelationsFromEntity(sourceEntityId);
      const incomingRelations =
        await this.relationshipService.getRelationsToEntity(sourceEntityId);

      // Transfer outgoing relations
      if (outgoingRelations.data) {
        for (const relation of outgoingRelations.data) {
          // Check if relation already exists between target and related entity
          const existsResult = await this.relationshipService.relationExists(
            targetEntityId,
            relation.to_entity_id,
            relation.type
          );

          if (!existsResult.data) {
            // Create new relation with target as source
            const newRelationResult =
              await this.relationshipService.createRelation(
                targetEntityId,
                relation.to_entity_id,
                relation.type,
                relation.properties,
                { userId } as CreateRelationOptions
              );

            if (newRelationResult.data) {
              transferCount++;
            }
          }

          // Delete original relation
          await this.relationshipService.deleteRelation(relation.id);
        }
      }

      // Transfer incoming relations
      if (incomingRelations.data) {
        for (const relation of incomingRelations.data) {
          // Check if relation already exists between related entity and target
          const existsResult = await this.relationshipService.relationExists(
            relation.from_entity_id,
            targetEntityId,
            relation.type
          );

          if (!existsResult.data) {
            // Create new relation with target as destination
            const newRelationResult =
              await this.relationshipService.createRelation(
                relation.from_entity_id,
                targetEntityId,
                relation.type,
                relation.properties,
                { userId } as CreateRelationOptions
              );

            if (newRelationResult.data) {
              transferCount++;
            }
          }

          // Delete original relation
          await this.relationshipService.deleteRelation(relation.id);
        }
      }
    } catch (error) {
      logger.error(
        `Error transferring relations from ${sourceEntityId} to ${targetEntityId}:`,
        error as Error
      );
    }

    return transferCount;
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
          properties: entity.properties,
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
          .map((result: any) => result.entity)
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
  async previewMerge(
    options: EntityMergeOptions
  ): Promise<
    ServiceResult<{
      merged_properties: Record<string, any>;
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
        const merged_properties = this.mergeProperties(
          primary,
          duplicates,
          merge_strategy,
          custom_properties
        );

        // Count relations that would be transferred
        let relation_count = 0;
        for (const duplicate of duplicates) {
          const outgoingResult =
            await this.relationshipService.getRelationsFromEntity(duplicate.id);
          const incomingResult =
            await this.relationshipService.getRelationsToEntity(duplicate.id);

          if (outgoingResult.data) relation_count += outgoingResult.data.length;
          if (incomingResult.data) relation_count += incomingResult.data.length;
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
}
