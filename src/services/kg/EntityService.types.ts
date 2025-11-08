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

// Re-export all centralized types
export type {
  EntityType,
  Entity,
  Relation,
  EntityCreateData,
  EntityUpdateData,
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
} from '../../types/kg/entity.types';

/**
 * NOTE: Do not import the EntityService class from this file.
 *
 * For service usage, import EntityServiceFacade:
 * ```typescript
 * import { EntityServiceFacade } from './EntityServiceFacade';
 * ```
 */
