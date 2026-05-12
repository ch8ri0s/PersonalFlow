// SPDX-License-Identifier: EUPL-1.2
/**
 * AI and Machine Learning IPC Handlers using Factory Pattern
 * Migrated from aiHandlers.ts with Zod validation and rate limiting
 */
import { app } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { AiHandlerServices } from './ai-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { HardwareCompatibilityService } from '../../../services/ai/HardwareCompatibilityService';
import type { HardwareProfile } from '../../../services/ai/HardwareCompatibilityService';
import { consumePendingHardwareRecommendation } from '../../serviceManager';

export function registerAiHandlers(
  factory: IPCHandlerFactory,
  services: AiHandlerServices
): void {
  // AI: Get Local Model Info
  factory.register({
    channel: 'ai:getLocalModelInfo',
    schema: schemas.ai.getLocalModelInfo,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      const modelInfo = {
        textGeneration: {
          model: 'onnx-community/gemma-3-1b-it-ONNX',
          parameters: '1B',
          status: 'loaded',
          description:
            'Gemma 3 1B Instruct model for text generation and entity extraction',
        },
        embeddings: {
          model: 'Xenova/all-MiniLM-L6-v2',
          dimensions: 384,
          status: 'loaded',
          description: 'Sentence transformer for semantic similarity',
        },
        localFirst: true,
        privacyCompliant: true,
        offlineCapable: true,
      };

      return {
        success: true,
        data: modelInfo,
      };
    },
  });

  // AI: Get Status
  factory.register({
    channel: 'ai:getStatus',
    schema: schemas.ai.getStatus,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      const status = {
        intelligenceService: !!services.kgIntelligenceService,
        transformersService: true, // Part of IntelligenceService
        htmlParserService: true, // Part of IntelligenceService
        localModelsReady: true,
        embeddingsEnabled: process.env.ENABLE_EMBEDDINGS === 'true',
      };

      return {
        success: true,
        data: status,
      };
    },
  });

  // AI: Generate Embedding
  factory.register({
    channel: 'ai:generateEmbedding',
    schema: schemas.ai.generateEmbedding,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute (hardware limited)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.generateEmbedding({
        text: params.text,
      });
    },
  });

  // AI: Extract Entities
  factory.register({
    channel: 'ai:extractEntities',
    schema: schemas.ai.extractEntities,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute (expensive)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.extractEntities({
        text: params.text,
        html: params.html,
        entity_types: params.entity_types,
        use_llm: true,
        parse_html: !!params.html,
        ...params.options,
      });
    },
  });

  // AI: Generate Text
  factory.register({
    channel: 'ai:generateText',
    schema: schemas.ai.generateText,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute (expensive)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.generateText({
        prompt: params.prompt,
        ...params.options,
      });
    },
  });

  // AI: Analyze Duplicates
  factory.register({
    channel: 'ai:analyzeDuplicates',
    schema: schemas.ai.analyzeDuplicates,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute (expensive)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Use the intelligence service for duplicate analysis
      // This would use embeddings and LLM analysis for better duplicate detection
      return await services.kgIntelligenceService.analyzeDuplicates(
        params.entity1,
        params.entity2,
        params.entity_type
      );
    },
  });

  // AI: Enrich Entity
  factory.register({
    channel: 'ai:enrichEntity',
    schema: schemas.ai.enrichEntity,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute (expensive)
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgIntelligenceService.enrichEntity({
        entity_id: params.entity_id,
        enrichment_type: params.enrichment_type,
      });
    },
  });

  // AI: Parse HTML
  factory.register({
    channel: 'ai:parseHtml',
    schema: schemas.ai.parseHtml,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Use intelligence service's HTML parsing capabilities
      return await services.kgIntelligenceService.parseHtmlContent({
        html: params.html,
        url: params.url,
        parse_type: params.parse_type || 'auto',
      });
    },
  });

  // AI: Get Processing Statistics
  factory.register({
    channel: 'ai:getStats',
    schema: schemas.ai.getStats,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      if (!services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Intelligence service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const stats = await services.kgIntelligenceService.getProcessingStats();

      return {
        success: true,
        data: stats,
      };
    },
  });

  // AI: Check Hardware Compatibility (Story 23.0)
  factory.register({
    channel: 'ai:checkHardware',
    schema: schemas.ai.checkHardware,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute (expensive, runs once)
    handler: async () => {
      if (!services.kgSettingsService) {
        return {
          success: false,
          error: 'Settings service not available',
        };
      }

      let profile: HardwareProfile;
      try {
        const hardwareService = new HardwareCompatibilityService({
          getGpuInfoFn: () => app.getGPUInfo('complete'),
        });
        profile = await hardwareService.assessCompatibility();
      } catch (error) {
        logger.error('Hardware detection failed', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          success: false,
          error: 'Hardware detection failed',
        };
      }

      try {
        // Persist profile as Setting entity
        await services.kgSettingsService.setSetting({
          key: 'ai_hardware_profile',
          value: JSON.stringify(profile),
          category: 'ai',
          description:
            'Hardware compatibility assessment for local LLM inference',
        });

        // Auto-configure AI provider preference based on verdict
        // ai-limited also gets 'auto' — the fallback chain (Ollama → Transformers.js)
        // is the best we can do on constrained hardware; there's no 'disabled' mode.
        const providerPreference =
          profile.verdict === 'ollama-recommended' ? 'ollama' : 'auto';
        await services.kgSettingsService.setSetting({
          key: 'ai_provider_preference',
          value: providerPreference,
          category: 'ai',
          description: `AI provider preference (auto-set by hardware check: ${profile.verdict})`,
        });

        logger.info('Hardware profile persisted', {
          verdict: profile.verdict,
          provider_preference: providerPreference,
        });
      } catch (error) {
        logger.error('Failed to persist hardware profile', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          success: false,
          error: 'Failed to save hardware profile',
        };
      }

      return {
        success: true,
        data: profile,
      };
    },
  });

  // AI: Get Cached Hardware Profile (Story 23.0)
  factory.register({
    channel: 'ai:getHardwareProfile',
    schema: schemas.ai.getHardwareProfile,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      if (!services.kgSettingsService) {
        return { success: true, data: null };
      }

      const result = await services.kgSettingsService.getSetting(
        'ai_hardware_profile'
      );

      if (!result.success || !result.data) {
        return { success: true, data: null };
      }

      try {
        const raw =
          typeof result.data === 'string'
            ? JSON.parse(result.data)
            : result.data;

        // Structural validation — ensure all required fields exist
        const VALID_VERDICTS = [
          'local-capable',
          'ollama-recommended',
          'ai-limited',
        ];
        if (
          raw &&
          typeof raw.verdict === 'string' &&
          VALID_VERDICTS.includes(raw.verdict) &&
          typeof raw.total_ram_gb === 'number' &&
          typeof raw.cpu_arch === 'string' &&
          typeof raw.platform === 'string' &&
          typeof raw.is_apple_silicon === 'boolean' &&
          typeof raw.checked_at === 'string'
        ) {
          return { success: true, data: raw as HardwareProfile };
        }

        logger.warn('Cached hardware profile has invalid shape, discarding');
        return { success: true, data: null };
      } catch {
        logger.warn('Failed to parse cached hardware profile');
        return { success: true, data: null };
      }
    },
  });

  // AI: Reset Hardware Profile (force re-check) (Story 23.0)
  factory.register({
    channel: 'ai:resetHardwareProfile',
    schema: schemas.ai.resetHardwareProfile,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      if (!services.kgSettingsService) {
        return { success: false, error: 'Settings service not available' };
      }

      // Clear both cached profile and provider preference so next checkHardware
      // call re-assesses without a stale preference being reapplied on restart
      await services.kgSettingsService.setSetting({
        key: 'ai_hardware_profile',
        value: null,
        category: 'ai',
        description: 'Hardware profile cleared for re-check',
      });
      await services.kgSettingsService.setSetting({
        key: 'ai_provider_preference',
        value: null,
        category: 'ai',
        description: 'Provider preference cleared for re-check',
      });

      logger.info('Hardware profile and provider preference reset');

      return { success: true, data: null };
    },
  });

  // AI: Poll pending hardware recommendation (P-3 fix: renderer may not be ready when event fires)
  factory.register({
    channel: 'ai:getPendingHardwareRecommendation',
    schema: schemas.ai.getPendingHardwareRecommendation,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      const pending = consumePendingHardwareRecommendation();
      return { success: true, data: pending };
    },
  });

  // AI: Check Ollama status (BS-2: Ollama install status in Settings)
  factory.register({
    channel: 'ai:getOllamaStatus',
    schema: schemas.ai.getOllamaStatus,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);
        const response = await globalThis.fetch(
          'http://localhost:11434/api/tags',
          { method: 'GET', signal: controller.signal }
        );
        clearTimeout(timeoutId);
        return {
          success: true,
          data: { installed: true, running: response.ok },
        };
      } catch {
        return {
          success: true,
          data: { installed: false, running: false },
        };
      }
    },
  });

  logger.info('AI handlers registered with factory');
}
