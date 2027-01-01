// SPDX-License-Identifier: EUPL-1.2
import type { EntityRepository } from '../../../../repositories/EntityRepository';
import { RelationshipValidator } from '../../validation/RelationshipValidator';
import type { CreateRelationOptions } from '../../RelationshipService.types';
import type { PersonDuplicateRefusal } from '../../validation/RelationshipValidator.types';
import { logger } from '../../../../utils/logger';

/**
 * A refused create: the message returned to IPC/MCP as is and, when the
 * person duplicate rule refused it, the stored relation (Story 95.2).
 */
export interface ValidationRefusal {
  message: string;
  duplicate?: PersonDuplicateRefusal;
}

/**
 * Helper class for relationship validation operations.
 * Extracted from RelationshipCRUDService to reduce file size.
 */
export class RelationValidationHelper {
  constructor(
    private readonly validator: RelationshipValidator,
    private readonly validationEnabled: boolean
  ) {}

  /**
   * The refusal of this create, or null when it may proceed (or validation
   * is off). The caller returns the message to IPC/MCP as is.
   *
   * A refusal is returned, not thrown: a thrown error reaches
   * `BaseService.handleError`, which logs `error.message`, and person-relation
   * refusals name both contacts (Story 95.1). Logs here carry only the
   * relation type and the entity ids — no names (PII).
   */
  async findValidationRefusal(
    options: CreateRelationOptions
  ): Promise<ValidationRefusal | null> {
    if (!this.validationEnabled) {
      return null;
    }

    const validationResult = await this.validator.validateRelationship({
      from_entity_id: options.from,
      to_entity_id: options.to,
      relation_type: options.type,
      properties: options.properties,
    });
    const logContext = {
      relation_type: options.type,
      from_entity_id: options.from,
      to_entity_id: options.to,
    };

    if (!validationResult.success || !validationResult.data) {
      logger.error('Relationship validation could not run', {
        ...logContext,
        error: validationResult.error,
      });
      return {
        message: `Relationship validation failed: ${validationResult.error || 'Unknown error'}`,
      };
    }

    const validation = validationResult.data;

    if (!validation.valid) {
      logger.warn('Relationship create refused by validation', {
        ...logContext,
        error_count: validation.errors.length,
      });
      // The rule messages are written for people (Story 95.2 shows them in
      // the add dialog, MCP returns them to the assistant): no generic prefix.
      return {
        message:
          validation.errors.length > 0
            ? validation.errors.join('\n')
            : 'Relationship validation failed',
        ...(validation.duplicate && { duplicate: validation.duplicate }),
      };
    }

    if (validation.warnings && validation.warnings.length > 0) {
      logger.warn(
        `Relationship validation warnings for ${options.type}: ${validation.warnings.join('\n')}`
      );
    }
    return null;
  }

  /**
   * Verify that both entities exist in the database.
   *
   * Accepts either a raw db handle (legacy) or an EntityRepository.
   */
  verifyEntitiesExist(
    dbOrRepo: any | EntityRepository,
    fromEntityId: string,
    toEntityId: string
  ): void {
    // Duck-type check for EntityRepository
    if (dbOrRepo && typeof dbOrRepo.entityExists === 'function') {
      const repo = dbOrRepo as EntityRepository;
      if (!repo.entityExists(fromEntityId)) {
        throw new Error(
          `Foreign key constraint failed: from_entity_id ${fromEntityId} does not exist`
        );
      }
      if (!repo.entityExists(toEntityId)) {
        throw new Error(
          `Foreign key constraint failed: to_entity_id ${toEntityId} does not exist`
        );
      }
      return;
    }

    // Legacy path: raw db handle
    const db = dbOrRepo;
    if (!db) {
      throw new Error('Database not initialized');
    }

    const fromExists = db
      .prepare('SELECT 1 FROM entities WHERE id = ? AND is_current = 1')
      .get(fromEntityId);

    if (!fromExists) {
      throw new Error(
        `Foreign key constraint failed: from_entity_id ${fromEntityId} does not exist`
      );
    }

    const toExists = db
      .prepare('SELECT 1 FROM entities WHERE id = ? AND is_current = 1')
      .get(toEntityId);

    if (!toExists) {
      throw new Error(
        `Foreign key constraint failed: to_entity_id ${toEntityId} does not exist`
      );
    }
  }
}
