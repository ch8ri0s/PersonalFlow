// SPDX-License-Identifier: EUPL-1.2
import { RelationshipValidator } from '../../validation/RelationshipValidator';
import type { CreateRelationOptions } from '../../RelationshipService.types';
import { logger } from '../../../../utils/logger';

/**
 * Helper class for relationship validation operations
 * Extracted from RelationshipCRUDService to reduce file size
 */
export class RelationValidationHelper {
  constructor(
    private readonly validator: RelationshipValidator,
    private readonly validationEnabled: boolean
  ) {}

  /**
   * Validate relationship if validation is enabled
   */
  async validateRelationshipIfEnabled(
    options: CreateRelationOptions
  ): Promise<void> {
    if (!this.validationEnabled) {
      return;
    }

    const validationResult = await this.validator.validateRelationship({
      from_entity_id: options.from,
      to_entity_id: options.to,
      relation_type: options.type,
      properties: options.properties,
    });

    if (!validationResult.success || !validationResult.data) {
      throw new Error(
        `Relationship validation failed: ${validationResult.error || 'Unknown error'}`
      );
    }

    const validation = validationResult.data;

    if (!validation.valid) {
      throw new Error(
        `Relationship validation failed:\n${validation.errors.join('\n')}`
      );
    }

    if (validation.warnings && validation.warnings.length > 0) {
      logger.warn(
        `Relationship validation warnings for ${options.type}: ${validation.warnings.join('\n')}`
      );
    }
  }

  /**
   * Verify that both entities exist in the database
   */
  verifyEntitiesExist(db: any, fromEntityId: string, toEntityId: string): void {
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
