// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Relationship IPC handler factory functions.
 *
 * Replaces the previous dependency on `Services` (the 30+ field aggregate
 * from src/types/serviceManager.ts) inside relationHandlers.ts. The narrow
 * interface lists only the fields these handlers actually consume, so
 * missing-field bugs are caught at compile time instead of failing at runtime,
 * and the dependency surface of this handler is explicit.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (see src/plugins/apple-contacts/handlers/handler-services.types.ts) and
 * the Phase 3.1 pilots (system / search / entity handlers, PRs #268-#270).
 *
 * Field names match `Services` exactly so wiring (registerHandlers.ts) does
 * not need to change.
 *
 * Phase 3.1 wider — batch 2.
 */

/**
 * NOTE on the `any | null` typing:
 *
 * Tightening this to `RelationshipService | null` (the interface in
 * RelationshipService.types.ts, now aliased to RelationshipServiceFacade)
 * surfaces several real call-site mismatches in `relationHandlers.ts`:
 *  - `getRelations(...)` is called but does not exist on the facade nor on
 *    the interface (actual runtime bug — call resolves to `undefined` so
 *    the handler always returns SERVICE_UNAVAILABLE for `kg:relation:get`).
 *  - `traverseRelations` is called with `(entityId, depth, relationType,
 *    direction)` but the interface signature is
 *    `(startId, depth, options?: NetworkTraversalOptions)`.
 *  - `getEntityNetwork` is called with `(entityId, depth, options)` but the
 *    interface signature is `(entityId, depth?)` — no options arg.
 *  - `getBatchRelationships` is called with `(entityIds, relationTypes)` but
 *    the interface declares `(relationIds: string[])`.
 *
 * Fixing those bugs and reconciling the interface against the facade is out
 * of scope for the handler-narrowing pass; tracked as a follow-up to audit +
 * align `relationHandlers` against the facade's actual surface. Same approach
 * the entity pilot took (PR #270).
 */
export interface RelationHandlerServices {
  /**
   * Relationship facade — relation CRUD, query, network traversal, batch
   * lookups. Used by every handler in relationHandlers.ts.
   */
  kgRelationshipService: any | null;
}
