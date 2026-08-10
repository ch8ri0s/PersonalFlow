// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Provider IPC Handlers using Factory Pattern
 * Handles API key storage, connection testing, and local model management
 * for the multi-tier LLM provider system (Story 29.4)
 */
import { app, BrowserWindow } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { AiProviderHandlerServices } from './ai-provider-services.types';
import { logger } from '../../../utils/logger';
import { SecureConfigService } from '../../../services/kg/SecureConfigService';
import { CLOUD_AI_PROVIDERS_ENABLED } from '../../../shared/featureFlags';
import { getSharedAuditLogService } from './privacyHandlers';

const VALID_PROVIDERS = ['anthropic', 'openai', 'mistral'] as const;
type AIProviderName = (typeof VALID_PROVIDERS)[number];

// ── Zod Schemas ──

const providerSchema = z.enum(VALID_PROVIDERS);

/** API key: non-empty, capped at 512 chars, no control characters (prevents CRLF header injection). */
const apiKeySchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[\x20-\x7E]+$/, 'API key contains invalid characters');

const saveApiKeySchema = z.object({
  provider: providerSchema,
  api_key: apiKeySchema,
});

const providerParamSchema = z.object({
  provider: providerSchema,
});

const testConnectionSchema = z.object({
  provider: providerSchema,
  api_key: apiKeySchema,
});

const noParamsSchema = z.object({});

// ── Helpers ──

function integrationId(provider: AIProviderName): string {
  return `ai_${provider}`;
}

function maskApiKey(key: string): string {
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

async function testAnthropicConnection(
  apiKey: string
): Promise<{ model_name: string }> {
  const response = await globalThis.fetch(
    'https://api.anthropic.com/v1/messages',
    {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1,
        messages: [{ role: 'user', content: 'hi' }],
      }),
      signal: AbortSignal.timeout(10_000),
    }
  );

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `Anthropic API error ${response.status}: ${body || response.statusText}`
    );
  }

  const data = (await response.json()) as { model?: string };
  return { model_name: data.model || 'claude-sonnet-4-20250514' };
}

async function testOpenAIConnection(
  apiKey: string
): Promise<{ model_name: string }> {
  const response = await globalThis.fetch('https://api.openai.com/v1/models', {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `OpenAI API error ${response.status}: ${body || response.statusText}`
    );
  }

  const data = (await response.json()) as {
    data?: Array<{ id: string }>;
  };
  const firstModel = data.data?.[0]?.id || 'gpt-4o';
  return { model_name: firstModel };
}

async function testMistralConnection(
  apiKey: string
): Promise<{ model_name: string }> {
  const response = await globalThis.fetch('https://api.mistral.ai/v1/models', {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `Mistral API error ${response.status}: ${body || response.statusText}`
    );
  }

  const data = (await response.json()) as {
    data?: Array<{ id: string }>;
  };
  const firstModel = data.data?.[0]?.id || 'mistral-large-latest';
  return { model_name: firstModel };
}

// ── Local Model Helpers ──

/**
 * Directory where Transformers.js caches downloaded model files. MUST match
 * the `modelsPath` passed to AIProviderManager in intelligence-services.ts
 * so "installed" status checks see what the downloader wrote.
 */
function getModelsCachePath(): string {
  return path.join(app.getPath('userData'), 'models');
}

function getTextModelPath(): string {
  return path.join(
    getModelsCachePath(),
    'onnx-community',
    'gemma-3-1b-it-ONNX'
  );
}

async function getDirectorySize(dirPath: string): Promise<number> {
  let totalSize = 0;
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        totalSize += await getDirectorySize(fullPath);
      } else {
        const stat = await fs.stat(fullPath);
        totalSize += stat.size;
      }
    }
  } catch {
    // Directory may not exist
  }
  return totalSize;
}

function getSecureConfigService(
  services: AiProviderHandlerServices
): SecureConfigService | null {
  if (!services.db) {
    return null;
  }
  return new SecureConfigService(services.db);
}

/** True when a local Ollama daemon answers within the probe timeout. */
async function hasOllamaFallback(): Promise<boolean> {
  try {
    const response = await globalThis.fetch('http://localhost:11434/api/tags', {
      method: 'GET',
      signal: AbortSignal.timeout(2_000),
    });
    return response.ok;
  } catch {
    return false; // Ollama not available
  }
}

/** True when global cloud consent has been granted. */
async function hasCloudConsent(
  services: AiProviderHandlerServices
): Promise<boolean> {
  if (!services.kgSettingsService) {
    return false;
  }
  const consentResult =
    await services.kgSettingsService.getSetting('ai.cloudConsented');
  return (
    consentResult.success &&
    (consentResult.data === true || consentResult.data === 'true')
  );
}

/** First cloud provider holding both a stored key and global consent. */
async function findCloudFallback(
  services: AiProviderHandlerServices
): Promise<{ available: boolean; fallback_provider?: string }> {
  try {
    const secureConfig = getSecureConfigService(services);
    if (!secureConfig) return { available: false };
    for (const provider of VALID_PROVIDERS) {
      const creds = await secureConfig.getIntegrationCredentials(
        integrationId(provider)
      );
      if (creds?.access_token && (await hasCloudConsent(services))) {
        return {
          available: true,
          fallback_provider:
            provider.charAt(0).toUpperCase() + provider.slice(1),
        };
      }
    }
  } catch {
    // SecureConfigService not available
  }
  return { available: false };
}

async function hasExternalFallback(
  services: AiProviderHandlerServices
): Promise<{ available: boolean; fallback_provider?: string }> {
  if (await hasOllamaFallback()) {
    return { available: true, fallback_provider: 'Ollama' };
  }

  // Cloud providers count only while the cloud tier is enabled. With
  // CLOUD_AI_PROVIDERS_ENABLED=false a stored cloud key is unreachable at
  // runtime, so it must NOT count as a fallback that would allow deleting
  // the local model (fail closed).
  if (!CLOUD_AI_PROVIDERS_ENABLED) {
    return { available: false };
  }
  return findCloudFallback(services);
}

// ── Handler Registration ──

export function registerAiProviderHandlers(
  factory: IPCHandlerFactory,
  services: AiProviderHandlerServices
): void {
  // AI Provider: Save API Key
  factory.register({
    channel: 'ai:saveApiKey',
    schema: saveApiKeySchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      // Cloud tier disabled: refuse to store new cloud API keys (the renderer
      // no longer offers this UI; enforce it in the main process too).
      if (!CLOUD_AI_PROVIDERS_ENABLED) {
        return {
          success: false,
          error: 'CLOUD_AI_PROVIDERS_DISABLED',
        };
      }
      const secureConfig = getSecureConfigService(services);
      if (!secureConfig) {
        return {
          success: false,
          error: 'Database not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      await secureConfig.storeIntegrationCredentials(
        integrationId(params.provider),
        { access_token: params.api_key }
      );

      // Persist configured flag in settings
      if (!services.kgSettingsService) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      await services.kgSettingsService.setSetting({
        key: `ai.${params.provider}.configured`,
        value: 'true',
        category: 'ai',
        description: `${params.provider} API key configured`,
      });

      logger.info('AI API key saved', { provider: params.provider });
      return { success: true, data: null };
    },
  });

  // AI Provider: Check which providers have API keys
  factory.register({
    channel: 'ai:hasApiKey',
    schema: noParamsSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const secureConfig = getSecureConfigService(services);
      if (!secureConfig) {
        return {
          success: false,
          error: 'Database not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      const result: Record<string, boolean> = {};
      for (const provider of VALID_PROVIDERS) {
        const creds = await secureConfig.getIntegrationCredentials(
          integrationId(provider)
        );
        result[provider] = !!creds?.access_token;
      }
      return { success: true, data: result };
    },
  });

  // AI Provider: Delete API Key
  factory.register({
    channel: 'ai:deleteApiKey',
    schema: providerParamSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      const secureConfig = getSecureConfigService(services);
      if (!secureConfig) {
        return {
          success: false,
          error: 'Database not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      await secureConfig.deleteIntegrationCredentials(
        integrationId(params.provider)
      );

      // Clear configured flag
      if (!services.kgSettingsService) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      await services.kgSettingsService.setSetting({
        key: `ai.${params.provider}.configured`,
        value: 'false',
        category: 'ai',
        description: `${params.provider} API key removed`,
      });

      logger.info('AI API key deleted', { provider: params.provider });
      return { success: true, data: null };
    },
  });

  // AI Provider: Get Masked API Key
  factory.register({
    channel: 'ai:getMaskedApiKey',
    schema: providerParamSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      const secureConfig = getSecureConfigService(services);
      if (!secureConfig) {
        return {
          success: false,
          error: 'Database not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      const creds = await secureConfig.getIntegrationCredentials(
        integrationId(params.provider)
      );
      const maskedKey = creds?.access_token
        ? maskApiKey(creds.access_token)
        : null;
      return { success: true, data: { maskedKey } };
    },
  });

  // AI Provider: Test Connection
  factory.register({
    channel: 'ai:testConnection',
    schema: testConnectionSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      interface TestConnectionResult {
        connected: boolean;
        model_name?: string;
        error?: string;
      }

      // Cloud tier disabled: never contact a cloud endpoint, not even for a
      // connection test (fail closed).
      if (!CLOUD_AI_PROVIDERS_ENABLED) {
        return {
          success: false,
          error: 'CLOUD_AI_PROVIDERS_DISABLED',
        };
      }

      try {
        let result: { model_name: string };

        switch (params.provider) {
          case 'anthropic':
            result = await testAnthropicConnection(params.api_key);
            break;
          case 'openai':
            result = await testOpenAIConnection(params.api_key);
            break;
          case 'mistral':
            result = await testMistralConnection(params.api_key);
            break;
        }

        const data: TestConnectionResult = {
          connected: true,
          model_name: result.model_name,
        };
        return { success: true, data };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Connection test failed';
        logger.warn('AI provider connection test failed', {
          provider: params.provider,
          error: message,
        });
        const data: TestConnectionResult = {
          connected: false,
          error: message,
        };
        return { success: true, data };
      }
    },
  });

  // AI Provider: Get local model info (enhanced)
  factory.register({
    channel: 'ai:getLocalModelInfoV2',
    schema: noParamsSchema,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => {
      const modelPath = getTextModelPath();
      let installed = false;
      let sizeBytes = 0;

      try {
        await fs.access(modelPath);
        installed = true;
        sizeBytes = await getDirectorySize(modelPath);
      } catch {
        // Not installed
      }

      // Check persisted deletion flag
      let deletedFlag = false;
      if (services.kgSettingsService) {
        const result = await services.kgSettingsService.getSetting(
          'ai.localModelDeleted'
        );
        if (
          result.success &&
          (result.data === true || result.data === 'true')
        ) {
          deletedFlag = true;
        }
      }

      return {
        success: true,
        data: {
          installed: installed && !deletedFlag,
          sizeBytes,
          cachePath: modelPath,
          modelId: 'onnx-community/gemma-3-1b-it-ONNX',
        },
      };
    },
  });

  // AI Provider: Delete local model
  factory.register({
    channel: 'ai:deleteLocalModel',
    schema: noParamsSchema,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      // Guard: must have external fallback
      const fallback = await hasExternalFallback(services);
      if (!fallback.available) {
        return {
          success: false,
          error: 'LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK',
        };
      }

      const modelPath = getTextModelPath();

      // Measure size before delete
      let sizeBytes = 0;
      try {
        sizeBytes = await getDirectorySize(modelPath);
      } catch {
        // Ignore
      }

      // Note: TransformersProvider.cleanup() is not called here because it is
      // internal to AIProviderManager (no public accessor). fs.rm with force:true
      // handles open file handles on all platforms. The deletion flag prevents
      // the provider from reloading the model on next use.

      // Delete model directory only (NOT the parent cache or embeddings)
      try {
        await fs.rm(modelPath, { recursive: true, force: true });
      } catch (error) {
        logger.error('Failed to delete local model', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          success: false,
          error: 'Failed to delete model files',
        };
      }

      // Verify deletion
      try {
        await fs.access(modelPath);
        return {
          success: false,
          error: 'Model directory still exists after deletion',
        };
      } catch {
        // Expected: directory no longer exists
      }

      // Persist deletion flag
      if (!services.kgSettingsService) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      await services.kgSettingsService.setSetting({
        key: 'ai.localModelDeleted',
        value: 'true',
        category: 'ai',
        description: 'Local text model deleted by user',
      });

      // Emit audit log entry
      try {
        const getAuditLogService = getSharedAuditLogService();
        const auditLogService = getAuditLogService();
        await auditLogService.logEvent(
          'ai_processing',
          `Local AI model deleted (${(sizeBytes / 1024 / 1024).toFixed(0)} MB freed)`,
          {
            processed_locally: true,
            metadata_json: JSON.stringify({
              event_type: 'ai_local_model_deleted',
              size_bytes_freed: sizeBytes,
              fallback_provider: fallback.fallback_provider,
              user_confirmed: true,
            }),
          }
        );
      } catch (auditError) {
        // Don't fail deletion if audit logging fails
        logger.warn('Failed to emit audit log for model deletion', {
          error:
            auditError instanceof Error
              ? auditError.message
              : String(auditError),
        });
      }

      logger.info('Local model deleted', {
        size_bytes_freed: sizeBytes,
        fallback_provider: fallback.fallback_provider,
      });

      return {
        success: true,
        data: {
          sizeBytesFreed: sizeBytes,
          fallbackProvider: fallback.fallback_provider,
        },
      };
    },
  });

  // AI Provider: Re-download local model (actually downloads + streams progress)
  factory.register({
    channel: 'ai:redownloadLocalModel',
    schema: noParamsSchema,
    rateLimit: { maxRequests: 3, windowMs: 60000 },
    handler: async () => {
      if (!services.kgSettingsService) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      if (!services.aiProviderManager) {
        return {
          success: false,
          error: 'AI provider manager not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Clear deletion flag up-front so concurrent reads see the expected state.
      // If the download fails later we restore it.
      await services.kgSettingsService.setSetting({
        key: 'ai.localModelDeleted',
        value: 'false',
        category: 'ai',
        description: 'Local text model re-download initiated',
      });

      const broadcast = (data: unknown): void => {
        for (const window of BrowserWindow.getAllWindows()) {
          window.webContents.send('ai:localModelDownloadProgress', data);
        }
      };

      try {
        logger.info('Local model download started');
        broadcast({ status: 'initiate' });
        const result = await services.aiProviderManager.downloadLocalTextModel(
          (event: unknown) => broadcast(event)
        );
        broadcast({ status: 'ready', modelId: result.modelId });
        logger.info('Local model download complete', result);
        return {
          success: true,
          data: { message: 'Download complete', modelId: result.modelId },
        };
      } catch (error) {
        // Restore deletion flag on failure so the UI reflects reality
        await services.kgSettingsService.setSetting({
          key: 'ai.localModelDeleted',
          value: 'true',
          category: 'ai',
          description: 'Restored after failed download',
        });
        const message =
          error instanceof Error ? error.message : 'Download failed';
        broadcast({ status: 'error', error: message });
        logger.error('Local model download failed', {
          error: message,
        });
        return { success: false, error: message };
      }
    },
  });

  // AI Provider: Reset token usage
  factory.register({
    channel: 'ai:resetUsage',
    schema: noParamsSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      if (!services.kgSettingsService) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const usageKeys = [
        'ai.usage.anthropic.promptTokens',
        'ai.usage.anthropic.completionTokens',
        'ai.usage.openai.promptTokens',
        'ai.usage.openai.completionTokens',
        'ai.usage.mistral.promptTokens',
        'ai.usage.mistral.completionTokens',
      ];

      for (const key of usageKeys) {
        await services.kgSettingsService.setSetting({
          key,
          value: '0',
          category: 'ai',
          description: 'Token usage counter (reset)',
        });
      }

      await services.kgSettingsService.setSetting({
        key: 'ai.usage.resetDate',
        value: new Date().toISOString(),
        category: 'ai',
        description: 'Token usage last reset date',
      });

      return { success: true, data: null };
    },
  });

  logger.info('AI provider handlers registered with factory');
}
