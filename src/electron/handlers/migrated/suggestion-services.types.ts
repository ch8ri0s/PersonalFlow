// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Suggestion IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) inside
 * src/electron/handlers/migrated/suggestionHandlers.ts. The narrow interface
 * lists only the fields these handlers actually consume, so missing-field
 * bugs are caught at compile time instead of failing at runtime, and the
 * dependency surface of this handler is explicit.
 *
 * Follows the per-handler narrow-interface pattern established by PR #253
 * (see src/plugins/apple-contacts/handlers/handler-services.types.ts) and
 * the Phase 3.1 batches (system / search / entity / relation / network /
 * navigation / metrics / bookmark, PRs #268-#279).
 *
 * Field names match `Services` exactly so wiring (registerHandlers.ts) does
 * not need to change.
 *
 * Phase 3.1 wider — batch 3.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { StructuralRelationService } from '../../../services/kg/relationship/StructuralRelationService';

export interface SuggestionHandlerServices {
  /**
   * Raw database access — passed to `SuggestionApprovalService` as its
   * `IDatabaseAccess` constructor argument; presence is also gated to
   * lazy-initialize the service.
   */
  db: IDatabaseAccess | null;

  /**
   * EntityService facade — supplied to `SuggestionApprovalService` (which
   * calls `entityService.createEntity(...)` when approving suggestions).
   * Presence is gated to lazy-initialize the service.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than the `EntityService` interface because the same drift between
   * `EntityService` and `EntityServiceFacade` documented in
   * `entity-services.types.ts` applies here. Tightening this is out of
   * scope for the handler-narrowing pass.
   */
  kgEntityService: any;

  /**
   * Relationship facade — supplied (optionally) to
   * `SuggestionApprovalService` for `relationshipService.createRelation(...)`
   * when approving relation suggestions.
   *
   * Typed as `any | null` (matching the legacy `Services` field) for the
   * same reason as `relation-services.types.ts`: the
   * `RelationshipService` interface has drifted from the facade in ways
   * that are out of scope for this pass.
   */
  kgRelationshipService: any;
  /** Story 48.2: wire tier:'structural' relations on Gmail contact approval. */
  kgStructuralRelationService?: StructuralRelationService | null;
}
