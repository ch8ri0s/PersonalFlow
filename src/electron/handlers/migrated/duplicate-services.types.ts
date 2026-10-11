// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Duplicate IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the three fields the duplicate handlers actually
 * consume. Missing-field bugs are caught at compile time instead of failing
 * at runtime, and the dependency surface of this handler is explicit.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and the
 * Phase 3.1 pilots (system, search, entity handlers) plus subsequent
 * batches (merge, network, contact-workflow, etc.).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 6.
 */

import type { DuplicatesFacade } from '../../../services/kg/workflows/duplicates';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { FieldPinRepository } from '../../../repositories/FieldPinRepository';

export interface DuplicateHandlerServices {
  /**
   * DuplicatesFacade — workflow-tier facade composing detect/review/merge.
   * The duplicate handlers consume the `review` namespace exclusively
   * (DuplicateReviewService), backing `duplicate:find-all`,
   * `duplicate:find-for-entity`, `duplicate:get-groups`, `duplicate:get-group`,
   * `duplicate:create-batch`, `duplicate:get-batch-queue`,
   * `duplicate:mark-reviewed`, and `duplicate:dismiss`.
   *
   * Migrated from the per-service `kgDuplicateReviewService` field as part
   * of PR 3b. The facade is structurally equivalent at the call site —
   * `services.duplicatesFacade?.review.X` calls the same DuplicateReviewService
   * method `services.kgDuplicateReviewService.X` used to.
   */
  duplicatesFacade: DuplicatesFacade | null;

  /**
   * EntityService facade — the `duplicate:find-for-entity` channel calls
   * `getEntity()` to look up the entity's type before delegating to
   * `kgDuplicateReviewService.detectDuplicates()`.
   *
   * Typed as `any | null` (matching the legacy `Services` field and the
   * narrow interface in entity-services.types.ts) because the published
   * `EntityService` interface in EntityService.types.ts omits several methods
   * that other handlers consume; tightening it is a separate service-layer
   * cleanup tracked under the entity-services narrowing thread.
   */
  kgEntityService: any;

  /**
   * Raw database access — Story 52.6 pin/unpin when no repository is injected.
   * `null` at boot before the database is ready.
   */
  db: IDatabaseAccess | null;

  /**
   * Shared pin store from RepositoryManager when the composition root
   * supplied one; otherwise handlers construct from `db`.
   */
  fieldPinRepository?: FieldPinRepository | null;
}
