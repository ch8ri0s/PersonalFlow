// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Mapper Helper
 *
 * Extracted mapping logic from EntityRepository.
 */

import type { Entity } from '../../types/kg/entity.types';

/**
 * Convert database row to Entity object
 */
export function mapRowToEntity(row: any): Entity {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    properties:
      typeof row.properties === 'string'
        ? JSON.parse(row.properties)
        : row.properties,
    confidence: row.confidence,
    source: row.source,
    embedding: row.embedding,
    is_current: row.is_current ? 1 : 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at ?? null,
    created_by: row.created_by || '',
    updated_by: row.updated_by || '',
  };
}
