// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Bookmark IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) inside
 * src/electron/handlers/migrated/bookmarkHandlers.ts. The narrow interface
 * lists only the fields the bookmark handlers actually consume, so missing-
 * field bugs are caught at compile time and unrelated service refactors no
 * longer cascade through bookmarkHandlers.
 *
 * Mirrors the per-handler narrow-interface pattern established by PR #253
 * for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and the
 * Phase 3.1 pilots (system-, search-, entity-services.types.ts).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 */

export interface BookmarkHandlerServices {
  /**
   * EntityService facade — passed to PathBookmarkService's constructor for
   * path-entity CRUD (createEntity / getEntity / updateEntity / deleteEntity
   * / queryEntities / exists / batchGet).
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather than
   * the real `EntityService` interface from EntityService.types because
   * PathBookmarkService declares its own private `IEntityService` shape with
   * a permissive `queryEntities({ type: string })` filter that conflicts
   * with the real facade's narrower `EntityQueryFilter` (`EntityType` enum).
   * Reconciling the PathBookmarkService dependency interface with the real
   * facade is upstream service-typing work and out of scope for the
   * handler-narrowing pass — see the per-field note in entity-services.types
   * for the same pattern.
   */
  kgEntityService: any | null;
  /**
   * RelationshipService facade — passed to PathBookmarkService's constructor
   * for path-segment relation CRUD (createRelation / deleteRelation /
   * getRelationsByEntity).
   *
   * Typed as `any | null` symmetrically with `kgEntityService` above:
   * PathBookmarkService's private `IRelationshipService` interface uses a
   * permissive `direction?: string` while the real facade narrows it to a
   * union, so the real `RelationshipService` type is not directly assignable
   * to the constructor parameter without an upstream typing fix.
   */
  kgRelationshipService: any | null;
}
