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

import type { RelationshipService } from '../../../services/kg/RelationshipService.types';

export interface RelationHandlerServices {
  /**
   * Relationship facade — relation CRUD, query, network traversal, batch
   * lookups. Used by every handler in relationHandlers.ts.
   *
   * Typed against the canonical `RelationshipService` (alias for
   * `RelationshipServiceFacade` since PR #280), so the compiler now catches
   * call-site drift against the facade's actual surface — including the
   * non-existent `getRelations` and stale signatures previously called out
   * here as a follow-up.
   */
  kgRelationshipService: RelationshipService | null;
}
