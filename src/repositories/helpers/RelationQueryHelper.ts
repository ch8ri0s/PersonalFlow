// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation Query Builder Helper
 *
 * Extracted query building logic from RelationRepository to reduce complexity.
 * Handles depth-optimized network queries and recursive CTE generation.
 * Every hop leaves out the User → contact "I know them" marker (Story 95.3).
 */

import { notKnownPersonallyMarkerSql } from '../../types/kg/hiddenKinds';

/**
 * Build SQL for depth-1 network query (single JOIN)
 */
export function buildDepth1Query(
  entityId: string,
  relationTypes?: string[]
): { sql: string; params: any[] } {
  const params: any[] = [entityId];

  let sql = `
    SELECT
      r.from_entity_id as entity_id,
      r.relation_type as relation_type,
      r.properties as relation_properties,
      e.id as related_entity_id,
      e.type as related_entity_type,
      e.name as related_entity_name,
      e.properties as related_entity_properties
    FROM relations r
    JOIN entities e ON r.to_entity_id = e.id
    WHERE r.from_entity_id = ?
      AND r.is_current = 1
      AND e.is_current = 1
      AND ${notKnownPersonallyMarkerSql('r')}
  `;

  if (relationTypes && relationTypes.length > 0) {
    const placeholders = relationTypes.map(() => '?').join(', ');
    sql += ` AND r.relation_type IN (${placeholders})`;
    params.push(...relationTypes);
  }

  sql += ' ORDER BY r.created_at DESC';

  return { sql, params };
}

/**
 * Build SQL for depth-2 network query (two-hop JOIN)
 */
export function buildDepth2Query(
  entityId: string,
  relationTypes?: string[]
): { sql: string; params: any[] } {
  const params: any[] = [entityId];

  let sql = `
    SELECT
      r1.from_entity_id as entity_id,
      r1.relation_type || ' -> ' || r2.relation_type as relation_type,
      json_object('hop1', r1.properties, 'hop2', r2.properties) as relation_properties,
      e2.id as related_entity_id,
      e2.type as related_entity_type,
      e2.name as related_entity_name,
      e2.properties as related_entity_properties
    FROM relations r1
    JOIN entities e1 ON r1.to_entity_id = e1.id
    JOIN relations r2 ON e1.id = r2.from_entity_id
    JOIN entities e2 ON r2.to_entity_id = e2.id
    WHERE r1.from_entity_id = ?
      AND r1.is_current = 1
      AND e1.is_current = 1
      AND r2.is_current = 1
      AND e2.is_current = 1
      AND ${notKnownPersonallyMarkerSql('r1')}
      AND ${notKnownPersonallyMarkerSql('r2')}
  `;

  if (relationTypes && relationTypes.length > 0) {
    const placeholders = relationTypes.map(() => '?').join(', ');
    sql += ` AND (r1.relation_type IN (${placeholders}) OR r2.relation_type IN (${placeholders}))`;
    params.push(...relationTypes, ...relationTypes);
  }

  sql += ' ORDER BY r1.created_at DESC, r2.created_at DESC';

  return { sql, params };
}

/**
 * Build SQL for recursive CTE traversal (depth 3+)
 */
export function buildRecursiveCTEQuery(
  entityId: string,
  depth: number,
  relationTypes?: string[]
): { sql: string; params: any[] } {
  const params: any[] = [entityId];

  let sql = `
    WITH RECURSIVE network(
      relation_id,
      from_id,
      to_id,
      relation_type,
      properties,
      confidence,
      source,
      created_at,
      updated_at,
      created_by,
      updated_by,
      path,
      depth
    ) AS (
      /* Base case: direct relations from starting entity */
      SELECT
        r.id,
        r.from_entity_id,
        r.to_entity_id,
        r.relation_type,
        r.properties,
        r.confidence,
        r.source,
        r.created_at,
        r.updated_at,
        r.created_by,
        r.updated_by,
        json_array(r.from_entity_id, r.to_entity_id) as path,
        1 as depth
      FROM relations r
      WHERE r.from_entity_id = ?
        AND r.is_current = 1
        AND ${notKnownPersonallyMarkerSql('r')}
  `;

  if (relationTypes && relationTypes.length > 0) {
    const placeholders = relationTypes.map(() => '?').join(', ');
    sql += ` AND r.relation_type IN (${placeholders})`;
    params.push(...relationTypes);
  }

  sql += `
      UNION ALL

      /* Recursive case: follow relations */
      SELECT
        r.id,
        r.from_entity_id,
        r.to_entity_id,
        r.relation_type,
        r.properties,
        r.confidence,
        r.source,
        r.created_at,
        r.updated_at,
        r.created_by,
        r.updated_by,
        json_insert(n.path, '$[#]', r.to_entity_id) as path,
        n.depth + 1
      FROM relations r
      JOIN network n ON r.from_entity_id = n.to_id
      WHERE r.is_current = 1
        AND ${notKnownPersonallyMarkerSql('r')}
        AND n.depth < ?
        /* Cycle detection: ensure we don't revisit nodes */
        AND NOT EXISTS (
          SELECT 1 FROM json_each(n.path)
          WHERE json_each.value = r.to_entity_id
        )
  `;

  params.push(depth);

  if (relationTypes && relationTypes.length > 0) {
    const placeholders = relationTypes.map(() => '?').join(', ');
    sql += ` AND r.relation_type IN (${placeholders})`;
    params.push(...relationTypes);
  }

  sql += `
    )
    SELECT * FROM network
    ORDER BY depth ASC, from_id ASC
  `;

  return { sql, params };
}
