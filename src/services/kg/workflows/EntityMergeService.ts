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
  private transactionManager: TransactionManager;

  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    transactionManager: TransactionManager
  ) {
    super('EntityMergeService', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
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
        const result = await this.transactionManager.executeWithRetry(async () => {
          const {
            primary_entity_id,
            duplicate_entity_ids,
            merge_strategy,
            merge_relations = true,
            custom_properties,
            user_id,
          } = options;

          // Get all entities to merge
          const primaryResult = await this.entityService.getEntity(primary_entity_id);
          if (!primaryResult.data) {
            throw new Error(`Primary entity ${primary_entity_id} not found`);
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
            throw new Error('No duplicate entities found to merge');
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
            throw new Error('Failed to update primary entity with merged properties');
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
            const deleteResult = await this.entityService.deleteEntity(duplicate.id);
            if (deleteResult.success) {
              result.deleted_entities.push(duplicate.id);
            } else {
              result.warnings.push(`Failed to delete entity ${duplicate.id}: ${deleteResult.error}`);
            }
          }

          return result;
        });

        return result;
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
      const outgoingRelations = await this.relationshipService.getRelationsFromEntity(sourceEntityId);
      const incomingRelations = await this.relationshipService.getRelationsToEntity(sourceEntityId);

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
            const newRelationResult = await this.relationshipService.createRelation(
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
            const newRelationResult = await this.relationshipService.createRelation(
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
      logger.error(`Error transferring relations from ${sourceEntityId} to ${targetEntityId}:`, error as Error);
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
          throw new Error(`Entity ${entityId} not found`);
        }

        const entity = entityResult.data;

        // Use search service to find potential duplicates
        const searchData: Record<string, any> = {};

        // Extract searchable fields based on entity type
        switch (entity.type) {
          case 'Contact':
            if (entity.properties.first_name) searchData.first_name = entity.properties.first_name;
            if (entity.properties.last_name) searchData.last_name = entity.properties.last_name;
            if (entity.properties.email) searchData.email = entity.properties.email;
            break;
          case 'Company':
            if (entity.properties.name) searchData.name = entity.properties.name;
            break;
          default:
            if (entity.name) searchData.name = entity.name;
        }

        // This would need to be implemented in the search service
        // For now, return empty array
        return [];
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
  ): Promise<ServiceResult<{ merged_properties: Record<string, any>; relation_count: number }>> {
    return safeExecute(
      async () => {
        const { primary_entity_id, duplicate_entity_ids, merge_strategy, custom_properties } = options;

        // Get all entities
        const primaryResult = await this.entityService.getEntity(primary_entity_id);
        if (!primaryResult.data) {
          throw new Error(`Primary entity ${primary_entity_id} not found`);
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
          const outgoingResult = await this.relationshipService.getRelationsFromEntity(duplicate.id);
          const incomingResult = await this.relationshipService.getRelationsToEntity(duplicate.id);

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