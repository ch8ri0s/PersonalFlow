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
 * EntityService — public type for the EntityServiceFacade class.
 *
 * Aliased to the facade class itself rather than hand-maintained as a
 * parallel interface. The previous interface definition had drifted
 * significantly — 12 facade methods (countEntities,
 * createEntityWithDuplicateCheck, getCascadeImpact, restoreEntity,
 * getEntityNavigation, ...) were missing from it, and 2 methods on the
 * interface (`invalidateCache`, `validateEntity`) didn't exist anywhere
 * — they would throw "X is not a function" at runtime if any caller
 * relied on them. The drift forced `as unknown as EntityService` casts
 * at wiring sites (e.g. core-services.ts:117).
 *
 * Aliasing means future facade additions automatically participate in
 * the public type contract; no second-place edit required.
 *
 * Note: `initialize`/`isInitialized` come from BaseService (parent class
 * of EntityServiceFacade) — they're inherited, not declared on the
 * facade itself, but they ARE part of the type via class inheritance.
 */
import type { EntityServiceFacade } from './EntityServiceFacade';
export type EntityService = EntityServiceFacade;
