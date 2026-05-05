// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Contact Bulk Operations IPC handler factory
 * function.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) inside
 * contactBulkOperationsHandlers.ts with a typed interface listing only the
 * fields the handler actually consumes. Missing-field bugs are caught at
 * compile time instead of failing at runtime.
 *
 * Scope note: contactBulkOperationsHandlers.ts is registered directly from
 * src/electron/handlers/registerHandlers.ts (NOT delegated through the
 * contactWorkflowHandlers orchestrator), so it gets its own narrow interface
 * separate from `ContactWorkflowHandlerServices`.
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (apple-contacts plugin handlers) and the Phase 3.1 pilots
 * (system / search / entity / relation / network / etc. handlers).
 *
 * Phase 3.1 wider — batch 7.
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { RelationshipService } from '../../../../services/kg/RelationshipService.types';

export interface ContactBulkOperationsHandlerServices {
  /**
   * EntityService facade — entity CRUD used by the bulk operations:
   * `deleteEntity` (bulkDelete), `getEntity` + `updateEntity` (bulkUpdateTags
   * and bulkExport), and `restoreEntity` (bulkRestore).
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather than
   * the real `EntityServiceFacade` class for the same reasons noted in
   * entity-services.types.ts and contact-workflow-services.types.ts: the
   * canonical `EntityService` interface is incomplete (omits `getEntity`,
   * `deleteEntity`, `updateEntity`, `restoreEntity` used here) and importing
   * the concrete facade exposes pre-existing Entity-shape mismatches that
   * the legacy `any | null` masked. Tighten when the upstream drift is
   * resolved.
   */
  kgEntityService: any | null;

  /**
   * Relationship facade — passed (alongside `db` and `kgEntityService`) to
   * `TagNormalizationService` inside the `contact:bulkUpdateTags` handler
   * to dual-write `tagged_with` relations after updating
   * `properties.tags` on each contact.
   *
   * Typed against the canonical `RelationshipService` (alias for
   * `RelationshipServiceFacade` since PR #280) so call-site drift is
   * caught at compile time.
   */
  kgRelationshipService: RelationshipService | null;

  /**
   * Raw database access — passed to `TagNormalizationService` inside the
   * `contact:bulkUpdateTags` handler to perform the `tagged_with` relation
   * sync after a tag-properties update.
   */
  db: IDatabaseAccess | null;
}
