// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Operations Service
 * Handles property merging and relationship transfer operations
 */

import { logger } from '../../../../utils/logger';
import type { Entity } from '../../EntityService.types';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { RelationMergeResult } from '../../../../types/merge';

/**
 * Represents a relation to be processed during merge
 */
interface RelationToProcess {
  id: string;
  to_entity_id: string;
  relation_type: string;
  properties: Record<string, unknown>;
}

/**
 * Tracks existing relations on the representative entity
 */
interface ExistingRelationSets {
  emailIds: Set<string>;
  phoneIds: Set<string>;
}

/**
 * Options for processing duplicate relations
 */
interface ProcessDuplicateOptions {
  duplicateId: string;
  representativeId: string;
  selectedEmailIds: string[];
  selectedPhoneIds: string[];
  existingSets: ExistingRelationSets;
  result: RelationMergeResult;
}

/**
 * Options for processing a single relation
 */
interface ProcessRelationOptions {
  relation: RelationToProcess;
  representativeId: string;
  selectedEmailIds: string[];
  selectedPhoneIds: string[];
  existingSets: ExistingRelationSets;
  result: RelationMergeResult;
}

export class MergeOperationsService {
  constructor(private relationshipService: any) {}

  /**
   * Merge properties from multiple entities based on strategy
   *
   * When customProperties is a FieldSelections map (field name → entity ID),
   * the values are resolved to actual property values from the matching entity.
   */
  mergeProperties(
    primary: Entity,
    duplicates: Entity[],
    strategy: 'properties' | 'confidence' | 'manual',
    customProperties?: Record<string, any>
  ): Record<string, any> {
    let merged = { ...(primary.properties || {}) };

    // Apply custom properties (highest priority)
    // customProperties may be a FieldSelections map where values are entity IDs
    // indicating which entity's value to use for each field.
    if (customProperties) {
      const allEntities = [primary, ...duplicates];
      const entityMap = new Map(allEntities.map((e) => [e.id, e]));

      for (const [field, value] of Object.entries(customProperties)) {
        // Check if the value is an entity ID (resolve to actual property value)
        const sourceEntity = entityMap.get(value as string);
        if (sourceEntity) {
          merged[field] = sourceEntity.properties?.[field] ?? merged[field];
        } else {
          // Not an entity ID — use as a literal value
          merged[field] = value;
        }
      }
    }

    for (const duplicate of duplicates) {
      merged = this.mergeDuplicateProperties(
        merged,
        duplicate,
        primary,
        strategy
      );
    }

    return merged;
  }

  /**
   * Merge properties from a single duplicate entity
   */
  private mergeDuplicateProperties(
    merged: Record<string, any>,
    duplicate: Entity,
    primary: Entity,
    strategy: 'properties' | 'confidence' | 'manual'
  ): Record<string, any> {
    const dupProps = duplicate.properties || {};

    for (const [key, value] of Object.entries(dupProps)) {
      if (
        this.shouldMergeProperty(
          value,
          merged[key],
          duplicate,
          primary,
          strategy
        )
      ) {
        merged[key] = value;
      }
    }

    return merged;
  }

  /**
   * Determine if a property should be merged based on strategy
   */
  private shouldMergeProperty(
    value: any,
    currentValue: any,
    duplicate: Entity,
    primary: Entity,
    strategy: 'properties' | 'confidence' | 'manual'
  ): boolean {
    if (strategy === 'properties') {
      return value && (!currentValue || currentValue === '');
    }

    if (strategy === 'confidence') {
      return (duplicate.confidence || 0) > (primary.confidence || 0);
    }

    // For 'manual' strategy, keep primary values unless overridden by customProperties
    return false;
  }

  /**
   * Transfer all relations from source entity to target entity
   */
  async transferEntityRelations(
    sourceEntityId: string,
    targetEntityId: string,
    userId?: string
  ): Promise<number> {
    let transferCount = 0;

    try {
      // Get all relations where source entity is involved (both directions)
      const relationsResult = await this.relationshipService.getEntityRelations(
        sourceEntityId,
        'both'
      );

      if (!relationsResult.data) {
        return 0;
      }

      const relations = relationsResult.data;

      // Transfer relations
      for (const relation of relations) {
        // Determine if this is an outgoing or incoming relation
        const isOutgoing = relation.from_entity_id === sourceEntityId;
        const newFromId = isOutgoing ? targetEntityId : relation.from_entity_id;
        const newToId = isOutgoing ? relation.to_entity_id : targetEntityId;

        // Check if relation already exists
        const existsResult = await this.relationshipService.relationExists(
          newFromId,
          newToId,
          relation.relation_type
        );

        if (!existsResult.data) {
          // Create new relation with target entity
          const newRelationResult =
            await this.relationshipService.createRelation({
              from: newFromId,
              to: newToId,
              type: relation.relation_type,
              properties: relation.properties,
              userId,
            });

          if (newRelationResult.data) {
            transferCount++;
          }
        }

        // Delete original relation
        await this.relationshipService.deleteRelation(relation.id);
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
   * Selectively merge relations from duplicate contacts to representative.
   *
   * Transfers selected email/phone relations to the representative contact,
   * and deletes non-selected relations.
   *
   * @param representativeId - Contact ID to receive transferred relations
   * @param duplicateIds - Contact IDs whose relations will be processed
   * @param selectedEmailIds - Email entity IDs to transfer to representative
   * @param selectedPhoneIds - Phone entity IDs to transfer to representative
   * @returns Result with counts of transferred and deleted relations
   */
  async mergeRelationsSelectively(
    representativeId: string,
    duplicateIds: string[],
    selectedEmailIds: string[],
    selectedPhoneIds: string[]
  ): Promise<ServiceResult<RelationMergeResult>> {
    const result: RelationMergeResult = {
      transferred_count: 0,
      deleted_count: 0,
      transferred_email_ids: [],
      transferred_phone_ids: [],
      transferred_meeting_ids: [],
      deleted_email_ids: [],
      deleted_phone_ids: [],
      deleted_meeting_ids: [],
    };

    try {
      const existingSets = await this.getExistingRepRelations(representativeId);

      for (const duplicateId of duplicateIds) {
        await this.processDuplicateRelations({
          duplicateId,
          representativeId,
          selectedEmailIds,
          selectedPhoneIds,
          existingSets,
          result,
        });
      }

      return { success: true, data: result };
    } catch (error) {
      logger.error(
        `Error merging relations selectively for ${representativeId}:`,
        error as Error
      );
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Get existing email/phone relations on the representative entity
   */
  private async getExistingRepRelations(
    representativeId: string
  ): Promise<ExistingRelationSets> {
    const result: ExistingRelationSets = {
      emailIds: new Set<string>(),
      phoneIds: new Set<string>(),
    };

    const repRelationsResult =
      await this.relationshipService.getEntityRelations(
        representativeId,
        'outgoing'
      );

    if (!repRelationsResult.data) {
      return result;
    }

    for (const rel of repRelationsResult.data) {
      if (rel.relation_type === 'has_email') {
        result.emailIds.add(rel.to_entity_id);
      } else if (rel.relation_type === 'has_phone') {
        result.phoneIds.add(rel.to_entity_id);
      }
    }

    return result;
  }

  /**
   * Process all relations from a single duplicate entity
   */
  private async processDuplicateRelations(
    options: ProcessDuplicateOptions
  ): Promise<void> {
    const { duplicateId, ...restOptions } = options;

    const relationsResult = await this.relationshipService.getEntityRelations(
      duplicateId,
      'outgoing'
    );

    if (!relationsResult.data) {
      return;
    }

    for (const relation of relationsResult.data) {
      await this.processSingleRelation({ relation, ...restOptions });
    }
  }

  /**
   * Process a single relation: either transfer or delete it
   */
  private async processSingleRelation(
    options: ProcessRelationOptions
  ): Promise<void> {
    const {
      relation,
      representativeId,
      selectedEmailIds,
      selectedPhoneIds,
      existingSets,
      result,
    } = options;

    const { to_entity_id: toEntityId, relation_type: relationType } = relation;
    const isEmail = relationType === 'has_email';
    const isPhone = relationType === 'has_phone';

    // Only process email and phone relations
    if (!isEmail && !isPhone) {
      return;
    }

    const selectedIds = isEmail ? selectedEmailIds : selectedPhoneIds;
    const isSelected = selectedIds.includes(toEntityId);

    if (isSelected) {
      await this.transferRelation(
        relation,
        representativeId,
        isEmail,
        existingSets,
        result
      );
    } else {
      await this.deleteUnselectedRelation(relation, isEmail, result);
    }
  }

  /**
   * Transfer a selected relation to the representative entity
   */
  private async transferRelation(
    relation: RelationToProcess,
    representativeId: string,
    isEmail: boolean,
    existingSets: ExistingRelationSets,
    result: RelationMergeResult
  ): Promise<void> {
    const {
      id,
      to_entity_id: toEntityId,
      relation_type,
      properties,
    } = relation;
    const existingSet = isEmail ? existingSets.emailIds : existingSets.phoneIds;
    const alreadyExists = existingSet.has(toEntityId);

    if (!alreadyExists) {
      const createResult = await this.relationshipService.createRelation({
        from: representativeId,
        to: toEntityId,
        type: relation_type,
        properties,
      });

      if (createResult.data) {
        result.transferred_count++;
        existingSet.add(toEntityId); // Prevent duplicates within same merge

        if (isEmail) {
          result.transferred_email_ids.push(toEntityId);
        } else {
          result.transferred_phone_ids.push(toEntityId);
        }
      }
    }

    // Delete the original relation from duplicate
    await this.relationshipService.deleteRelation(id);
  }

  /**
   * Delete an unselected relation
   */
  private async deleteUnselectedRelation(
    relation: RelationToProcess,
    isEmail: boolean,
    result: RelationMergeResult
  ): Promise<void> {
    await this.relationshipService.deleteRelation(relation.id);
    result.deleted_count++;

    if (isEmail) {
      result.deleted_email_ids.push(relation.to_entity_id);
    } else {
      result.deleted_phone_ids.push(relation.to_entity_id);
    }
  }
}
