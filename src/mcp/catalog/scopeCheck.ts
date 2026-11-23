// SPDX-License-Identifier: EUPL-1.2
/**
 * The pre-tool id check (Story 72.5): the one function both agent paths run
 * after the gate and before the tool.
 *
 * Every argument an entry declares in `entity_id_args` must name an entity
 * in the call's agent scope; every `relation_id_args` argument must name a
 * current relation whose both endpoints are in scope. Otherwise the tool does
 * not run and the call gets the same untyped not-found text an unknown id
 * gets, so a private or system record is indistinguishable from a missing one.
 */

import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import type { AgentReadService } from '../../services/kg/agentSurface/AgentReadService';
import { recordNotFoundResponse } from '../utils';
import type { AgentToolResult } from './handlerTypes';

/** What an entry declares about its id arguments. */
export interface ScopedArgumentsEntry {
  readonly entity_id_args?: readonly string[];
  readonly relation_id_args?: readonly string[];
}

/** The two reads the check needs. */
export type ScopeCheckReads = Pick<
  AgentReadService,
  'filterInScope' | 'relationInScope'
>;

function declaredValues(
  args: unknown,
  names: readonly string[] | undefined
): string[] {
  if (!names || typeof args !== 'object' || args === null) return [];
  const record = args as Record<string, unknown>;
  return names
    .map((name) => record[name]) // eslint-disable-line security/detect-object-injection -- catalog-declared names
    .filter((value): value is string => typeof value === 'string');
}

/**
 * Null when every declared id is in scope; otherwise the not-found result
 * for the first one that is not.
 */
export async function checkScopedArguments(
  entry: ScopedArgumentsEntry,
  args: unknown,
  reads: ScopeCheckReads,
  scope: AgentReadScope
): Promise<AgentToolResult | null> {
  const entityIds = declaredValues(args, entry.entity_id_args);
  if (entityIds.length > 0) {
    const visible = await reads.filterInScope(scope, entityIds);
    const missing = entityIds.find((id) => !visible.has(id));
    if (missing !== undefined) return recordNotFoundResponse(missing);
  }
  for (const relationId of declaredValues(args, entry.relation_id_args)) {
    if (!(await reads.relationInScope(scope, relationId))) {
      return recordNotFoundResponse(relationId);
    }
  }
  return null;
}
