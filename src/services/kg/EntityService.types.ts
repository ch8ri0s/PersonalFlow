// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityService Type Exports
 *
 * This file provides backward-compatible type exports for code that previously
 * imported types from EntityService.ts.
 *
 * All types are now centralized in src/types/kg/entity.types.ts following
 * PersonalFlow's Knowledge Graph architecture.
 *
 * Usage:
 * ```typescript
 * // For type-only imports (production code)
 * import type { Entity, EntityType } from '../services/kg/EntityService.types';
 *
 * // For actual service usage (tests)
 * import { EntityServiceFacade as EntityService } from '../services/kg/EntityServiceFacade';
 * ```
 */

// Re-export the canonical KG types so legacy importers from
// 'services/kg/EntityService.types' keep resolving.
import type {
  EntityType,
  Entity,
  EntityCreateData,
  EntityUpdateData,
  CreateEntityOptions,
  UpdateEntityOptions,
  EntityQueryFilter,
  EntityQueryOptions,
  EntityQueryResult,
  ValidationResult,
  ContactListOptions,
  ContactListResult,
  ContactListItem,
  ContactListStats,
  CacheStats,
  EntityHistoryEntry,
  EntityWithRelations,
  BatchCreateOptions,
  BatchUpdateOptions,
  BatchDeleteOptions,
  BatchGetOptions,
  BatchResult,
  DeleteEntityResult,
} from '../../types/kg/entity.types';
import type { Relation } from './RelationshipService.types';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import type { TypedEventHandler } from './events/BaseTypedEventEmitter';

// Re-export all types for backward compatibility
export type {
  EntityType,
  Entity,
  Relation,
  EntityCreateData,
  EntityUpdateData,
  CreateEntityOptions,
  UpdateEntityOptions,
  EntityQueryFilter,
  EntityQueryOptions,
  EntityQueryResult,
  ValidationResult,
  ContactListOptions,
  ContactListResult,
  ContactListItem,
  ContactListStats,
  CacheStats,
  EntityHistoryEntry,
  EntityWithRelations,
  BatchCreateOptions,
  BatchUpdateOptions,
  BatchDeleteOptions,
  BatchGetOptions,
  BatchResult,
  DeleteEntityResult,
  ServiceResult,
};

/**
 * EntityService — structural public contract for EntityServiceFacade.
 *
 * Defined as a hand-written interface (not a `= EntityServiceFacade` class
 * alias) so this module stays a dependency leaf and does NOT import the facade
 * implementation — that alias was a load-bearing edge in a large import cycle
 * across the services/repositories/types layer.
 *
 * Drift is prevented structurally, not by hand: `EntityServiceFacade implements
 * EntityService`, so the build fails if the facade ever stops satisfying this
 * contract. The interface is intentionally the subset of the facade surface
 * that typed consumers rely on — add members here as needed and the
 * `implements` clause verifies the facade provides them.
 *
 * `initialize`/`isInitialized` are inherited from BaseService.
 */
export type EntityEventType = 'created' | 'updated' | 'deleted';

export interface EntityEventPayload {
  entity: Entity;
  oldEntity?: Entity; // Required for 'updated', present where meaningful for 'deleted'
  metadata?: Record<string, any>;
  userId?: string;
  timestamp: Date;
}

export type EntityEventHandler = TypedEventHandler<EntityEventPayload>;

/**
 * DW-335: why an entity is deleted. `'merge'` marks a duplicate retired by a
 * merge (its data lives on in the survivor); the `'deleted'` event carries it
 * as `metadata.cause` so subscribers can tell a merge from a user delete.
 */
export interface DeleteEntityOptions {
  cause?: 'merge';
}

export interface EntityService {
  // Inherited from BaseService
  initialize(): Promise<void>;
  isInitialized(): boolean;
  getServiceName(): string;
  shutdown(): Promise<void>;

  // Events
  onEntityEvent(event: EntityEventType, handler: EntityEventHandler): void;
  /**
   * Remove a previously-registered `onEntityEvent` handler (P10, Story 53.7
   * review). Optional so existing narrow/mock implementations of this
   * interface that predate the fix keep compiling; callers must feature-test
   * before relying on it (see `PluginContextFactory.createEntityChangeFanout`).
   */
  offEntityEvent?(event: EntityEventType, handler: EntityEventHandler): void;

  // CRUD
  createEntity(
    type: EntityType,
    data: EntityCreateData
  ): Promise<ServiceResult<Entity>>;
  createEntity(
    type: string,
    data: Record<string, unknown>
  ): Promise<ServiceResult<Entity>>;
  createEntity(options: {
    type: EntityType;
    name?: string;
    data: EntityCreateData;
    userId?: string;
    confidence?: number;
    source?: string;
  }): Promise<ServiceResult<Entity>>;
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  updateEntity(
    id: string,
    updates: EntityUpdateData
  ): Promise<ServiceResult<Entity>>;
  updateEntity(
    id: string,
    updates: Record<string, unknown>
  ): Promise<ServiceResult<Entity>>;
  updateEntity(options: {
    id: string;
    data: EntityUpdateData;
    userId?: string;
  }): Promise<ServiceResult<Entity>>;
  /**
   * Story 55.1: stamp `last_verified_at` (defaults to now) via the dedicated
   * verify write path, independent of `updated_at`.
   */
  markVerified(
    id: string,
    at?: string
  ): Promise<ServiceResult<{ lastVerifiedAt: string }>>;
  deleteEntity(
    id: string,
    userId?: string,
    options?: DeleteEntityOptions
  ): Promise<ServiceResult<DeleteEntityResult>>;
  getCascadeImpact(
    id: string
  ): Promise<
    ServiceResult<{ relationCount: number; observationCount: number }>
  >;
  restoreEntity(
    id: string,
    deletedAt: string,
    userId?: string
  ): Promise<ServiceResult<boolean>>;
  restoreSoftDeletedEntityById(
    id: string,
    userId?: string
  ): Promise<ServiceResult<boolean>>;
  entityExists(id: string): Promise<ServiceResult<boolean>>;

  // Query
  queryEntities(
    filters: EntityQueryFilter,
    options?: EntityQueryOptions,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<EntityQueryResult>>;
  searchEntities(
    filters: EntityQueryFilter,
    options?: EntityQueryOptions
  ): Promise<ServiceResult<Entity[]>>;
  countEntities(filters: EntityQueryFilter): Promise<ServiceResult<number>>;

  // Batch (leaf-typed subset)
  batchGet(ids: string[]): Promise<ServiceResult<Entity[]>>;
  getEntitiesByIds(ids: string[]): Promise<ServiceResult<Entity[]>>;

  // Contact list
  getContactList(
    options?: ContactListOptions
  ): Promise<ServiceResult<ContactListResult>>;
  refreshContactCache(): Promise<ServiceResult<void>>;
  getContactListStats(): Promise<ServiceResult<ContactListStats>>;

  // Cache
  getCacheStats(): CacheStats;
  clearCache(): void;

  // Validation
  extractEntityName(type: EntityType, data: Record<string, any>): string;
  sanitizeEntityData(data: Record<string, any>): Record<string, any>;
  mergeEntityData(
    existing: Record<string, any>,
    updates: Record<string, any>
  ): Record<string, any>;

  // Navigation
  getEntityNavigation(
    currentId: string,
    entityType?: EntityType
  ): Promise<ServiceResult<{ previousId?: string; nextId?: string }>>;

  // Legacy convenience
  getEntitiesByType(
    type: EntityType,
    limit?: number
  ): Promise<ServiceResult<Entity[]>>;
  getEntityHistory(id: string): Promise<ServiceResult<Entity[]>>;
  exists(id: string): Promise<ServiceResult<boolean>>;
}
