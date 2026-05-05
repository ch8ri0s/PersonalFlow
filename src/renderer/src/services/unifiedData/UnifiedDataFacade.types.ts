// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for UnifiedDataService.
 *
 * Phase 2.3a split — relocated from
 * `src/renderer/src/services/UnifiedDataService.ts`. The legacy file
 * re-exports these so existing import paths keep working.
 */

export type EntityType =
  | 'contact'
  | 'company'
  | 'interaction'
  | 'entity'
  | 'observation'
  | 'relation';

export type QueryOperation =
  | 'get'
  | 'create'
  | 'update'
  | 'delete'
  | 'search'
  | 'companyConfirmation';

export interface UnifiedQuery {
  entityType: EntityType;
  operation: QueryOperation;
  id?: string;
  filters?: Record<string, any>;
  relations?: string[];
  data?: any;
  searchTerm?: string;
  sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
  limit?: number;
  offset?: number;
}

export interface QueryResult<T = any> {
  success: boolean;
  data: T;
  error?: string;
  meta?: {
    total?: number;
    count?: number;
    page?: number;
  };
}

export interface Change {
  entityType: EntityType;
  operation: 'created' | 'updated' | 'deleted';
  entityId: string;
  data?: any;
}
