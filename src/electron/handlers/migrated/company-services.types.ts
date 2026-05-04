// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Company IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields, src/types/serviceManager.ts) used inside
 * src/electron/handlers/migrated/companyHandlers.ts. The narrow interface
 * lists only the services this handler actually consumes, so missing-field
 * bugs are caught at compile time and unrelated service refactors no longer
 * cascade through companyHandlers.
 *
 * Field names match the legacy `Services` interface exactly so wiring in
 * registerHandlers.ts doesn't change.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (see src/plugins/apple-contacts/handlers/handler-services.types.ts) and
 * the Phase 3.1 batches (system / search / entity / relation / network /
 * navigation / metrics / bookmark / suggestion / ..., PRs #268-#288, #300-309).
 *
 * Note: companyHandlers.ts (688 LOC) is the audit's #1 god class
 * ("CRUD + enrichment + search"). This narrowing only replaces the service
 * contract; the file split itself is tracked separately under Phase 2
 * god-class splitting.
 *
 * Phase 3.1 wider — batch 6.
 */

export interface CompanyHandlerServices {
  /**
   * EntityService facade — entity CRUD and batch lookup. Used by every
   * handler in companyHandlers.ts: `getEntity` (validate company /
   * enrichment), `createEntity` (auto-create tag), `updateEntity`
   * (write-back enriched properties), `getEntitiesByIds` (batch-fetch
   * contacts for the company view), and `deleteEntity` (orphan deletion).
   *
   * Typed as `any | null` (matching the legacy `Services` field) for the
   * same reason as `entity-services.types.ts`: the `EntityService`
   * interface in EntityService.types.ts is incomplete (omits
   * `getEntitiesByIds` etc.), and importing the concrete facade exposes
   * pre-existing Entity-shape mismatches that are out of scope for the
   * handler-narrowing pass.
   */
  kgEntityService: any | null;

  /**
   * Relationship facade — `queryRelations` (find works_at relations for a
   * company, find existing tagged_with relations), `createRelation`
   * (auto-tag contacts) and `findOrphanedEntities` (orphan-company sweep).
   *
   * Kept as `any | null` for now: tightening to the canonical
   * `RelationshipService` alias surfaces a pre-existing `Relation` shape
   * mismatch between `services/kg/RelationshipService.types.Relation`
   * (no `deleted_at`) and `types/kg/entity.types.Relation` (requires it),
   * which the legacy `any` masked at the boundary where queryRelations
   * results flow into `transformContactWithEmployment`. Resolving that
   * Relation-shape drift is out of scope for the handler-narrowing pass.
   */
  kgRelationshipService: any | null;

  /**
   * Unified search facade — `searchByName` for the public company search
   * (channel `company:search`) and to look up an existing tag entity
   * before creating one in `company:autoTagContacts`.
   *
   * Kept as `any | null` for now: tightening to the canonical
   * `SearchService` alias surfaces a pre-existing call-site bug in
   * `company:autoTagContacts`, which passes an options-object literal
   * (`{ entity_type, limit }`) where the facade expects an `EntityType`
   * string. The legacy `any` masked it. Fixing the call site is a
   * service-layer / handler-logic change that should ship in its own PR
   * separate from the handler-narrowing pass.
   */
  kgSearchService: any | null;

  /**
   * IntelligenceService facade — `extractEntities` for the bulk-enrichment
   * helper that derives company metadata from name/domain.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than `IntelligenceServiceFacade` because tightening surfaces the same
   * pre-existing call-site issues called out in
   * `contact-intelligence-services.types.ts`. Resolving the
   * service/interface drift is out of scope for the handler-narrowing
   * pass — it's a service-layer fix that should ship separately.
   */
  kgIntelligenceService: any | null;
}
