// SPDX-License-Identifier: EUPL-1.2
/**
 * NetworkCTEQueryBuilder - Builds recursive CTE queries for network traversal
 * Extracted from RelationshipNetworkService to reduce complexity
 */

import type { NetworkQueryOptions } from '../../RelationshipService.types';
import {
  notKnownPersonallyMarkerSql,
  visibleRelationTypeSql,
} from '../../../../types/kg/hiddenKinds';

export interface CTEQueryResult {
  cteQuery: string;
  params: any[];
}

/**
 * Builds a recursive CTE query for network traversal
 * Supports outgoing, incoming, and bidirectional traversal
 *
 * @param options - Network query options (entity_id, depth, direction, relation_types)
 * @param maxDepth - Maximum depth to traverse
 * @param direction - Direction to traverse: 'incoming', 'outgoing', or 'both'
 * @returns Query string and parameters for prepared statement
 */
export function buildNetworkCTEQuery(
  options: NetworkQueryOptions,
  maxDepth: number,
  direction: 'incoming' | 'outgoing' | 'both'
): CTEQueryResult {
  const baseCTE = buildBaseCTE();
  const recursiveCTE = buildRecursiveCTE(direction, maxDepth);
  const params = buildParams(options, maxDepth);
  const filtering = buildRelationTypeFilter(options);
  const selectClause = buildSelectClause();

  const cteQuery = `${baseCTE}${recursiveCTE}${filtering}${selectClause}`;

  return { cteQuery, params };
}

/**
 * Builds the base case for the recursive CTE
 */
function buildBaseCTE(): string {
  return `
      WITH RECURSIVE network(entity_id, relation_id, from_id, to_id, type, props, confidence, source, valid_to, is_current, created_at, updated_at, created_by, depth) AS (
        -- Base case: starting entity (no relations yet)
        SELECT
          ? as entity_id,
          NULL as relation_id,
          NULL as from_id,
          NULL as to_id,
          NULL as type,
          NULL as props,
          NULL as confidence,
          NULL as source,
          NULL as valid_to,
          NULL as is_current,
          NULL as created_at,
          NULL as updated_at,
          NULL as created_by,
          0 as depth

        UNION ALL

        -- Recursive case: follow relationships based on direction
        SELECT
    `;
}

/**
 * Builds the recursive case based on traversal direction
 */
function buildRecursiveCTE(
  direction: 'incoming' | 'outgoing' | 'both',
  _maxDepth: number
): string {
  const directionClause = getDirectionClause(direction);

  return `${directionClause}
        WHERE n.depth < ?
          AND r.is_current = 1
          AND ${visibleRelationTypeSql('r.relation_type')}
          AND ${notKnownPersonallyMarkerSql('r')}
      `;
}

/**
 * Gets the direction-specific SELECT clause
 */
function getDirectionClause(
  direction: 'incoming' | 'outgoing' | 'both'
): string {
  const relationFields = getRelationFields();

  if (direction === 'outgoing') {
    return `
          r.to_entity_id as entity_id,
          ${relationFields}
        FROM network n
        JOIN relations r ON r.from_entity_id = n.entity_id`;
  }

  if (direction === 'incoming') {
    return `
          r.from_entity_id as entity_id,
          ${relationFields}
        FROM network n
        JOIN relations r ON r.to_entity_id = n.entity_id`;
  }

  // 'both' direction
  return `
          CASE
            WHEN r.from_entity_id = n.entity_id THEN r.to_entity_id
            ELSE r.from_entity_id
          END as entity_id,
          ${relationFields}
        FROM network n
        JOIN relations r ON (r.from_entity_id = n.entity_id OR r.to_entity_id = n.entity_id)`;
}

/**
 * Returns all relation fields for SELECT clause
 * Prevents N+1 queries by fetching all data in CTE
 */
function getRelationFields(): string {
  return `r.id as relation_id,
          r.from_entity_id as from_id,
          r.to_entity_id as to_id,
          r.relation_type as type,
          r.properties as props,
          r.confidence as confidence,
          r.source as source,
          r.valid_to as valid_to,
          r.is_current as is_current,
          r.created_at as created_at,
          r.updated_at as updated_at,
          r.created_by as created_by,
          n.depth + 1 as depth`;
}

/**
 * Builds parameters array for the query
 */
function buildParams(options: NetworkQueryOptions, maxDepth: number): any[] {
  const params: any[] = [options.entity_id, maxDepth];

  if (options.relation_types && options.relation_types.length > 0) {
    params.push(...options.relation_types);
  }

  return params;
}

/**
 * Builds relation type filtering clause
 */
function buildRelationTypeFilter(options: NetworkQueryOptions): string {
  if (!options.relation_types || options.relation_types.length === 0) {
    return '';
  }

  const placeholders = options.relation_types.map(() => '?').join(',');
  return ` AND r.relation_type IN (${placeholders})`;
}

/**
 * Builds the final SELECT clause to retrieve results
 */
function buildSelectClause(): string {
  return `
      )
      SELECT DISTINCT
        relation_id,
        from_id,
        to_id,
        type,
        props,
        confidence,
        source,
        valid_to,
        is_current,
        created_at,
        updated_at,
        created_by
      FROM network
      WHERE relation_id IS NOT NULL
    `;
}
