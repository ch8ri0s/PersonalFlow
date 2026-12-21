// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the local AI status IPC handlers
 * (`localAIStatusHandlers.ts`).
 *
 * Replaces the dependency on the deprecated `Services` aggregate with the one
 * field those handlers consume, so a missing field fails at compile time. The
 * field name matches the `Services` property, so the wide aggregate passed in
 * src/electron/handlers/registerHandlers.ts stays structurally assignable.
 *
 * The API-key, bundled-model and hardware-profile handlers this interface also
 * served (`aiProviderHandlers.ts`, `aiHandlers.ts`) were removed by DW-823:
 * no renderer caller remained once the cloud providers were retired.
 */

import type { AIProviderManager } from '../../../services/ai/AIProviderManager';

export interface AiProviderHandlerServices {
  /**
   * AIProviderManager — the generation port (AD-29). It owns
   * `LocalAIStatusService`, the only Ollama prober.
   */
  aiProviderManager: AIProviderManager | null;
}
