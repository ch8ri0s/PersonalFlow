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
    // Story 55.1: carry the verification timestamp through the canonical
    // row→Entity map so the Contact projection can surface `lastVerifiedAt`.
    // Whitelisted mappers silently drop unmapped columns — omitting this here
    // would make the field invisible to the renderer despite the column
    // existing (SELECT * returns it).
    last_verified_at: row.last_verified_at ?? undefined,
    // Story 89.5: the recorded "Last contacted" column, for in-memory readers
    // of these entities (the NL `last_interaction_before_days` filter).
    last_interaction_at: row.last_interaction_at ?? undefined,
    deleted_at: row.deleted_at ?? null,
    created_by: row.created_by || '',
    updated_by: row.updated_by || '',
  };
}
