// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Entity IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields, src/types/serviceManager.ts) used inside
 * src/electron/handlers/migrated/entityHandlers.ts. The narrow interface
 * lists only the services this handler actually consumes, so missing-field
 * bugs are caught at compile time and unrelated service refactors no longer
 * cascade through entityHandlers.
 *
 * Field names match the legacy `Services` interface exactly so wiring in
 * registerHandlers.ts doesn't change. Real class types are used where the
 * surrounding code permits (entityProjectionService); kgEntityService stays
 * `any | null` for now — see the per-field note below for context.
 *
 * If you add a field, update both this interface AND the handler — the
 * narrow shape is the contract for entityHandlers.
 *
 * Established by PR #253's per-handler narrow-interface pattern; this file
 * is the pilot for migrating the remaining ~30 handler factory files.
 */

import type { EntityProjectionService } from '../../../services/kg/EntityProjectionService';

export interface EntityHandlerServices {
  /**
   * EntityService facade — entity CRUD, search, query, batch, navigation.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than the real `EntityServiceFacade` class for two reasons:
   *
   * 1. The `EntityService` interface in EntityService.types.ts is
   *    incomplete (omits createEntityWithDuplicateCheck, getCascadeImpact,
   *    restoreEntity, getEntitiesByIds, getEntityNavigation that this
   *    handler calls), so it cannot be used as the type here.
   *
   * 2. Importing the concrete `EntityServiceFacade` class exposes
   *    pre-existing `Entity` shape mismatches between EntityServiceFacade
   *    (returns `types/kg/entity.types.Entity`) and EntityProjectionService
   *    (consumes `types/database.Entity`) that the legacy `any | null` in
   *    Services masked. Resolving that drift is out of scope for the
   *    handler-narrowing pilot — it's a service-layer typing fix that
   *    should ship in its own PR.
   *
   * Once those two upstream issues are addressed, this should be tightened
   * to `EntityServiceFacade | null` (or the completed `EntityService`
   * interface) following the PR #253 pattern.
   */
  kgEntityService: any | null;
  /** Projects Contact/Company entities into frontend-ready shapes. */
  entityProjectionService: EntityProjectionService | null;
}
