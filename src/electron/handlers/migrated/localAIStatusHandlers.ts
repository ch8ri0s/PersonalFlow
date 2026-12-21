// SPDX-License-Identifier: EUPL-1.2
/**
 * Local AI status IPC (AD-29, Story 91.2).
 *
 * - `ai:getLocalAIStatus` returns the one status read (eight states, facts
 *   behind it); `recheck` forces a fresh read, otherwise the cache serves.
 * - `ai:adoptFoundLocalModel` ("Use this model", Story 91.9) saves the found
 *   model as `ai.model` only when a fresh read still finds it, and returns
 *   the status after it.
 * - `ai:getLocalModelChoices` (Settings model picker, Story 91.10) returns
 *   the model in use and the models offered.
 * - `ai:setLocalModel` saves a picked model as `ai.model` only when main's
 *   recomputed choices still offer it and it is not already in use; returns
 *   the status after it.
 *
 * No handler talks to Ollama: `LocalAIStatusService` (owned by
 * `AIProviderManager`) is the only prober. Registered directly from
 * `registerHandlers.ts`.
 */
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { AiProviderHandlerServices } from './ai-provider-services.types';
import { schemas } from '../../validation/schemas';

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

  // Each read lists installed models (tags + capped show probes).
  factory.register({
    channel: 'ai:getLocalModelChoices',
    schema: schemas.ai.getLocalModelChoices,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    requires: requiresAIProviderManager,
    handler: async (_params, _event, _context, aiProviderManager) => {
      const choices = await aiProviderManager.getLocalModelChoices();
      return { success: true, data: choices };
    },
  });

  factory.register({
    channel: 'ai:setLocalModel',
    schema: schemas.ai.setLocalModel,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    requires: requiresAIProviderManager,
    handler: async (params, _event, _context, aiProviderManager) => {
      const status = await aiProviderManager.setLocalModel(params.model);
      return { success: true, data: status };
    },
  });
}
