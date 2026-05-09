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

// Import types for use in interface definitions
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
import type {
  EntityEventHandler,
  EntityEventType,
} from './events/EntityEventEmitter';

import type { ServiceResult } from '../../types/services';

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
 * EntityService Interface
 *
 * This interface defines all public methods of EntityService/EntityServiceFacade.
 * Import this for type annotations.
 */
export interface EntityService {
  // Initialization
  initialize(): Promise<void>;
  isInitialized(): boolean;

  // CRUD operations
  createEntity(
    type: EntityType,
    data: Record<string, any>,
    options?: any
  ): Promise<ServiceResult<Entity>>;
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  updateEntity(
    id: string,
    updates: Record<string, any>,
    options?: any
  ): Promise<ServiceResult<Entity>>;
  deleteEntity(
    id: string,
    userId?: string
  ): Promise<ServiceResult<DeleteEntityResult>>;

  // Query operations
  queryEntities(
    filter: EntityQueryFilter,
    options?: EntityQueryOptions
  ): Promise<ServiceResult<EntityQueryResult>>;
  searchEntities(
    query: string,
    options?: any
  ): Promise<ServiceResult<Entity[]>>;
  getEntitiesByType(type: EntityType): Promise<ServiceResult<Entity[]>>;
  exists(id: string): Promise<boolean>;

  // Batch operations
  batchCreate(
    items: Array<{ type: EntityType; data: Record<string, any> }>,
    options?: BatchCreateOptions
  ): Promise<ServiceResult<BatchResult<Entity>>>;
  batchUpdate(
    items: Array<{ id: string; updates: Record<string, any> }>,
    options?: BatchUpdateOptions
  ): Promise<ServiceResult<BatchResult<Entity>>>;
  batchDelete(
    ids: string[],
    options?: BatchDeleteOptions
  ): Promise<ServiceResult<BatchResult<boolean>>>;
  batchGet(
    ids: string[],
    options?: BatchGetOptions
  ): Promise<ServiceResult<Entity[]>>;

  // Contact operations
  getContactList(
    options?: ContactListOptions
  ): Promise<ServiceResult<ContactListResult>>;

  // Cache operations
  invalidateCache(id: string): void;
  clearCache(): void;
  getCacheStats(): CacheStats;

  // History and validation
  getEntityHistory(id: string): Promise<ServiceResult<EntityHistoryEntry[]>>;
  validateEntity(
    type: EntityType,
    data: Record<string, any>
  ): Promise<ServiceResult<ValidationResult>>;

  /**
   * Subscribe to entity lifecycle events ('created' | 'updated' | 'deleted').
   * Used by EntityEmbeddingService (Story 45.3) and future consumers.
   * Required: EntityServiceFacade always provides this (Story 45.1).
   */
  onEntityEvent(event: EntityEventType, handler: EntityEventHandler): void;

  /**
   * Restore the most-recently soft-deleted row for an entity by ID alone,
   * without requiring the caller to know the exact `deletedAt` timestamp.
   * Used by undo flows (e.g. MergeSnapshotService.restoreEntityFromSnapshot)
   * where the caller knows an entity was just soft-deleted but doesn't have
   * its lifecycle metadata in hand. Cascades to relations soft-deleted at
   * the same timestamp.
   */
  restoreSoftDeletedEntityById(
    id: string,
    userId?: string
  ): Promise<ServiceResult<boolean>>;
}

/**
 * NOTE: For actual service usage, import EntityServiceFacade:
 * ```typescript
 * import { EntityServiceFacade } from './EntityServiceFacade';
 * // or
 * import { EntityService } from './EntityServiceFacade'; // re-exported alias
 * ```
 */
