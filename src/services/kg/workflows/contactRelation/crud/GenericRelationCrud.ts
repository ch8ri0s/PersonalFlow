// SPDX-License-Identifier: EUPL-1.2
/**
 * Generic Relation CRUD sub-service.
 *
 * Owns the four "by-from-by-to-by-type" helpers extracted from the
 * monolithic `ContactRelationService` in Phase 2.5a:
 *   - createContactRelation
 *   - removeContactRelation
 *   - isEntityOrphaned
 *   - updateContactRelationProperties
 *
 * Behavior, logging, error wrapping, and method signatures are preserved
 * verbatim — this is a structural move only. `relationshipService` stays
 * as `any` until Phase 3.1 narrows it to the facade type.
 */

import type { Relation } from '../../../RelationshipService.types';
import { logger } from '../../../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../../../utils/errors';
import type { GenericRelationCrudServices } from './GenericRelationCrud.types';

export class GenericRelationCrud {
  private readonly relationshipService: any;

  constructor(services: GenericRelationCrudServices) {
    this.relationshipService = services.relationshipService;
  }

  /**
   * Helper: Create contact relation
   */
  async createContactRelation(
    fromId: string,
    toId: string,
    type: string,
    properties: any,
    userId?: string
  ): Promise<Relation> {
    const result = await this.relationshipService.createRelation({
      from: fromId,
      to: toId,
      type,
      properties,
      userId,
    });

    if (!result.success) {
      logger.error('Failed to create relation in helper method', {
        fromId,
        toId,
        relationType: type,
        operation: 'createContactRelation',
        error: result.error,
      });
      throw new DatabaseError(`Failed to create relation: ${result.error}`, {
        fromId,
        toId,
        relationType: type,
        operation: 'createContactRelation',
        error: result.error,
      });
    }

    return result.data!;
  }

  /**
   * Helper: Remove contact relation
   */
  async removeContactRelation(
    fromId: string,
    toId: string,
    type: string
  ): Promise<void> {
    const relationsResult = await this.relationshipService.queryRelations({
      from_entity_id: fromId,
    });

    if (!relationsResult.success || !relationsResult.data) {
      logger.error('Failed to get relations when removing contact relation', {
        fromId,
        toId,
        relationType: type,
        operation: 'removeContactRelation',
        error: relationsResult.error,
      });
      throw new DatabaseError(
        `Failed to get relations: ${relationsResult.error}`,
        {
          fromId,
          toId,
          relationType: type,
          operation: 'removeContactRelation',
          error: relationsResult.error,
        }
      );
    }

    const relation = relationsResult.data.find(
      (r: any) => r.to_entity_id === toId && r.relation_type === type
    );

    if (relation) {
      const result = await this.relationshipService.deleteRelation(relation.id);
      if (!result.success) {
        logger.error(
          'Failed to delete relation when removing contact relation',
          {
            relationId: relation.id,
            fromId,
            toId,
            relationType: type,
            operation: 'removeContactRelation',
            error: result.error,
          }
        );
        throw new DatabaseError(`Failed to delete relation: ${result.error}`, {
          relationId: relation.id,
          fromId,
          toId,
          relationType: type,
          operation: 'removeContactRelation',
          error: result.error,
        });
      }
    }
  }

  /**
   * Helper: Check if entity is orphaned (has no relationships)
   */
  async isEntityOrphaned(entityId: string): Promise<boolean> {
    const relationsResult =
      await this.relationshipService.getEntityRelations(entityId);

    if (!relationsResult.success) {
      logger.error('Failed to check orphan status for entity', {
        entityId,
        operation: 'isEntityOrphaned',
        error: relationsResult.error,
      });
      throw new DatabaseError(
        `Failed to check orphan status: ${relationsResult.error}`,
        {
          entityId,
          operation: 'isEntityOrphaned',
          error: relationsResult.error,
        }
      );
    }

    return relationsResult.data?.length === 0;
  }

  /**
   * Helper: Update contact relation properties
   */
  async updateContactRelationProperties(
    fromId: string,
    toId: string,
    type: string,
    properties: any
  ): Promise<Relation> {
    const relationsResult = await this.relationshipService.queryRelations({
      from_entity_id: fromId,
    });

    if (!relationsResult.success || !relationsResult.data) {
      logger.error(
        'Failed to get relations when updating contact relation properties',
        {
          fromId,
          toId,
          relationType: type,
          operation: 'updateContactRelationProperties',
          error: relationsResult.error,
        }
      );
      throw new DatabaseError(
        `Failed to get relations: ${relationsResult.error}`,
        {
          fromId,
          toId,
          relationType: type,
          operation: 'updateContactRelationProperties',
          error: relationsResult.error,
        }
      );
    }

    const relation = relationsResult.data.find(
      (r: any) => r.to_entity_id === toId && r.relation_type === type
    );

    if (!relation) {
      logger.error(
        'Relation not found when updating contact relation properties',
        {
          fromId,
          toId,
          relationType: type,
          operation: 'updateContactRelationProperties',
        }
      );
      throw new ValidationError(
        `Relation not found: ${fromId} -> ${toId} (${type})`,
        {
          fromId,
          toId,
          relationType: type,
          operation: 'updateContactRelationProperties',
        }
      );
    }

    const result = await this.relationshipService.updateRelation(relation.id, {
      properties: { ...relation.properties, ...properties },
    });

    if (!result.success) {
      logger.error('Failed to update relation properties', {
        relationId: relation.id,
        fromId,
        toId,
        relationType: type,
        operation: 'updateContactRelationProperties',
        error: result.error,
      });
      throw new DatabaseError(`Failed to update relation: ${result.error}`, {
        relationId: relation.id,
        fromId,
        toId,
        relationType: type,
        operation: 'updateContactRelationProperties',
        error: result.error,
      });
    }

    return result.data!;
  }
}
