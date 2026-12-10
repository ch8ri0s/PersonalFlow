// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityTransformer - Converts database rows to entity objects
 * Extracted from RelationshipNetworkService to reduce complexity
 */

import { sqliteToBool } from '../../../../utils/sqliteBooleans';

/**
 * Converts a database row to an Entity object
 *
 * @param row - Database row from entities table
 * @returns Entity object with all properties
 */
export function rowToEntity(row: any): any {
  const properties = row.properties ? JSON.parse(row.properties) : {};

  return {
    id: row.id,
    type: row.type,
    name: row.name,
    properties,
    embedding: row.embedding,
    confidence: row.confidence,
    source: row.source,
    source_metadata: properties.source_metadata,
    is_encrypted: Boolean(row.is_encrypted),
    encryption_key_id: row.encryption_key_id,
    valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
    valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
    is_current: sqliteToBool(row.is_current),
    created_at: row.created_at ? new Date(row.created_at) : undefined,
    updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
    created_by: row.created_by,
    updated_by: row.updated_by,
    // Story 89.5: the recorded "Last contacted" column (NL recency filter on
    // graph results).
    last_interaction_at: row.last_interaction_at ?? undefined,
  };
}

/**
 * Converts a database row to a Relation object
 *
 * @param row - Database row with relation fields
 * @returns Relation object with all properties
 */
export function rowToRelation(row: any): any {
  const properties = row.props ? JSON.parse(row.props) : {};

  return {
    id: row.relation_id,
    from_entity_id: row.from_id,
    to_entity_id: row.to_id,
    relation_type: row.type,
    properties,
    strength: properties.strength,
    confidence: row.confidence,
    source: row.source,
    // valid_from column dropped by migration 20260712000000 (Story 56.1) —
    // the CTE no longer projects it. valid_to is the live supersede timestamp.
    valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
    is_current: sqliteToBool(row.is_current),
    created_at: row.created_at ? new Date(row.created_at) : undefined,
    updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
    created_by: row.created_by,
  };
}
