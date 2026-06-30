// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared utility to extract entities from EntityQueryResult
 * Handles both EntityQueryResult format and direct array format
 */
import type { Entity } from '../services/kg/EntityService.types';
import type { ServiceResult } from '../utils/ServiceResultBuilder';

interface EntityQueryResultShape {
  entities: Entity[];
  total?: number;
  limit?: number;
  offset?: number;
}

export function extractEntitiesFromResult(
  result: ServiceResult<EntityQueryResultShape | Entity[]>
): Entity[] {
  if (!result || !result.data) return [];

  const data = result.data;

  // Handle direct array format
  if (Array.isArray(data)) {
    return data;
  }

  // Handle EntityQueryResult structure: {entities, total, limit, offset}
  if (data.entities && Array.isArray(data.entities)) {
    return data.entities;
  }

  return [];
}
