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

import type { DuplicateReviewService } from '../../../services/kg/workflows/DuplicateReviewService';
import type { DuplicateDetectionServiceInterface } from '../../../types/services';

export interface DuplicateHandlerServices {
  /**
   * DuplicateReviewService — backs the legacy `duplicate:find-all`,
   * `duplicate:find-for-entity`, `duplicate:get-groups`, `duplicate:get-group`,
   * `duplicate:create-batch`, `duplicate:get-batch-queue`,
   * `duplicate:mark-reviewed`, and `duplicate:dismiss` channels.
   *
   * Typed as the concrete `DuplicateReviewService` class because every method
   * the handler invokes (`detectDuplicates`, `getDuplicateGroups`,
   * `getGroupDetails`, `getBatchQueue`, `markAsReviewed`, `dismissGroup`) is
   * already public on the facade.
   */
  kgDuplicateReviewService: DuplicateReviewService | null;

  /**
   * DuplicateDetectionService — backs the Story 4.1 channels
   * `duplicate:run-scan`, `duplicate:get-suggestions`, and
   * `duplicate:check-single` (full-scan, suggestion list, on-demand single
   * contact check).
   *
   * Typed as `DuplicateDetectionServiceInterface` to match the existing
   * narrowed type already used in `Services.kgDuplicateDetectionService`
   * (src/types/serviceManager.ts:42). Switching to the concrete class would
   * require pulling in `BaseService` plumbing that this handler does not use.
   */
  kgDuplicateDetectionService: DuplicateDetectionServiceInterface | null;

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
  kgEntityService: any | null;
}
