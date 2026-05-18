// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Merge IPC handler factory functions
 * (mergeHandlers.ts — `merge:preview`, `merge:execute`, `merge:validate`,
 * `merge:undo`, `merge:can-undo`, `merge:get-history`, `merge:get-recent`,
 * `merge:create-snapshot`, `merge:get-snapshots`,
 * `merge:restore-from-snapshot`).
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the merge handlers actually consume.
 * Missing-field bugs are caught at compile time instead of failing at
 * runtime, and the dependency surface of this handler is explicit.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and the
 * Phase 3.1 pilots (system, search, entity handlers). Sibling narrow types
 * for related merge surfaces live in `merge-workflow-services.types.ts`
 * (PR #302) and `merge-field-selection-services.types.ts` (PR #307).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 6.
 */

import type { DuplicatesFacade } from '../../../services/kg/workflows/duplicates';
import type { EntityService } from '../../../services/kg/EntityService.types';

export interface MergeHandlerServices {
  /**
   * DuplicatesFacade — workflow-tier facade composing detect/review/merge.
   * The merge handlers consume the `merge` namespace exclusively
   * (EntityMergeService), backing all merge channels except the snapshot
   * stubs: `merge:preview` (previewMerge), `merge:execute` (mergeEntities),
   * `merge:undo` (undoMerge), `merge:can-undo` (canUndoMerge),
   * `merge:get-history` (getMergeHistory), `merge:get-recent`
   * (getRecentMerges). Also gated on by `merge:validate` for the
   * service-availability check.
   *
   * Migrated from the per-service `kgEntityMergeService` field as part
   * of PR 3b. Structurally equivalent at the call site —
   * `services.duplicatesFacade?.merge.X` calls the same EntityMergeService
   * method.
   */
  duplicatesFacade: DuplicatesFacade | null;

  /**
   * Entity facade — used only by `merge:validate` to call `getEntity()`
   * for each `source_entity_id`, verifying existence and that all
   * candidates share a common `type` before allowing a merge.
   *
   * Typed as `EntityService` (the facade interface re-exported from
   * `EntityService.types.ts`) so the compiler verifies the call site
   * matches the facade's actual surface.
   */
  kgEntityService: EntityService | null;
}
