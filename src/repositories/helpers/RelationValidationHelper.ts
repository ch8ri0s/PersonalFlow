// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation Validation Helper
 *
 * Extracted validation logic from RelationRepository to reduce complexity.
 * Reduces validateRelation complexity from 23 to sub-10.
 */

import type {
  RelationCreateData,
  RelationUpdateData,
} from '../interfaces/IRelationRepository';

/**
 * Validation result interface
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validate from_entity_id field
 */
function validateFromEntityId(
  data: RelationCreateData | RelationUpdateData,
  isCreateData: boolean,
  errors: string[]
): void {
  if ('from_entity_id' in data) {
    if (!data.from_entity_id || typeof data.from_entity_id !== 'string') {
      errors.push('from_entity_id is required and must be a string');
    }
  } else if (isCreateData) {
    errors.push('from_entity_id is required and must be a string');
  }
}

/**
 * Validate to_entity_id field
 */
function validateToEntityId(
  data: RelationCreateData | RelationUpdateData,
  isCreateData: boolean,
  errors: string[]
): void {
  if ('to_entity_id' in data) {
    if (!data.to_entity_id || typeof data.to_entity_id !== 'string') {
      errors.push('to_entity_id is required and must be a string');
    }
  } else if (isCreateData) {
    errors.push('to_entity_id is required and must be a string');
  }
}

/**
 * Validate relation_type field
 */
function validateRelationType(
  data: RelationCreateData | RelationUpdateData,
  isCreateData: boolean,
  errors: string[]
): void {
  if ('relation_type' in data) {
    if (!data.relation_type || typeof data.relation_type !== 'string') {
      errors.push('Relation type is required and must be a string');
    }
  } else if (isCreateData) {
    errors.push('Relation type is required and must be a string');
  }
}

/**
 * Validate properties field
 */
function validateProperties(
  data: RelationCreateData | RelationUpdateData,
  errors: string[]
): void {
  if ('properties' in data && data.properties !== undefined) {
    if (typeof data.properties !== 'object') {
      errors.push('Relation properties must be an object');
    } else {
      try {
        JSON.stringify(data.properties);
      } catch {
        errors.push('Relation properties must be JSON serializable');
      }
    }
  }
}

/**
 * Validate confidence field
 */
function validateConfidence(
  data: RelationCreateData | RelationUpdateData,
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
 * Validate relation data for create or update operations
 *
 * Reduced from complexity 23 to sub-10 by extracting individual validators.
 */
export function validateRelationData(
  data: RelationCreateData | RelationUpdateData
): ValidationResult {
  const errors: string[] = [];
  // Determine if this is create vs update data:
  // - Create data: at least one of the required fields (from_entity_id, to_entity_id, relation_type) is present
  //   but not necessarily an 'id' field (which would indicate update)
  // - Update data: would typically have just the fields being updated
  // For validation purposes, if ANY of the required fields are provided, we treat it as create-like
  // and require all three
  const hasAnyRequiredField =
    'from_entity_id' in data ||
    'to_entity_id' in data ||
    'relation_type' in data;
  const isCreateData = hasAnyRequiredField;

  validateFromEntityId(data, isCreateData, errors);
  validateToEntityId(data, isCreateData, errors);
  validateRelationType(data, isCreateData, errors);
  validateProperties(data, errors);
  validateConfidence(data, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}
