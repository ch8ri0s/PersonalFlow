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
import type {
  EmploymentAsOfView,
  ContactAtCompanyView,
  OnboardingGraphView,
} from '../../types/kg-api-core';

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
  }) => Promise<ServiceResult<any>>;

  /** Get recently visited entities */
  getRecent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => Promise<ServiceResult<any[]>>;

  /** Get frequently visited entities */
  getFrequent: (params?: {
    limit?: number;
    entityType?: 'Contact' | 'Company';
  }) => Promise<ServiceResult<any[]>>;

  /** Clear all navigation history */
  clearHistory: () => Promise<ServiceResult<any>>;

  /** Remove a single entry from navigation history */
  removeEntry: (params: { entityId: string }) => Promise<ServiceResult<any>>;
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
  }) => Promise<ServiceResult<any>>;

  /** Get all saved paths */
  getPaths: () => Promise<ServiceResult<any[]>>;

  /** Get a specific saved path */
  getPath: (params: { pathId: string }) => Promise<ServiceResult<any>>;

  /** Delete a saved path */
  deletePath: (params: { pathId: string }) => Promise<ServiceResult<any>>;

  /** Validate that a saved path's entities still exist */
  validatePath: (params: { pathId: string }) => Promise<ServiceResult<any>>;

  /** Update a saved path's metadata */
  updatePath: (params: {
    pathId: string;
    name?: string;
    notes?: string;
  }) => Promise<ServiceResult<any>>;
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
  }) => Promise<ServiceResult<any>>;

  /** Get a relation by ID */
  get: (id: string) => Promise<ServiceResult<any>>;

  /** Delete a relation by ID */
  delete: (id: string) => Promise<ServiceResult<any>>;

  /** Find relations from an entity with a specific type */
  findRelations: (params: {
    fromEntityId: string;
    relationType: string;
  }) => Promise<ServiceResult<any>>;

  /** Traverse the graph from an entity */
  traverse: (
    entityId: string,
    options?: Record<string, unknown>
  ) => Promise<ServiceResult<any>>;

  /** Get the network around an entity up to N degrees, optionally filtered by relation types */
  network: (
    entityId: string,
    degrees?: number,
    relationTypes?: string[]
  ) => Promise<ServiceResult<any>>;

  /** Query relations with flexible filters */
  query: (params?: {
    from_entity_id?: string | string[];
    to_entity_id?: string | string[];
    relation_type?: string;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<any>>;

  /**
   * Lean edge-list query for the "show all" graph view: relations touching
   * any of the given entity ids (either direction), projected to only the
   * fields the graph renderer consumes (id, endpoints, type, properties).
   * is_current is filtered server-side; capped at `limit`
   * (server default: RelationQueryRepository.GRAPH_EDGE_DEFAULT_LIMIT).
   */
  getGraphEdges: (params: {
    entity_ids: string[];
    limit?: number;
  }) => Promise<ServiceResult<any>>;

  /** Story 56.2 — the employer(s) a contact worked at on a given date. */
  employerAsOf: (params: {
    contactId: string;
    date: string;
  }) => Promise<ServiceResult<EmploymentAsOfView[]>>;

  /** Story 56.2 — contacts at a company on a date (or [date, periodEnd]). */
  contactsAtCompany: (params: {
    companyId: string;
    date: string;
    periodEnd?: string;
  }) => Promise<ServiceResult<ContactAtCompanyView[]>>;

  /**
   * Story 93.2 — the onboarding graph pane's compact read: true totals plus
   * capped contacts, organisations and current works_at links (≤ 10,000).
   */
  getOnboardingGraph: (params?: {
    limit?: number;
  }) => Promise<ServiceResult<OnboardingGraphView>>;
}
