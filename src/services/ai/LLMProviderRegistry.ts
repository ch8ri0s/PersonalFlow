// SPDX-License-Identifier: EUPL-1.2
/**
 * LLM Provider Registry (Story 29.1)
 *
 * Multi-tier LLM provider registry using Vercel AI SDK alongside the existing
 * AIProviderManager. Handles text generation routing only — embeddings and the
 * existing extraction/dedup pipeline remain on AIProviderManager + TransformersProvider.
 *
 * Priority: user preference > Ollama (local) > Anthropic > OpenAI > Mistral > null
 *
 * null means "fall back to existing Gemma-3-1B-IT path via AIProviderManager".
 */

import {
  createProviderRegistry,
  wrapLanguageModel,
  type LanguageModel,
} from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createMistral } from '@ai-sdk/mistral';
import { createOllama } from 'ai-sdk-ollama';
import { logger } from '../../utils/logger';
import type { LLMConfig, LLMTask } from './llm-types';
import { LLMTier } from './llm-types';
import type {
  ConsentService,
  IntegrationType,
} from '../kg/privacy/ConsentService';
import type { SecureConfigService } from '../kg/SecureConfigService';
import type { SettingsService } from '../kg/SettingsService';
import {
  createPrivacyMiddleware,
  isCloudProvider,
} from './middleware/PrivacyMiddleware';
import { createAuditMiddleware } from './middleware/AuditMiddleware';
import type { AuditLogService } from '../kg/privacy/AuditLogService';

/** Cache TTL for Ollama availability checks (5 seconds) */
const OLLAMA_CACHE_TTL_MS = 5000;

/** Default Ollama model to use for text generation */
const DEFAULT_OLLAMA_MODEL = 'llama3';

/** Default cloud model IDs */
const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-4-20250514';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const DEFAULT_MISTRAL_MODEL = 'mistral-large-latest';

interface OllamaAvailabilityCache {
  available: boolean;
  checkedAt: number;
}

/**
 * Multi-tier LLM provider registry using Vercel AI SDK.
 *
 * INDEPENDENT from AIProviderManager — does not touch embeddings, entity
 * extraction, or dedup pipelines.
 */
/** Internal registry type — we use 'any' providers map for runtime flexibility */
type ProviderRegistryInstance = {
  languageModel: (id: string) => LanguageModel;
};

export class LLMProviderRegistry {
  private registry: ProviderRegistryInstance | null = null;
  private config: LLMConfig;
  private ollamaCache: OllamaAvailabilityCache | null = null;
  private middlewareStack: import('ai').LanguageModelMiddleware[] = [];

  constructor(
    private readonly secureConfigService: SecureConfigService,
    private readonly consentService: ConsentService,
    private readonly settingsService: SettingsService,
    private readonly auditLogService?: AuditLogService
  ) {
    // Safe defaults — real config loaded via initialize()
    this.config = {
      ollamaUrl: 'http://localhost:11434',
      anthropicApiKey: null,
      openaiApiKey: null,
      mistralApiKey: null,
      preferredTier: 'auto',
      localModelDeleted: false,
    };
  }

  /**
   * Initialize the registry by loading credentials, consent, and preferences
   * from their authoritative sources.
   */
  async initialize(): Promise<void> {
    await this.loadConfig();
    this.buildRegistry();
  }

  /**
   * Load configuration from authoritative sources.
   * Credentials from SecureConfigService, consent from ConsentService,
   * preferences from SettingsService.
   */
  private async loadConfig(): Promise<void> {
    const encryptionAvailable =
      this.secureConfigService.isEncryptionAvailable();
    if (!encryptionAvailable) {
      logger.warn(
        '[LLMProviderRegistry] safeStorage unavailable — cloud providers disabled (API keys untrusted in memory-only storage)'
      );
    }

    const [anthropicKey, openaiKey, mistralKey] =
      await this.loadCloudApiKeys(encryptionAvailable);

    const preferredTierResult =
      await this.settingsService.getSetting('ai.preferredTier');
    const localModelDeletedResult = await this.settingsService.getSetting(
      'ai.localModelDeleted'
    );

    this.config = {
      ollamaUrl: 'http://localhost:11434',
      anthropicApiKey: anthropicKey,
      openaiApiKey: openaiKey,
      mistralApiKey: mistralKey,
      preferredTier: ((preferredTierResult.data as string | null) ??
        'auto') as LLMConfig['preferredTier'],
      localModelDeleted:
        (localModelDeletedResult.data as boolean | null) ?? false,
    };

    if (this.config.localModelDeleted) {
      logger.info(
        '[LLMProviderRegistry] ai.localModelDeleted=true — in-app SLM unavailable (relevant for 29-4/29-5)'
      );
    }
  }

  /**
   * Load API keys from secure storage, gating on per-provider consent.
   * Returns [anthropicKey, openaiKey, mistralKey] — each null if not configured/consented.
   */
  private async loadCloudApiKeys(
    encryptionAvailable: boolean
  ): Promise<[string | null, string | null, string | null]> {
    if (!encryptionAvailable) {
      return [null, null, null];
    }

    const AI_CONSENT_TYPES: [
      IntegrationType,
      IntegrationType,
      IntegrationType,
    ] = ['ai_cloud_anthropic', 'ai_cloud_openai', 'ai_cloud_mistral'];

    const [anthropicConsent, openaiConsent, mistralConsent] = await Promise.all(
      [
        this.consentService.hasConsent(AI_CONSENT_TYPES[0]),
        this.consentService.hasConsent(AI_CONSENT_TYPES[1]),
        this.consentService.hasConsent(AI_CONSENT_TYPES[2]),
      ]
    );

    const [anthropicCreds, openaiCreds, mistralCreds] = await Promise.all([
      anthropicConsent.data === true
        ? this.secureConfigService.getIntegrationCredentials('anthropic')
        : null,
      openaiConsent.data === true
        ? this.secureConfigService.getIntegrationCredentials('openai')
        : null,
      mistralConsent.data === true
        ? this.secureConfigService.getIntegrationCredentials('mistral')
        : null,
    ]);

    return [
      anthropicCreds?.access_token ?? null,
      openaiCreds?.access_token ?? null,
      mistralCreds?.access_token ?? null,
    ];
  }

  /**
   * Build (or rebuild) the Vercel AI SDK provider registry from current config.
   * Ollama is always registered (may not be running) — no middleware applied.
   * Cloud providers are registered as bare providers; middleware is applied
   * in getModel() when a specific model is resolved. This allows the registry
   * to remain provider-centric while middleware wraps individual model instances.
   */
  private buildRegistry(): void {
    const providers: Record<string, unknown> = {};

    // Build middleware stack for cloud providers (Story 29.2)
    const privacyMiddleware = createPrivacyMiddleware(
      this.consentService,
      this.auditLogService
    );
    this.middlewareStack = this.auditLogService
      ? [privacyMiddleware, createAuditMiddleware(this.auditLogService)]
      : [privacyMiddleware];

    // Tier 2: Ollama — always registered, no middleware (local = always allowed)
    providers[LLMTier.LOCAL_OLLAMA] = createOllama({
      baseURL: `${this.config.ollamaUrl ?? 'http://localhost:11434'}/api`,
    });

    // Tier 3: Cloud providers — registered as bare provider factories;
    // middleware wrapping happens in getModel() for each resolved model instance
    if (this.config.anthropicApiKey) {
      providers[LLMTier.CLOUD_ANTHROPIC] = createAnthropic({
        apiKey: this.config.anthropicApiKey,
      });
    }
    if (this.config.openaiApiKey) {
      providers[LLMTier.CLOUD_OPENAI] = createOpenAI({
        apiKey: this.config.openaiApiKey,
      });
    }
    if (this.config.mistralApiKey) {
      providers[LLMTier.CLOUD_MISTRAL] = createMistral({
        apiKey: this.config.mistralApiKey,
      });
    }

    this.registry = createProviderRegistry(
      providers as Parameters<typeof createProviderRegistry>[0]
    ) as unknown as ProviderRegistryInstance;

    const registeredTiers = Object.keys(providers);
    logger.info('[LLMProviderRegistry] Registry built', {
      tiers: registeredTiers,
      middlewares: this.auditLogService ? ['privacy', 'audit'] : ['privacy'],
    });
  }

  /**
   * Get a LanguageModel instance from the registry by model ID.
   * Model ID format: "provider:model-name" (e.g. "ollama:llama3", "anthropic:claude-sonnet-4-20250514")
   *
   * Cloud provider models are automatically wrapped with privacy + audit middleware (Story 29.2).
   * Local (Ollama) models are returned unwrapped.
   */
  getModel(modelId: string): LanguageModel {
    if (!this.registry) {
      throw new Error(
        '[LLMProviderRegistry] Registry not initialized — call initialize() first'
      );
    }
    const model = this.registry.languageModel(modelId);

    // Apply privacy + audit middleware to cloud provider models
    const providerPrefix = modelId.split(':')[0] ?? '';
    if (isCloudProvider(providerPrefix) && this.middlewareStack.length > 0) {
      return wrapLanguageModel({
        model: model as Parameters<typeof wrapLanguageModel>[0]['model'],
        middleware: this.middlewareStack,
      });
    }

    return model;
  }

  /**
   * Select the best available model ID for the given task.
   *
   * Returns null when no provider is available — callers should fall back to
   * the existing Gemma-3-1B-IT path via AIProviderManager.
   *
   * Priority: user preference > Ollama > Anthropic > OpenAI > Mistral > null
   */
  async selectModel(_task: LLMTask): Promise<string | null> {
    // 1. User preference (if configured and not 'auto')
    if (this.config.preferredTier && this.config.preferredTier !== 'auto') {
      const preferred = await this.resolvePreferredTier(
        this.config.preferredTier
      );
      if (preferred) return preferred;
    }

    // 2. Ollama — local, no consent needed
    if (await this.isOllamaAvailable()) {
      return `${LLMTier.LOCAL_OLLAMA}:${DEFAULT_OLLAMA_MODEL}`;
    }

    // 3. Anthropic
    if (this.config.anthropicApiKey) {
      return `${LLMTier.CLOUD_ANTHROPIC}:${DEFAULT_ANTHROPIC_MODEL}`;
    }

    // 4. OpenAI
    if (this.config.openaiApiKey) {
      return `${LLMTier.CLOUD_OPENAI}:${DEFAULT_OPENAI_MODEL}`;
    }

    // 5. Mistral
    if (this.config.mistralApiKey) {
      return `${LLMTier.CLOUD_MISTRAL}:${DEFAULT_MISTRAL_MODEL}`;
    }

    // 6. No provider available — caller falls back to existing Gemma-3-1B-IT path
    return null;
  }

  /**
   * Resolve the user's preferred tier to a model ID, if that tier is available.
   * Returns null if the preferred tier is not reachable.
   */
  private async resolvePreferredTier(tier: LLMTier): Promise<string | null> {
    switch (tier) {
      case LLMTier.LOCAL_OLLAMA:
        return (await this.isOllamaAvailable())
          ? `${LLMTier.LOCAL_OLLAMA}:${DEFAULT_OLLAMA_MODEL}`
          : null;
      case LLMTier.CLOUD_ANTHROPIC:
        return this.config.anthropicApiKey
          ? `${LLMTier.CLOUD_ANTHROPIC}:${DEFAULT_ANTHROPIC_MODEL}`
          : null;
      case LLMTier.CLOUD_OPENAI:
        return this.config.openaiApiKey
          ? `${LLMTier.CLOUD_OPENAI}:${DEFAULT_OPENAI_MODEL}`
          : null;
      case LLMTier.CLOUD_MISTRAL:
        return this.config.mistralApiKey
          ? `${LLMTier.CLOUD_MISTRAL}:${DEFAULT_MISTRAL_MODEL}`
          : null;
      default:
        return null;
    }
  }

  /**
   * Check if Ollama is running and reachable.
   *
   * MUST NOT throw — Story 29-4 relies on this as a deletion guard.
   * Returns false on any network/timeout error.
   *
   * Results are cached for up to OLLAMA_CACHE_TTL_MS (5s) so that
   * getAvailableTiers() reflects near-real-time state.
   */
  async isOllamaAvailable(): Promise<boolean> {
    const now = Date.now();

    // Serve from cache if fresh
    if (
      this.ollamaCache &&
      now - this.ollamaCache.checkedAt < OLLAMA_CACHE_TTL_MS
    ) {
      return this.ollamaCache.available;
    }

    let available = false;
    try {
      const resp = await fetch(
        `${this.config.ollamaUrl ?? 'http://localhost:11434'}/api/tags`,
        { signal: AbortSignal.timeout(2000) }
      );
      available = resp.ok;
    } catch {
      // Network errors, timeouts, DNS failures — all treated as unavailable
      available = false;
    }

    this.ollamaCache = { available, checkedAt: now };
    return available;
  }

  /**
   * Return the list of currently available tiers.
   * Ollama reachability is checked in real-time (cached ≤5s).
   * Cloud tiers are available if their API key was loaded at init (or updateConfig).
   */
  async getAvailableTiers(): Promise<LLMTier[]> {
    const tiers: LLMTier[] = [];

    if (await this.isOllamaAvailable()) {
      tiers.push(LLMTier.LOCAL_OLLAMA);
    }
    if (this.config.anthropicApiKey) {
      tiers.push(LLMTier.CLOUD_ANTHROPIC);
    }
    if (this.config.openaiApiKey) {
      tiers.push(LLMTier.CLOUD_OPENAI);
    }
    if (this.config.mistralApiKey) {
      tiers.push(LLMTier.CLOUD_MISTRAL);
    }

    return tiers;
  }

  /**
   * Reconfigure the registry without requiring a restart.
   * Called when the user adds/removes an API key or revokes consent in Settings.
   */
  async updateConfig(config: Partial<LLMConfig>): Promise<void> {
    // Normalize whitespace-only API keys to null to prevent silent auth failures
    const normalized = { ...config };
    for (const key of [
      'anthropicApiKey',
      'openaiApiKey',
      'mistralApiKey',
    ] as const) {
      if (key in normalized && typeof normalized[key] === 'string') {
        const trimmed = (normalized[key] as string).trim();
        normalized[key] = trimmed || null;
      }
    }

    this.config = { ...this.config, ...normalized };

    // Invalidate Ollama cache so next check is fresh
    this.ollamaCache = null;

    // Rebuild the provider registry with the new config
    this.buildRegistry();

    logger.info('[LLMProviderRegistry] Config updated, registry rebuilt', {
      hasAnthropic: this.config.anthropicApiKey !== null,
      hasOpenAI: this.config.openaiApiKey !== null,
      hasMistral: this.config.mistralApiKey !== null,
      preferredTier: this.config.preferredTier,
    });
  }
}
