// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the AI Provider IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the fields the AI Provider handlers actually
 * consume. Missing-field bugs are caught at compile time instead of failing
 * at runtime.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and applied
 * across Phase 3.1 batches (system / search / entity / relation / network /
 * navigation / metrics / bookmark / suggestion / contact-intelligence /
 * import-workflow / merge-workflow / user / ai, PRs #268-#288, #300-#309).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 6.
 *
 * Companion to ai-services.types.ts (PR #309): that file narrows
 * `aiHandlers.ts` (the lower-level AI inference / hardware-profile probe
 * channels), while this file narrows `aiProviderHandlers.ts` (API-key
 * storage, connection testing, and local-model lifecycle for the multi-tier
 * provider system from Story 29.4).
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { AIProviderManager } from '../../../services/ai/AIProviderManager';

export interface AiProviderHandlerServices {
  /**
   * Raw database access — used to construct an ephemeral
   * `SecureConfigService` for storing/reading/deleting per-provider
   * encrypted API credentials (Anthropic / OpenAI / Mistral). Backs
   * `ai:saveApiKey`, `ai:hasApiKey`, `ai:deleteApiKey`, and
   * `ai:getMaskedApiKey`, plus the cloud-fallback probe used by
   * `ai:deleteLocalModel`.
   */
  db: IDatabaseAccess | null;

  /**
   * SettingsService — backs the `ai.<provider>.configured` flag persistence
   * (`ai:saveApiKey`, `ai:deleteApiKey`), the `ai.localModelDeleted`
   * deletion flag (`ai:getLocalModelInfoV2`, `ai:deleteLocalModel`), the
   * `ai.cloudConsented` consent probe used by the local-model deletion
   * fallback check, and the per-provider token-usage counters reset by
   * `ai:resetUsage`.
   *
   * `ai:redownloadLocalModel` needs no service since Story 91.3: it refuses
   * with `LOCAL_MODEL_RETIRED` and never downloads the bundled model or
   * writes a setting (generation runs on Ollama, AD-29).
   */
  kgSettingsService: SettingsService | null;

  /**
   * AIProviderManager — the generation port (AD-29). No handler in this file
   * reads it since Story 91.3 retired the bundled-model download; it stays
   * on the services bag for the local AI status work (Story 91.2).
   */
  aiProviderManager: AIProviderManager | null;
}
