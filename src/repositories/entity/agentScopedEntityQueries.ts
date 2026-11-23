// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent-scoped variants of `EntityQueryRepository` reads (Story 72.5). Each
 * builder returns the SQL a method runs when it is given an
 * `AgentReadScope`; without one the method keeps its own SQL, byte for byte.
 */

import {
  agentCompanyBlindMatchSql,
  agentQueryTokens,
  agentScopedEntitySql,
  type AgentReadScope,
  type SqlFragment,
} from '../../types/kg/agentReadScope';
import { visibleEntityTypeSql } from '../../types/kg/hiddenKinds';

/** `SELECT <columns> FROM entities e WHERE e.id IN (…)` restricted to the scope. */
export function agentScopedByIdsSql(
  columns: string,
  placeholders: string
): string {
  return `SELECT ${columns} FROM entities e WHERE e.id IN (${placeholders}) AND ${agentScopedEntitySql('e')}`;
}

export interface AgentScopedSearchInput {
  query: string;
  entity_types?: string[];
  limit: number;
  offset: number;
  confidence_threshold: number;
}

/**
 * `searchScored` restricted to the scope. D2: a contact whose company is
 * hidden matches only on its name or on its properties without the company
 * keys, every query token.
 */
export function agentScopedSearchScoredSql(
  input: AgentScopedSearchInput,
  scope: AgentReadScope
): SqlFragment {
  const pattern = `%${input.query}%`;
  const blind = agentCompanyBlindMatchSql(
    'e',
    scope,
    agentQueryTokens(input.query)
  );
  let sql = `
      SELECT DISTINCT e.*,
             CASE
               WHEN e.name LIKE ? THEN 10
               WHEN json_extract(e.properties, '$') LIKE ? THEN 5
               ELSE 1
             END as score
      FROM entities e
      WHERE e.is_current = 1
        AND e.confidence >= ?
        AND (e.name LIKE ? OR json_extract(e.properties, '$') LIKE ?)
        AND ${visibleEntityTypeSql('e.type')}
        AND ${agentScopedEntitySql('e')}
        AND ${blind.sql}
    `;
  const params: unknown[] = [
    pattern,
    pattern,
    input.confidence_threshold,
    pattern,
    pattern,
    ...blind.params,
  ];
  if (input.entity_types && input.entity_types.length > 0) {
    sql += ` AND e.type IN (${input.entity_types.map(() => '?').join(',')})`;
    params.push(...input.entity_types);
  }
  sql += ` ORDER BY score DESC, e.name ASC LIMIT ? OFFSET ?`;
  params.push(input.limit, input.offset);
  return { sql, params };
}
