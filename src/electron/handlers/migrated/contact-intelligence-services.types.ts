// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Contact Intelligence IPC handler factory
 * functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields, src/types/serviceManager.ts) used inside
 * src/electron/handlers/migrated/contactIntelligenceHandlers.ts. The narrow
 * interface lists only the services this handler actually consumes, so
 * missing-field bugs are caught at compile time and unrelated service
 * refactors no longer cascade through contactIntelligenceHandlers.
 *
 * Field names match the legacy `Services` interface exactly so wiring in
 * registerHandlers.ts doesn't change.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (see src/plugins/apple-contacts/handlers/handler-services.types.ts) and
 * the Phase 3.1 batches (system / search / entity / relation / network /
 * navigation / metrics / bookmark / suggestion / ..., PRs #268-#288).
 *
 * Phase 3.1 wider — batch 4.
 */

export interface ContactIntelligenceHandlerServices {
  /**
   * IntelligenceService facade — used by `contact:autoTag` (calls
   * `extractEntities`) and `contact:enhance` (calls `enrichEntity`).
   * Presence is gated for both handlers to short-circuit with
   * `SERVICE_UNAVAILABLE`.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than `IntelligenceServiceFacade` because tightening surfaces a
   * pre-existing call-site bug: `enrichEntity` is invoked by
   * `contact:enhance` but does NOT exist on the facade or on the
   * `IntelligenceService` interface (only `extractEntities` /
   * `extractEntitiesFromHTML` are defined). The wide `any | null` masks
   * this; resolving the missing-method gap is out of scope for the
   * handler-narrowing pass — it's a service-layer fix that should ship
   * separately.
   *
   * Once `enrichEntity` exists on the facade, this should be tightened to
   * `IntelligenceServiceFacade | null`.
   */
  kgIntelligenceService: any | null;

  /**
   * EntityService facade — used by `contact:autoTag` to fetch the contact
   * entity (`getEntity(contact_id)`) before extracting tags from its
   * properties.
   *
   * Typed as `any | null` (matching the legacy `Services` field) for the
   * same reason as `entity-services.types.ts`: the `EntityService`
   * interface in EntityService.types.ts is incomplete, and importing the
   * concrete facade exposes pre-existing Entity-shape mismatches that are
   * out of scope for the handler-narrowing pass.
   */
  kgEntityService: any | null;
}
