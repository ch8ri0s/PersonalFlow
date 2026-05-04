// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Contact Tag IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the Contact Tag handlers actually
 * consume. Missing-field bugs are caught at compile time instead of failing
 * at runtime.
 *
 * Note: although this handler lives under `migrated/contact/`, it is NOT
 * routed through the contactWorkflowHandlers orchestrator — it is registered
 * directly from src/electron/handlers/registerHandlers.ts with the wide
 * Services aggregate, so it gets its own narrow interface (sibling to
 * tag-services.types.ts which serves the unrelated top-level tagHandlers).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 7.
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { RelationshipService } from '../../../../services/kg/RelationshipService.types';

export interface ContactTagHandlerServices {
  /**
   * EntityService facade — used by `contact:updateTags` to fetch the target
   * entity (`getEntity`) and to persist the new `properties.tags` array
   * (`updateEntity`).
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather than
   * the canonical `EntityService` interface for consistency with the other
   * Phase 3.1 narrow interfaces (entity-services.types.ts, etc.) — the
   * `EntityService` interface in EntityService.types.ts is incomplete
   * relative to the facade in places, and tightening it is tracked as a
   * separate type-debt thread.
   */
  kgEntityService: any | null;

  /**
   * Relationship facade — passed to `TagNormalizationService` inside
   * `contact:updateTags` to dual-write `tagged_with` relations alongside
   * the `properties.tags` array.
   */
  kgRelationshipService: RelationshipService | null;

  /**
   * Raw database access — used to construct an `EntityRepository` inside
   * `contact:getAvailableTags` (for `getAvailableTags` / `getAvailableTagCount`
   * queries) and to construct a `TagNormalizationService` inside
   * `contact:updateTags`.
   */
  db: IDatabaseAccess | null;
}
