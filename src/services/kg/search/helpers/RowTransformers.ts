// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../EntityService.types';

/**
 * Shared row transformation utilities for search services.
 * Relation rows are mapped by RelationDatabaseHelper.rowToRelation.
 */
export class RowTransformers {
  /**
   * Convert database row to Entity object
   */
  static rowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: JSON.parse(row.properties || '{}'),
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      valid_from: row.valid_from,
      valid_to: row.valid_to,
      is_current: row.is_current,
      created_at: row.created_at,
      updated_at: row.updated_at,
      deleted_at: row.deleted_at || null,
      created_by: row.created_by,
      updated_by: row.updated_by,
      // Story 89.5: the recorded "Last contacted" column (NL recency filter).
      // A whitelisting mapper drops any column it does not name.
      last_interaction_at: row.last_interaction_at ?? undefined,
    };
  }
}
