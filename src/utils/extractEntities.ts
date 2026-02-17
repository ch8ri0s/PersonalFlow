/**
 * Shared utility to extract entities from EntityQueryResult
 * Handles both EntityQueryResult format and direct array format
 */
import type { Entity } from '../services/kg/EntityService.types';
import type { ServiceResult } from '../types/services';

export function extractEntitiesFromResult(result: ServiceResult<any>): Entity[] {
  if (!result || !result.data) return [];

  // Handle EntityQueryResult structure: {entities, total, limit, offset}
  if (result.data.entities && Array.isArray(result.data.entities)) {
    return result.data.entities;
  }

  // Handle direct array format
  if (Array.isArray(result.data)) {
    return result.data;
  }

  return [];
}
