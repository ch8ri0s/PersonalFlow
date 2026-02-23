// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Validation Helper
 *
 * Extracted validation logic from EntityRepository to reduce complexity.
 */

import type {
  EntityCreateData,
  EntityUpdateData,
} from '../interfaces/IEntityRepository';

/**
 * Validation result interface
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validate entity type field
 */
function validateType(
  data: EntityCreateData | EntityUpdateData,
  isCreateData: boolean,
  errors: string[]
): void {
  if ('type' in data) {
    if (!data.type || typeof data.type !== 'string') {
      errors.push('Entity type is required and must be a string');
    }
  } else if (isCreateData) {
    errors.push('Entity type is required and must be a string');
  }
}

/**
 * Validate entity name field
 */
function validateName(
  data: EntityCreateData | EntityUpdateData,
  isCreateData: boolean,
  errors: string[]
): void {
  if ('name' in data) {
    if (!data.name || typeof data.name !== 'string') {
      errors.push('Entity name is required and must be a string');
    } else if (data.name.length > 255) {
      errors.push('Entity name must be 255 characters or less');
    }
  } else if (isCreateData) {
    errors.push('Entity name is required and must be a string');
  }
}

/**
 * Validate properties field
 */
function validateProperties(
  data: EntityCreateData | EntityUpdateData,
  errors: string[]
): void {
  if ('properties' in data) {
    if (!data.properties || typeof data.properties !== 'object') {
      errors.push('Entity properties must be an object');
    } else {
      try {
        JSON.stringify(data.properties);
      } catch {
        errors.push('Entity properties must be JSON serializable');
      }
    }
  }
}

/**
 * Validate confidence field
 */
function validateConfidence(
  data: EntityCreateData | EntityUpdateData,
  errors: string[]
): void {
  if ('confidence' in data && data.confidence !== undefined) {
    if (
      typeof data.confidence !== 'number' ||
      data.confidence < 0 ||
      data.confidence > 1
    ) {
      errors.push('Confidence must be a number between 0 and 1');
    }
  }
}

/**
 * Validate entity data for create or update operations
 */
export function validateEntityData(
  data: EntityCreateData | EntityUpdateData
): ValidationResult {
  const errors: string[] = [];
  const isCreateData = 'type' in data || 'name' in data;

  validateType(data, isCreateData, errors);
  validateName(data, isCreateData, errors);
  validateProperties(data, errors);
  validateConfidence(data, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}
