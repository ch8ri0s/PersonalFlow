// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge Graph Entity Types
 * Centralized type definitions for all KG entities
 * Backend convention: snake_case for database operations
 */

import type { Relation as CanonicalRelation } from '../../services/kg/RelationshipService.types';

export type EntityType =
  // Core entities
  | 'User'
  | 'Contact'
  | 'Company'
  | 'Tag'
  // Contact method entities
  | 'Email'
  | 'Phone'
  | 'SocialProfile'
  // Interaction entities
  | 'Meeting'
  | 'Call'
  | 'Note'
  | 'Activity'
  // Configuration entities
  | 'Setting'
  | 'Preference'
  | 'Consent'
  | 'Integration'
  // Sync state entities
  | 'SyncState'
  | 'SyncConfig'
  // Platform entities
  | 'VideoConferencePlatform'
  | 'EmailProvider'
  // Bookmark entities (Story 3-9)
  | 'SavedPath'
  // Audit entities (Story 6-4)
  | 'AuditLog';

export interface Entity {
  id: string;
  type: EntityType;
  name: string | null;
  properties: Record<string, any> | null;
  embedding?: Buffer;

  // Knowledge Graph metadata
  confidence: number;
  source?: string;

  // Encryption
  is_encrypted?: number;
  encryption_key_id?: string;

  // Temporal
  valid_from?: string;
  valid_to?: string;
  is_current: number;

  // Audit
  /**
   * Persistence timestamps (ISO 8601). Always populated by the repository layer
   * at runtime; declared optional for forward compatibility with synthetic
   * entities (e.g. test fixtures, in-memory mocks).
   */
  created_at?: string;
  updated_at?: string;
  deleted_at: string | null;
  created_by?: string;
  updated_by?: string;
}

export interface Relation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: Record<string, any> | null;

  // Metadata
  confidence: number;
  source?: string;

  // Temporal
  is_current: number;
  valid_from?: string;
  valid_to?: string;

  // Audit
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface EntityCreateData {
  [key: string]: any;
}

export interface EntityUpdateData {
  properties?: Record<string, any>;
  name?: string;
  confidence?: number;
}

// Single entity operation options
export interface CreateEntityOptions {
  type: EntityType;
  name?: string;
  data: EntityCreateData;
  confidence?: number;
  source?: string;
  userId?: string;
}

export interface UpdateEntityOptions {
  id: string;
  name?: string;
  data?: EntityUpdateData;
  confidence?: number;
  userId?: string;
}

export interface EntityQueryFilter {
  type?: EntityType | EntityType[];
  properties?: Record<string, any>;
  created_after?: Date;
  created_before?: Date;
  updated_after?: Date;
  updated_before?: Date;
  confidence_min?: number;
  confidence_max?: number;
  is_current?: boolean;
}

export interface EntityQueryOptions {
  limit?: number;
  offset?: number;
  order_by?: string;
  order_direction?: 'ASC' | 'DESC';
  include_deleted?: boolean;
}

export interface EntityQueryResult {
  entities: Entity[];
  total: number;
  limit: number;
  offset: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings?: string[];
}

export interface ContactListOptions {
  search?: string;
  company_id?: string;
  has_email?: boolean;
  has_phone?: boolean;
  tag?: string;
  order_by?: 'name' | 'company' | 'last_interaction' | 'created_at';
  order_direction?: 'ASC' | 'DESC';
  limit?: number;
  offset?: number;
}

export interface ContactListResult {
  contacts: ContactListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface ContactListItem {
  contact_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  primary_email: string | null;
  primary_phone: string | null;
  company_name: string | null;
  company_id: string | null;
  job_title: string | null;
  last_interaction_date: string | null;
  interaction_count: number;
  tags: string[];
  confidence: number;
}

export interface ContactListStats {
  total_contacts: number;
  with_email: number;
  with_phone: number;
  with_company: number;
  cache_size: number;
  last_refreshed: string | null;
}

export interface CacheStats {
  size: number;
  hits: number;
  misses: number;
  hitRate: number;
  maxSize?: number;
}

export interface EntityHistoryEntry {
  id: string;
  entity_id: string;
  operation: 'create' | 'update' | 'delete';
  changes: Record<string, any>;
  created_at: string;
}

export interface EntityWithRelations {
  entity: Entity;
  relations: CanonicalRelation[];
}

// Batch operation types
export interface BatchCreateOptions {
  entities: Array<{
    type: EntityType;
    data: EntityCreateData;
  }>;
  stopOnError?: boolean;
}

export interface BatchUpdateOptions {
  updates: Array<{
    id: string;
    data: EntityUpdateData;
  }>;
  stopOnError?: boolean;
}

export interface BatchDeleteOptions {
  ids: string[];
  stopOnError?: boolean;
}

export interface BatchGetOptions {
  ids: string[];
}

export interface BatchResult<T> {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ index: number; id?: string; error: string }>;
  results: T[];
}

/**
 * Result of a cascade delete operation
 * Includes counts of all cascaded deletions for undo capability
 */
export interface DeleteEntityResult {
  /** Whether the entity was successfully deleted */
  deleted: boolean;
  /** ID of the deleted entity */
  entityId: string;
  /** Timestamp of deletion (ISO string) */
  deletedAt: string;
  /** Counts of cascaded soft-deletes */
  cascadeCounts: {
    /** Number of relations soft-deleted */
    relations: number;
    /** Number of observations soft-deleted */
    observations: number;
  };
  /** Token for undo operation (valid for 10 seconds) */
  restoreToken?: string;
}
