// SPDX-License-Identifier: EUPL-1.2
import type {
  Relation,
  CreateRelationOptions,
} from '../../RelationshipService.types';

/**
 * Helper class for building relation objects
 * Extracted from RelationshipCRUDService to reduce file size
 */
export class RelationBuilderHelper {
  /**
   * Build relation properties from options
   */
  buildRelationProperties(options: CreateRelationOptions): Record<string, any> {
    const properties = {
      ...(options.properties || {}),
    };

    if (options.strength !== undefined) {
      properties.strength = options.strength;
    }

    return properties;
  }

  /**
   * Build relation object from components
   */
  buildRelationObject(
    id: string,
    now: Date,
    options: CreateRelationOptions,
    properties: Record<string, any>
  ): Relation {
    return {
      id,
      from_entity_id: options.from,
      to_entity_id: options.to,
      relation_type: options.type,
      properties,
      strength: options.strength,
      confidence: options.confidence ?? 1.0,
      source: options.source || 'manual',
      created_at: now,
      updated_at: now,
      created_by: options.userId,
    };
  }

  /**
   * Merge existing and updated properties
   */
  mergeRelationProperties(
    existing: Relation,
    updates: {
      properties?: Record<string, any>;
      strength?: number;
    }
  ): Record<string, any> {
    const updatedProperties = {
      ...(existing.properties || {}),
      ...(updates.properties || {}),
    };

    if (updates.strength !== undefined) {
      updatedProperties.strength = updates.strength;
    } else if (existing.strength !== undefined) {
      updatedProperties.strength = existing.strength;
    }

    if (existing.source_metadata) {
      updatedProperties.source_metadata = existing.source_metadata;
    }

    return updatedProperties;
  }
}
