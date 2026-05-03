// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Relation IPC handler factory functions.
 *
 * Replaces the previous dependency on `Services` (the 30+ field aggregate
 * from src/types/serviceManager.ts) inside relationHandlers.ts. The narrow
 * interface lists only the fields the relation handlers actually consume,
 * so missing-field bugs are caught at compile time instead of failing at
 * runtime, and the dependency surface of this handler is explicit.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (see src/plugins/apple-contacts/handlers/handler-services.types.ts) and
 * extended to the search/entity/system handlers in Phase 3.1.
 *
 * Field names match `Services` exactly so wiring (registerHandlers.ts)
 * does not need to change.
 */

import type { RelationshipService } from '../../../services/kg/RelationshipService.types';

export interface RelationHandlerServices {
  /**
   * RelationshipService facade — relationship CRUD, query, traversal,
   * network analysis, and batch lookups.
   *
   * Aliased to `RelationshipServiceFacade` (see RelationshipService.types.ts);
   * tightening this from the legacy `any | null` surfaces real call-site bugs
   * that were hidden by the blanket `any` in `Services` (e.g. the missing
   * `getRelations` method that always tripped the SERVICE_UNAVAILABLE branch).
   */
  kgRelationshipService: RelationshipService | null;
}
