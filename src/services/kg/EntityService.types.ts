// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityService Type Exports
 *
 * This file provides backward-compatible type exports for code that previously
 * imported types from EntityService.ts.
 *
 * All entity-related types are centralized in src/types/kg/entity.types.ts.
 *
 * The `EntityService` type is a structural alias for `EntityServiceFacade`
 * (the actual production runtime class). Previously this file declared a
 * narrow phantom interface with only positional method signatures, which
 * drifted from the facade's options-object signatures and forced every
 * production wiring site to bridge through `as unknown as EntityServiceFacade`
 * casts. The alias eliminates that drift.
 *
 * Usage:
 * ```typescript
 * // For type-only imports (production code)
 * import type { Entity, EntityType, EntityService } from '../services/kg/EntityService.types';
 *
 * // For actual service usage (tests)
 * import { EntityServiceFacade } from '../services/kg/EntityServiceFacade';
 * ```
 */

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
} from '../../types/kg/entity.types';

export type { ServiceResult } from '../../types/services';

import type { EntityServiceFacade } from './EntityServiceFacade';

/**
 * EntityService — structural alias for EntityServiceFacade.
 *
 * The facade is the only production implementation; its overloaded
 * createEntity/updateEntity signatures (positional and options-object) are
 * what callers actually rely on. Aliasing here keeps existing
 * `import { EntityService }` sites working without forcing every consumer
 * to switch import paths.
 */
export type EntityService = EntityServiceFacade;
