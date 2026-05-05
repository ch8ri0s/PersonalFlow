// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the AI / Machine Learning IPC handler factory
 * functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the AI handlers actually consume.
 * Missing-field bugs are caught at compile time instead of failing at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and applied
 * across Phase 3.1 batches (system / search / entity / relation / network /
 * navigation / metrics / bookmark / suggestion / contact-intelligence /
 * import-workflow / merge-workflow / user, PRs #268-#288, #300-#304).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 5.
 */

import type { SettingsService } from '../../../services/kg/SettingsService';

export interface AiHandlerServices {
  /**
   * IntelligenceService facade — backs `ai:getStatus` (presence probe),
   * `ai:generateEmbedding`, `ai:extractEntities`, `ai:generateText`,
   * `ai:analyzeDuplicates`, `ai:enrichEntity`, `ai:parseHtml`, and
   * `ai:getStats`. Presence is gated for each handler to short-circuit
   * with `SERVICE_UNAVAILABLE` when the service hasn't been wired.
   *
   * Typed as `any | null` (matching the legacy `Services` field) rather
   * than `IntelligenceServiceFacade` because the formal
   * `IntelligenceService` interface in IntelligenceService.types.ts only
   * declares `generateEmbedding` and `extractEntities`. The remaining
   * methods invoked here (`generateText`, `analyzeDuplicates`,
   * `enrichEntity`, `parseHtmlContent`, `getProcessingStats`) live on the
   * facade implementation but are not part of any published interface, so
   * tightening the type would require a service-layer fix that's out of
   * scope for the handler-narrowing pass. Same caveat as
   * `contact-intelligence-services.types.ts` (batch 4).
   */
  kgIntelligenceService: any | null;

  /**
   * SettingsService — backs `ai:checkHardware`, `ai:getHardwareProfile`,
   * and `ai:resetHardwareProfile` for persisting/reading the cached
   * hardware compatibility profile and AI provider preference under the
   * `ai_hardware_profile` / `ai_provider_preference` setting keys.
   */
  kgSettingsService: SettingsService | null;
}
