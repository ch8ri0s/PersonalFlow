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
 *
 * Cloud tier gate: while `CLOUD_AI_PROVIDERS_ENABLED` is false
 * (src/shared/featureFlags.ts), the cloud tier is disabled end-to-end and the
 * registry FAILS CLOSED to local: stored cloud API keys are never loaded,
 * cloud providers are never registered, and a stored `ai.mode === 'cloud'`
 * resolves to `'local'` so selectModel() returns null (in-app SLM) instead of
 * ever selecting a cloud model.
 */

import { createProviderRegistry, type LanguageModel } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createMistral } from '@ai-sdk/mistral';
import { createOllama } from 'ai-sdk-ollama';
import { CLOUD_AI_PROVIDERS_ENABLED } from '../../shared/featureFlags';
import { logger } from '../../utils/logger';
import type { LLMConfig, LLMTask } from './llm-types';
import { LLMTier } from './llm-types';
import type {
  ConsentService,
  IntegrationType,
} from '../kg/privacy/ConsentService';
import type { SecureConfigService } from '../kg/SecureConfigService';
import type { SettingsService } from '../kg/SettingsService';
import type { AICloudProvider, AIMode } from './types';
import { AIModeProviderUnavailableError } from './types';
import { derivePreferredTier } from './helpers/AIModeSync';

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
  /** User-selected AI mode from `ai.mode` setting (Layer 2 authoritative). */
  private mode: AIMode = 'local';
  /** Active cloud provider when `mode='cloud'`. */
  private cloudProvider: AICloudProvider = 'anthropic';

  constructor(
    private readonly secureConfigService: SecureConfigService,
    private readonly consentService: ConsentService,
    private readonly settingsService: SettingsService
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

    // Layer 2: ai.mode + ai.cloudProvider are authoritative. preferredTier is
    // kept in sync by the renderer via derivePreferredTier() for legacy readers.
    const [modeResult, cloudProviderResult, localModelDeletedResult] =
      await Promise.all([
        this.settingsService.getSetting('ai.mode'),
        this.settingsService.getSetting('ai.cloudProvider'),
        this.settingsService.getSetting('ai.localModelDeleted'),
      ]);

    const modeValue = modeResult.data as string | null;
    if (
      modeValue === 'local' ||
      modeValue === 'ollama' ||
      (modeValue === 'cloud' && CLOUD_AI_PROVIDERS_ENABLED)
    ) {
      this.mode = modeValue;
    } else {
      // Fail closed: unknown values AND a stored 'cloud' mode while the cloud
      // tier is disabled both resolve to 'local' (never to a cloud call).
      this.mode = 'local';
    }

    const cloudProviderValue = cloudProviderResult.data as string | null;
    if (
      cloudProviderValue === 'anthropic' ||
      cloudProviderValue === 'openai' ||
      cloudProviderValue === 'mistral'
    ) {
      this.cloudProvider = cloudProviderValue;
    } else {
      this.cloudProvider = 'anthropic';
    }

    this.config = {
      ollamaUrl: 'http://localhost:11434',
      anthropicApiKey: anthropicKey,
      openaiApiKey: openaiKey,
      mistralApiKey: mistralKey,
      preferredTier: derivePreferredTier(this.mode, this.cloudProvider),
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
    // Cloud tier disabled: stored credentials stay in SecureConfigService but
    // are never loaded into memory, so no code path can reach them.
    if (!CLOUD_AI_PROVIDERS_ENABLED) {
      return [null, null, null];
    }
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
   * Ollama is always registered (may not be running).
   * Cloud providers are registered only when API key is present AND consent granted.
   */
  private buildRegistry(): void {
    const providers: Record<string, unknown> = {};

    // Tier 2: Ollama — always registered, may not be running
    providers[LLMTier.LOCAL_OLLAMA] = createOllama({
      baseURL: `${this.config.ollamaUrl ?? 'http://localhost:11434'}/api`,
    });

    // Tier 3: Cloud providers — only when the cloud tier is enabled AND the
    // API key is present AND consent granted
    if (CLOUD_AI_PROVIDERS_ENABLED && this.config.anthropicApiKey) {
      providers[LLMTier.CLOUD_ANTHROPIC] = createAnthropic({
        apiKey: this.config.anthropicApiKey,
      });
    }
    if (CLOUD_AI_PROVIDERS_ENABLED && this.config.openaiApiKey) {
      providers[LLMTier.CLOUD_OPENAI] = createOpenAI({
        apiKey: this.config.openaiApiKey,
      });
    }
    if (CLOUD_AI_PROVIDERS_ENABLED && this.config.mistralApiKey) {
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
    });
  }

  /**
   * Get a LanguageModel instance from the registry by model ID.
   * Model ID format: "provider:model-name" (e.g. "ollama:llama3")
   */
  getModel(modelId: string): LanguageModel {
    if (!this.registry) {
      throw new Error(
        '[LLMProviderRegistry] Registry not initialized — call initialize() first'
      );
    }
    return this.registry.languageModel(modelId);
  }

  /**
   * Select the model ID for the given task.
   *
   * Layer 2 (strict mode enforcement):
   * - mode='local'  → returns null so callers route to the in-app Gemma SLM
   *   via AIProviderManager. No cloud/ollama substitution.
   * - mode='ollama' → throws AIModeProviderUnavailableError if Ollama is
   *   unreachable; otherwise returns the Ollama model ID.
   * - mode='cloud'  → returns the model ID for the user-selected
   *   `cloudProvider`. Throws AIModeProviderUnavailableError if that
   *   provider has no API key or consent. Does NOT fall back to another
   *   cloud provider (single-provider-at-a-time privacy principle).
   */
  async selectModel(_task: LLMTask): Promise<string | null> {
    if (this.mode === 'local') {
      return null;
    }

    if (this.mode === 'ollama') {
      if (!(await this.isOllamaAvailable())) {
        throw new AIModeProviderUnavailableError(
          'ollama',
          'ollama_unreachable',
          'Ollama is not running or unreachable on ' +
            (this.config.ollamaUrl ?? 'http://localhost:11434')
        );
      }
      return `${LLMTier.LOCAL_OLLAMA}:${DEFAULT_OLLAMA_MODEL}`;
    }

    // mode === 'cloud'
    if (!CLOUD_AI_PROVIDERS_ENABLED) {
      // Defense-in-depth: loadConfig() already coerces a stored 'cloud' mode
      // to 'local' while the cloud tier is disabled, so this branch should be
      // unreachable. If it is ever reached anyway, fail closed to local.
      return null;
    }
    switch (this.cloudProvider) {
      case 'anthropic':
        if (!this.config.anthropicApiKey) {
          throw new AIModeProviderUnavailableError(
            'cloud',
            'no_api_key',
            'Anthropic API key is not configured or consent not granted'
          );
        }
        return `${LLMTier.CLOUD_ANTHROPIC}:${DEFAULT_ANTHROPIC_MODEL}`;
      case 'openai':
        if (!this.config.openaiApiKey) {
          throw new AIModeProviderUnavailableError(
            'cloud',
            'no_api_key',
            'OpenAI API key is not configured or consent not granted'
          );
        }
        return `${LLMTier.CLOUD_OPENAI}:${DEFAULT_OPENAI_MODEL}`;
      case 'mistral':
        if (!this.config.mistralApiKey) {
          throw new AIModeProviderUnavailableError(
            'cloud',
            'no_api_key',
            'Mistral API key is not configured or consent not granted'
          );
        }
        return `${LLMTier.CLOUD_MISTRAL}:${DEFAULT_MISTRAL_MODEL}`;
    }
  }

  /** Current user-selected AI mode. Exposed for UI/IPC consumers. */
  getMode(): AIMode {
    return this.mode;
  }

  /** Current active cloud provider when mode='cloud'. */
  getCloudProvider(): AICloudProvider {
    return this.cloudProvider;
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
      // Cloud tier disabled: no runtime reconfiguration may re-introduce a
      // cloud API key (fail closed — keys stay unreachable while flag is off).
      if (!CLOUD_AI_PROVIDERS_ENABLED) {
        normalized[key] = null;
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

  /**
   * Re-read `ai.mode` and `ai.cloudProvider` from settings.
   * Called by the AI Providers panel after the user switches mode.
   * Also rebuilds the underlying provider registry so new cloud keys
   * picked up at the same time take effect.
   */
  async reloadMode(): Promise<void> {
    await this.loadConfig();
    this.ollamaCache = null;
    this.buildRegistry();
    logger.info('[LLMProviderRegistry] Mode reloaded', {
      mode: this.mode,
      cloudProvider: this.cloudProvider,
    });
  }
}
