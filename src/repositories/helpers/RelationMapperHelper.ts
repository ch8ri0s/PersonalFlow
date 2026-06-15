// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation Mapper Helper
 *
 * Extracted mapping logic from RelationRepository.
 */

import type { Relation } from '../interfaces/IRelationRepository';
import { sqliteToBool } from '../../utils/sqliteBooleans';

/**
 * Convert database row to Relation object
 */
export function mapRowToRelation(row: any): Relation {
  return {
    id: row.id,
    from_entity_id: row.from_entity_id,
    to_entity_id: row.to_entity_id,
    relation_type: row.relation_type,
    properties:
      typeof row.properties === 'string'
        ? JSON.parse(row.properties)
        : row.properties || {},
    confidence: row.confidence,
    source: row.source,
    tier: row.tier ?? 'unknown',
    is_current: sqliteToBool(row.is_current),
    created_at: new Date(row.created_at),
    updated_at: new Date(row.updated_at),
    created_by: row.created_by || '',
    updated_by: row.updated_by || '',
  };
}
