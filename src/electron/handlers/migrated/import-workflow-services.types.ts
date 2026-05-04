// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Import Workflow IPC handler factory.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the field the import-workflow handlers actually
 * consume. Missing-field bugs are caught at compile time instead of failing
 * at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and applied
 * to networkHandlers / systemHandlers (network-services.types.ts /
 * system-services.types.ts).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 */

export interface ImportWorkflowHandlerServices {
  /**
   * AIWorkflowService — drives `kg:workflow:import` (calls `importData`)
   * and `kg:workflow:deduplicateAll` (calls `deduplicateAllEntities`).
   *
   * Typed as `any | null` to match the legacy `Services.kgWorkflowService`
   * shape; the underlying class lives at src/services/kg/AIWorkflowService.ts
   * but the Services aggregate intentionally erases its type.
   */
  kgWorkflowService: any | null;
}
