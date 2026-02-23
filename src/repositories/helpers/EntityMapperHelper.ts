// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Mapper Helper
 *
 * Extracted mapping logic from EntityRepository.
 */

import type { Entity } from '../interfaces/IEntityRepository';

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
    encrypted_properties: row.encrypted_properties,
    embedding: row.embedding,
    is_current: Boolean(row.is_current),
    created_at: new Date(row.created_at),
    updated_at: new Date(row.updated_at),
    created_by: row.created_by || '',
    updated_by: row.updated_by || '',
  };
}
