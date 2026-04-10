// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph/Network IPC Operations
 *
 * Type definitions for navigation, bookmark, and relation IPC operations.
 * These types ensure compile-time safety for graph-related IPC calls.
 *
 * Architecture Correction Step 4.5
 */

import type { ServiceResult } from '../createIPCClient';

// =============================================================================
// Navigation Direct Operations (window.kg.navigation.*)
// =============================================================================

/**
 * Navigation operations for tracking entity visits and retrieving history.
 * Channel: window.kg.navigation.${methodName}
 */
export interface NavigationDirectOperations {
  /** Track a visit to an entity */
  trackVisit: (params: {
    entityId: string;
    entityType: 'Contact' | 'Company';
    entityName?: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Get recently visited entities */
  getRecent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => Promise<ServiceResult<unknown>>;

  /** Get frequently visited entities */
  getFrequent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => Promise<ServiceResult<unknown>>;

  /** Clear all navigation history */
  clearHistory: () => Promise<ServiceResult<unknown>>;

  /** Remove a single entry from navigation history */
  removeEntry: (params: {
    entityId: string;
  }) => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// Bookmark Direct Operations (window.kg.bookmark.*)
// =============================================================================

/**
 * Bookmark operations for saving and managing graph traversal paths.
 * Channel: window.kg.bookmark.${methodName}
 */
export interface BookmarkDirectOperations {
  /** Save a graph traversal path */
  savePath: (params: {
    path: string[];
    name?: string;
    notes?: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Get all saved paths */
  getPaths: () => Promise<ServiceResult<unknown>>;

  /** Get a specific saved path */
  getPath: (params: { pathId: string }) => Promise<ServiceResult<unknown>>;

  /** Delete a saved path */
  deletePath: (params: { pathId: string }) => Promise<ServiceResult<unknown>>;

  /** Validate that a saved path's entities still exist */
  validatePath: (params: { pathId: string }) => Promise<ServiceResult<unknown>>;

  /** Update a saved path's metadata */
  updatePath: (params: {
    pathId: string;
    name?: string;
    notes?: string;
  }) => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// Relation Direct Operations (window.kg.relation.*)
// =============================================================================

/**
 * Relation operations for managing entity relationships and graph traversal.
 * Channel: window.kg.relation.${methodName}
 */
export interface RelationDirectOperations {
  /** Create a new relation between entities */
  create: (params: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;

  /** Get a relation by ID */
  get: (id: string) => Promise<ServiceResult<unknown>>;

  /** Delete a relation by ID */
  delete: (id: string) => Promise<ServiceResult<unknown>>;

  /** Find relations from an entity with a specific type */
  findRelations: (params: {
    fromEntityId: string;
    relationType: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Traverse the graph from an entity */
  traverse: (
    entityId: string,
    options?: Record<string, unknown>
  ) => Promise<ServiceResult<unknown>>;

  /** Get the network around an entity up to N degrees */
  network: (
    entityId: string,
    degrees?: number
  ) => Promise<ServiceResult<unknown>>;

  /** Query relations with flexible filters */
  query: (params: {
    from_entity_id?: string | string[];
    to_entity_id?: string | string[];
    relation_type?: string;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<unknown>>;
}
