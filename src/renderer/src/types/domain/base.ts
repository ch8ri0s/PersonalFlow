// SPDX-License-Identifier: EUPL-1.2
/**
 * Base Domain Types
 *
 * Common types shared across all domain entities.
 * All frontend types use camelCase naming convention.
 */

/**
 * Entity identifier (always string UUID)
 */
export type EntityId = string;

/**
 * Base entity with common fields (camelCase frontend format)
 */
export interface BaseEntity {
  id: EntityId;
  createdAt: string;
  updatedAt: string;
}

/**
 * Entity with optional source tracking
 */
export interface TrackedEntity extends BaseEntity {
  source?: string;
  tags?: string[];
}

/**
 * Standard service result wrapper matching backend ServiceResult pattern.
 * All IPC and domain service methods return this type.
 */
export interface ServiceResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
  message?: string;
}

/**
 * Pagination parameters for list operations
 */
export interface PaginationParams {
  limit?: number;
  offset?: number;
}

/**
 * Sort parameters for list operations
 */
export interface SortParams {
  field: string;
  direction: 'asc' | 'desc';
}

/**
 * Common list query parameters
 */
export interface ListQueryParams extends PaginationParams {
  sort?: SortParams[];
  filters?: Record<string, unknown>;
}

/**
 * Paginated list result
 */
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  hasMore: boolean;
  limit: number;
  offset: number;
}

/**
 * Search parameters for querying entities
 */
export interface SearchParams {
  query?: string;
  page?: number;
  limit?: number;
  sort?: string;
  order?: 'asc' | 'desc';
  [key: string]: unknown;
}

/**
 * Generic API response wrapper
 */
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
