// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge Graph Entity Types
 * Centralized type definitions for all KG entities
 * Backend convention: snake_case for database operations
 */

import type { FieldUpdateSource } from './fieldUpdate.types';
import type { Relation } from '../../services/kg/RelationshipService.types';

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
  // Task entities (M9): hidden from graph views, path finding, dedup and search
  | 'Task'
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
  /**
   * @deprecated Column dropped by migration 20260712000000 (Story 56.1 /
   * ADR-015) — always `undefined`. Kept on the type only because several
   * legacy row mappers still assign it; do not read it.
   */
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
  /**
   * Story 55.1: timestamp of the last real verification event (LinkedIn
   * embedded-tab check/apply, capture apply, explicit "mark verified").
   * Moves independently of `updated_at` — a generic edit MUST NOT touch it.
   * Deliberately NOT part of `EntityUpdateData`: the only writer is the
   * dedicated `markVerified` path, never the generic update allowlist.
   */
  last_verified_at?: string;
  /**
   * Story 55.5: timestamp of the most-recent durable interaction, denormalized
   * from `contact_interactions`. Maintained by a single MAX-guarded UPDATE in
   * `ContactInteractionRepository.recordInteraction` and backed by
   * `idx_entities_last_interaction`. NULL = never interacted (sorts last).
   * Drives the LIVE `sort=last_interaction` on `kg:entity:getByType`.
   * Story 89.5: counts only recorded sources (the user or an assistant) —
   * hidden-source rows (Gmail, Calendar) never feed it.
   */
  last_interaction_at?: string;
  /** Story 55.5: `interaction_type` of the most-recent interaction (`'email'` / `'meeting'`). */
  last_interaction_type?: string;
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
  /** Recorded on `field_update` observations (Story 40.2; default 'system'). */
  source?: FieldUpdateSource;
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
  /**
   * Story 55.3: "unverified ≥ 6 months (incl. never-verified NULL)". When true,
   * matches entities whose `last_verified_at` is NULL OR older than
   * {@link verification_stale_before}. The live-path staleness filter/tile.
   */
  verification_stale?: boolean;
  /**
   * Story 55.3: the ISO cutoff bound for {@link verification_stale}. Defaults
   * to `stalenessCutoffIso(new Date())` when omitted but the flag is set.
   */
  verification_stale_before?: string;
  /**
   * Contacts-page company filter (`?company=` URL param): match entities with
   * a `works_at` relation row (relation `is_current = 1`) to this company.
   * Same "works at company X" semantics as `company:getContacts` — employment
   * currency in relation properties is NOT consulted, so former employees
   * (row still current) match, mirroring the company detail Contacts tab.
   */
  company_id?: string;
  /**
   * Story 95.3 — contacts-page "People I know" filter (`?known=1`): keep
   * entities with a current, undeleted `knows` relation from the `User`
   * entity ("I know them"). Ended markers do not match.
   */
  known_personally?: boolean;
  /**
   * DW-180 / #788: fail-closed mode for {@link properties}. By default a
   * `properties` key outside the builder's `ALLOWED_JSON_PATHS` is dropped
   * with a warning, which WIDENS the result set. When true, such a key makes
   * the query fail (`success: false`) instead. Set it on destructive and
   * count-before-delete callers, where a widened match would erase or count
   * the wrong rows. Applies to both `buildEntityQuery` and `countEntities`,
   * since both build the WHERE clause from this filter.
   */
  strict_properties?: boolean;
}

export interface EntityQueryOptions {
  limit?: number;
  offset?: number;
  order_by?: string;
  order_direction?: 'ASC' | 'DESC';
  include_deleted?: boolean;
  /**
   * Hydrate `entities.embedding` (a ~3 KB float32 BLOB per row). Off by
   * default: list paths never read it, and the graph's lightweight load ships
   * the raw rows over IPC. Opt in only when the caller reads
   * `entity.embedding` (dedup scoring, semantic reuse).
   */
  include_embedding?: boolean;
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
  order_by?:
    'name' | 'company' | 'last_interaction' | 'strength' | 'created_at';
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
  relations: Relation[];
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
