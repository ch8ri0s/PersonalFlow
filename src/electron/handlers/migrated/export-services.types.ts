// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Export IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields, src/types/serviceManager.ts) inside
 * src/electron/handlers/migrated/exportHandlers.ts. The narrow interface
 * lists only the fields the export handlers actually consume, so missing-field
 * bugs are caught at compile time and unrelated service refactors no longer
 * cascade through exportHandlers.
 *
 * Field names match the legacy `Services` interface exactly so wiring in
 * registerHandlers.ts doesn't change — the wide aggregate stays structurally
 * assignable to this narrow shape.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and the
 * Phase 3.1 pilots (system / search / entity / relation handlers,
 * PRs #268-#279).
 *
 * Phase 3.1 wider — batch 3.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';

export interface ExportHandlerServices {
  /**
   * Database access — passed straight to `ExportService` for chunked
   * contact reads (see `getExportService()` in exportHandlers.ts).
   */
  db: IDatabaseAccess | null;

  /**
   * EntityService facade — used by `ExportService` to hydrate contact
   * entities for vCard / CSV export.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than the real `EntityServiceFacade`. Tightening to the facade class
   * surfaces pre-existing `Entity` shape drift between the facade
   * (returns `types/kg/entity.types.Entity`) and downstream consumers
   * — out of scope for the handler-narrowing pass; tracked alongside
   * the entity pilot's follow-up (see entity-services.types.ts).
   */
  kgEntityService: any | null;

  /**
   * RelationshipService facade — used by `ExportService` to read
   * has_email / has_phone / works_at relations when assembling
   * exported contact rows.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than `RelationshipServiceFacade` for the same reason as
   * relation-services.types.ts: tightening surfaces real call-site
   * mismatches in sibling handlers that the legacy `any | null` masked.
   * Resolving that drift is out of scope here.
   */
  kgRelationshipService: any | null;
}
