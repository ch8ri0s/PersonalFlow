// SPDX-License-Identifier: EUPL-1.2
/**
 * Local AI status IPC (AD-29, Story 91.2).
 *
 * - `ai:getLocalAIStatus` returns the one status read (eight states, facts
 *   behind it); `recheck` forces a fresh read, otherwise the cache serves.
 * - `ai:adoptFoundLocalModel` ("Use this model", Story 91.9) saves the found
 *   model as `ai.model` only when a fresh read still finds it, and returns
 *   the status after it.
 * - `ai:getOllamaStatus` is a no-probe adapter over the same read, kept for
 *   the two legacy Settings readers until Story 91.10 deletes them.
 *
 * Neither handler talks to Ollama: `LocalAIStatusService` (owned by
 * `AIProviderManager`) is the only prober. Registered from
 * `registerAiProviderHandlers`.
 */
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { AiProviderHandlerServices } from './ai-provider-services.types';
import type { LocalAIState } from '../../../services/ai/LocalAIStatusService';
import { schemas } from '../../validation/schemas';

/** States in which Ollama answered the version probe (legacy `running`). */
const OLLAMA_RUNNING_STATES: ReadonlySet<LocalAIState> = new Set([
  'ollama_outdated',
  'model_missing',
  'other_model_available',
  'ready',
]);

export function registerLocalAIStatusHandlers(
  factory: IPCHandlerFactory,
  services: AiProviderHandlerServices
): void {
  const requiresAIProviderManager = {
    service: () => services.aiProviderManager,
    error: 'AI provider manager not available',
  };

  // 120/min leaves room for the renderer's 3 s recheck (Stories 91.9/91.10).
  factory.register({
    channel: 'ai:getLocalAIStatus',
    schema: schemas.ai.getLocalAIStatus,
    rateLimit: { maxRequests: 120, windowMs: 60000 },
    requires: requiresAIProviderManager,
    handler: async (params, _event, _context, aiProviderManager) => {
      const status = await aiProviderManager.getLocalAIStatus({
        recheck: params.recheck === true,
      });
      return { success: true, data: status };
    },
  });

  factory.register({
    channel: 'ai:adoptFoundLocalModel',
    schema: schemas.ai.adoptFoundLocalModel,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    requires: requiresAIProviderManager,
    handler: async (params, _event, _context, aiProviderManager) => {
      const status = await aiProviderManager.adoptFoundLocalModel(params.model);
      return { success: true, data: status };
    },
  });

  factory.register({
    channel: 'ai:getOllamaStatus',
    schema: schemas.ai.getOllamaStatus,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    requires: requiresAIProviderManager,
    handler: async (_params, _event, _context, aiProviderManager) => {
      const { state } = await aiProviderManager.getLocalAIStatus();
      const running = OLLAMA_RUNNING_STATES.has(state);
      return {
        success: true,
        data: { installed: running || state === 'not_running', running },
      };
    },
  });
}
