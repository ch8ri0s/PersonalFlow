// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityNetworkQueryBuilder - Builds CTE queries for entity network traversal
 * Extracted from RelationshipNetworkService to reduce complexity
 */

import type { NetworkTraversalOptions } from '../../RelationshipService.types';
import {
  notKnownPersonallyMarkerSql,
  visibleEntityTypeSql,
  visibleRelationTypeSql,
} from '../../../../types/kg/hiddenKinds';

export interface EntityNetworkQuery {
  query: string;
  params: any[];
}

/**
 * Builds a recursive CTE query for entity network traversal
 *
 * @param entityId - Starting entity ID
 * @param maxDepth - Maximum depth to traverse
 * @param options - Additional filtering and traversal options
 * @returns Query string and parameters
 */
export function buildEntityNetworkQuery(
  entityId: string,
  maxDepth: number,
  options?: NetworkTraversalOptions
): EntityNetworkQuery {
  const basePart = buildBasePart();
  const queryParams = buildQueryParams(entityId, maxDepth, options);
  const relationFilter = buildRelationTypeFilter(options, queryParams);
  const finalSelect = buildFinalSelect(options, queryParams);

  const query = `${basePart}${relationFilter}${finalSelect}`;

  return { query, params: queryParams };
}

function buildBasePart(): string {
  return `
      WITH RECURSIVE network(entity_id, depth, path, relation_type, from_entity_id, to_entity_id, relation_properties, relation_is_current) AS (
        -- Base case: starting entity
        SELECT
          e.id as entity_id,
          0 as depth,
          json_array(e.id) as path,
          NULL as relation_type,
          NULL as from_entity_id,
          NULL as to_entity_id,
          NULL as relation_properties,
          NULL as relation_is_current
        FROM entities e
        WHERE e.id = ? AND e.is_current = 1

        UNION ALL

        -- Recursive case: traverse relationships in BOTH directions.
        -- Directed relations are stored one way (works_at: contact→company,
        -- tagged_with: contact→tag), so expanding a Company or Tag node must
        -- follow incoming edges too. The doubled UNION ALL subquery lets each
        -- arm use its own index (from_entity_id / to_entity_id) instead of an
        -- OR join that would defeat both. The original edge orientation
        -- (from_entity_id/to_entity_id) is preserved for consumers.
        SELECT
          r.neighbor_id as entity_id,
          n.depth + 1 as depth,
          json_insert(n.path, '$[#]', r.neighbor_id) as path,
          r.relation_type,
          r.from_entity_id,
          r.to_entity_id,
          r.properties as relation_properties,
          r.is_current as relation_is_current
        FROM network n
        JOIN (
          SELECT from_entity_id AS anchor_id, to_entity_id AS neighbor_id,
                 relation_type, properties, is_current, from_entity_id, to_entity_id
          FROM relations
          UNION ALL
          SELECT to_entity_id AS anchor_id, from_entity_id AS neighbor_id,
                 relation_type, properties, is_current, from_entity_id, to_entity_id
          FROM relations
        ) r ON r.anchor_id = n.entity_id
        JOIN entities e ON e.id = r.neighbor_id
        WHERE
          n.depth < ?
          AND r.is_current = 1
          AND e.is_current = 1
          AND ${visibleRelationTypeSql('r.relation_type')}
          AND ${notKnownPersonallyMarkerSql('r')}
          AND ${visibleEntityTypeSql('e.type')}
          -- Cycle detection: prevent revisiting nodes in the current path
          AND NOT EXISTS (
            SELECT 1 FROM json_each(n.path)
            WHERE value = r.neighbor_id
          )
    `;
}

// No separate recursive part needed - included in base part
// Keeping this function for future extensibility
// function buildRecursivePart(): string {
//   return '';
// }

function buildQueryParams(
  entityId: string,
  maxDepth: number,
  _options?: NetworkTraversalOptions
): any[] {
  return [entityId, maxDepth];
}

function buildRelationTypeFilter(
  options: NetworkTraversalOptions | undefined,
  queryParams: any[]
): string {
  if (!options?.relationTypes || options.relationTypes.length === 0) {
    return '';
  }

  const relationPlaceholders = options.relationTypes.map(() => '?').join(',');
  queryParams.push(...options.relationTypes);
  return ` AND r.relation_type IN (${relationPlaceholders})`;
}

function buildFinalSelect(
  _options: NetworkTraversalOptions | undefined,
  queryParams: any[]
): string {
  let query = `
      )
      SELECT DISTINCT
        e.*,
        n.depth,
        n.relation_type,
        n.from_entity_id,
        n.to_entity_id,
        n.relation_properties,
        n.relation_is_current,
        n.path
      FROM network n
      JOIN entities e ON e.id = n.entity_id
    `;

  if (_options?.entityTypes && _options.entityTypes.length > 0) {
    const entityPlaceholders = _options.entityTypes.map(() => '?').join(',');
    query += ` WHERE e.type IN (${entityPlaceholders})`;
    queryParams.push(..._options.entityTypes);
  }

  query += ` ORDER BY n.depth, e.created_at DESC`;

  return query;
}
