// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Merge & Deduplication workflow IPC
 * handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the merge workflow handlers actually
 * consume. Missing-field bugs are caught at compile time instead of failing
 * at runtime, and the dependency surface of this handler is explicit.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and the
 * Phase 3.1 pilots (system, search, entity handlers).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 4.
 */

import type { DuplicatesFacade } from '../../../services/kg/workflows/duplicates';
import type { SearchService } from '../../../services/kg/SearchService.types';

export interface MergeWorkflowHandlerServices {
  /**
   * DuplicatesFacade — workflow-tier facade composing detect/review/merge.
   * The merge-workflow handlers consume the `merge` namespace exclusively
   * (EntityMergeService), backing `kg:workflow:mergeEntities`,
   * `kg:workflow:previewMerge`, and `kg:workflow:findMergeCandidates`.
   *
   * Migrated from the per-service `kgEntityMergeService` field as part
   * of PR 3c (deepening series final cleanup).
   */
  duplicatesFacade: DuplicatesFacade | null;

  /**
   * Unified search facade — used by the legacy `contact:checkDuplicates`
   * channel to call `findDuplicates()` with name/email/phone properties
   * and similarity scoring.
   *
   * Typed as `SearchService` (aliased to `SearchServiceFacade` in
   * `SearchService.types.ts`) so the compiler verifies call sites match
   * the facade's actual surface.
   */
  kgSearchService: SearchService | null;
}
