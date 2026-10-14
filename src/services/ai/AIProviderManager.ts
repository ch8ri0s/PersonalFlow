// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Provider Manager
 * Manages multiple AI providers (Transformers.js, Ollama) with automatic fallback
 *
 * Configuration values are centralized in src/config/ai.config.ts
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Entity } from '../kg/EntityService.types';
import { TransformersProvider } from './TransformersProvider';
import { OllamaProvider } from './OllamaProvider';
import type {
  AIMode,
  AIProvider,
  ChatOptions,
  Message,
  DuplicationAnalysis,
  ProviderStatus,
  AIProviderManagerConfig,
  AIStatus,
  AICapabilities,
  ProviderCacheEntry,
} from './types';
import { AIModeProviderUnavailableError } from './types';
import {
  selectActiveProviderName,
  executeWithFallback,
  initializeProviders,
  cleanupProviders,
  canChatViaRegistry,
  chatViaRegistry,
  type LLMRegistryChatPort,
} from './helpers/AIProviderHelpers';
import { getAIConfigDefaults } from '../../config/ai.config';
import { CLOUD_AI_PROVIDERS_ENABLED } from '../../shared/featureFlags';
import type { SettingsService } from '../kg/SettingsService';

/**
 * Features that depend on AI being available
 */
const AI_DEPENDENT_FEATURES = [
  'semantic-search',
  'entity-extraction',
  'duplicate-detection',
  'embedding-generation',
];

export class AIProviderManager {
  private readonly providers: Map<string, AIProvider> = new Map();
  private activeProviderName: string = 'transformers';
  private isInitialized = false;
  private readonly config: AIProviderManagerConfig;

  // Provider availability caching - values from centralized config
  private readonly providerCache: Map<string, ProviderCacheEntry> = new Map();
  private readonly aiConfigDefaults = getAIConfigDefaults();
  private readonly CACHE_TTL = this.aiConfigDefaults.PROVIDER_CACHE_TTL_MS;
  private readonly RETRY_INTERVAL =
    this.aiConfigDefaults.PROVIDER_RETRY_INTERVAL_MS;
  private retryIntervalId: NodeJS.Timeout | null = null;
  private lastCheckedAt: Date | null = null;

  private readonly settingsService?: SettingsService;

  /**
   * Optional cloud chat backend (#593). Wired via setLLMRegistry() after the
   * LLMProviderRegistry is constructed during startup. When absent,
   * mode='cloud' chat reports canChat()=false and chat() fails fast.
   */
  private llmRegistry?: LLMRegistryChatPort;

  constructor(
    private readonly db: IDatabaseAccess,
    config?: AIProviderManagerConfig,
    settingsService?: SettingsService
  ) {
    this.config = {
      preferredProvider: config?.preferredProvider || 'auto',
      enableFallback: config?.enableFallback !== false, // Default true
      mode: config?.mode,
      cloudProvider: config?.cloudProvider,
      fallbackChain: config?.fallbackChain,
      modelsPath: config?.modelsPath,
      isolatedInference: config?.isolatedInference,
    };
    this.settingsService = settingsService;
  }

  /**
   * Initialize all providers and detect availability
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    // Register Transformers.js provider (always available).
    // Forward modelsPath so the internal TransformersService downloads to the
    // same directory the IPC handlers probe for "installed" status.
    const transformersProvider = new TransformersProvider(this.db, {
      ...(this.config.modelsPath ? { modelsPath: this.config.modelsPath } : {}),
      ...(this.config.isolatedInference
        ? { isolatedInference: this.config.isolatedInference }
        : {}),
    });
    this.providers.set('transformers', transformersProvider);

    // Register Ollama provider (may not be available)
    const ollamaProvider = new OllamaProvider(this.db);
    this.providers.set('ollama', ollamaProvider);

    // Initialize all providers
    await initializeProviders(this.providers);

    // Load user-selected mode from settings (Layer 2: mode is authoritative)
    await this.loadModeFromSettings();

    // Select active provider based on mode + availability
    await this.selectActiveProvider();

    // Start periodic retry for provider availability
    this.startPeriodicRetry();

    this.isInitialized = true;
  }

  /**
   * Read `ai.mode` from SettingsService and cache it on this.config.
   * No-op if SettingsService was not injected (preserves legacy behavior for
   * test fixtures constructed without a settings service).
   */
  private async loadModeFromSettings(): Promise<void> {
    if (!this.settingsService) return;
    try {
      const result = await this.settingsService.getSetting('ai.mode');
      if (result.success && typeof result.data === 'string') {
        const value = result.data as AIMode;
        if (
          value === 'local' ||
          value === 'ollama' ||
          (value === 'cloud' && CLOUD_AI_PROVIDERS_ENABLED)
        ) {
          this.config.mode = value;
        } else if (value === 'cloud') {
          // Cloud tier disabled (CLOUD_AI_PROVIDERS_ENABLED=false): a stored
          // 'cloud' mode fails closed to 'local' — never route to a cloud
          // provider on the strength of a leftover setting.
          this.config.mode = 'local';
        }
      }
    } catch {
      // Settings read failure is non-fatal — falls back to legacy routing
    }
  }

  /**
   * Re-read the mode from settings and re-select the active provider.
   * Called by IPC handlers when the user changes `ai.mode` in Settings.
   */
  async reloadMode(): Promise<void> {
    await this.loadModeFromSettings();
    this.invalidateCache();
    await this.selectActiveProvider();
  }

  /**
   * Select active provider based on configuration and availability
   */
  private async selectActiveProvider(): Promise<void> {
    this.activeProviderName = await selectActiveProviderName(
      this.config.preferredProvider ?? 'auto',
      this.isProviderAvailable.bind(this),
      this.config.mode
    );
  }

  /**
   * Get list of available provider names
   */
  getAvailableProviders(): string[] {
    return Array.from(this.providers.keys());
  }

  /**
   * Check if a specific provider is available (with caching)
   */
  async isProviderAvailable(providerName: string): Promise<boolean> {
    const provider = this.providers.get(providerName);
    if (!provider) return false;

    // Check cache first
    const cached = this.providerCache.get(providerName);
    if (cached && Date.now() - cached.checkedAt < this.CACHE_TTL) {
      return cached.available;
    }

    // Check actual availability
    const available = await this.checkProviderHealth(providerName);
    this.providerCache.set(providerName, {
      available,
      checkedAt: Date.now(),
    });
    this.lastCheckedAt = new Date();

    return available;
  }

  /**
   * Check provider health directly (bypasses cache)
   */
  private async checkProviderHealth(providerName: string): Promise<boolean> {
    const provider = this.providers.get(providerName);
    if (!provider) return false;

    try {
      return await provider.isAvailable();
    } catch {
      // Provider check failed - mark as unavailable
      return false;
    }
  }

  /**
   * Invalidate provider cache (force re-check)
   */
  invalidateCache(providerName?: string): void {
    if (providerName) {
      this.providerCache.delete(providerName);
    } else {
      this.providerCache.clear();
    }
  }

  /**
   * Get currently active provider name
   */
  getActiveProvider(): string {
    return this.activeProviderName;
  }

  /**
   * Set active provider by name
   */
  async setActiveProvider(
    providerName: 'auto' | 'transformers' | 'ollama'
  ): Promise<void> {
    if (providerName === 'auto') {
      this.config.preferredProvider = 'auto';
      await this.selectActiveProvider();
      return;
    }

    const provider = this.providers.get(providerName);
    if (!provider) {
      throw new Error(`Provider '${providerName}' not found`);
    }

    const available = await provider.isAvailable();
    if (!available) {
      throw new Error(`Provider '${providerName}' is not available`);
    }

    this.activeProviderName = providerName;
  }

  /**
   * Generate embedding.
   *
   * **INVARIANT**: embeddings always run on Transformers.js
   * (`Xenova/all-MiniLM-L6-v2`) regardless of the active mode. This preserves
   * the privacy-first guarantee that text-vectors never leave the device and
   * keeps existing 384-dim vectors in SQLite compatible across mode switches.
   */
  async generateEmbedding(text: string): Promise<Float32Array | number[]> {
    const transformers = this.providers.get('transformers');
    if (!transformers) {
      throw new Error('Transformers provider not initialized');
    }
    return transformers.generateEmbedding(text);
  }

  /**
   * Generate batch embeddings
   */
  async generateBatchEmbeddings(
    texts: string[]
  ): Promise<Array<Float32Array | number[]>> {
    return Promise.all(texts.map((text) => this.generateEmbedding(text)));
  }

  /**
   * Extract entities.
   *
   * Always runs locally on Transformers.js, even when `mode='cloud'` or
   * `mode='ollama'`. Entity extraction is a background/batch operation that
   * handles raw user data (contact details, notes) and is deliberately kept
   * off the wire. Chat/summaries route via LLMProviderRegistry instead.
   */
  async extractEntities(
    text: string,
    entityTypes: string[]
  ): Promise<Entity[]> {
    const transformers = this.providers.get('transformers');
    if (!transformers) {
      throw new Error('Transformers provider not initialized');
    }
    return transformers.extractEntities(text, entityTypes);
  }

  /**
   * Analyze for duplication.
   *
   * Always runs locally on Transformers.js — see `extractEntities` for
   * rationale (batch privacy-sensitive operation).
   */
  async analyzeForDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    const transformers = this.providers.get('transformers');
    if (!transformers) {
      throw new Error('Transformers provider not initialized');
    }
    return transformers.analyzeForDuplication(text1, text2);
  }

  /**
   * @deprecated Reports only that the active provider *has* a chat method —
   * NOT that a chat() call will succeed (e.g. the provider may be
   * unavailable, and cloud mode is served by the registry, which this never
   * consults). Use the async {@link canChat} probe instead; Story 51.2 (AC6)
   * decides this method's final fate. No production callers remain (#593).
   */
  supportsChatInterface(): boolean {
    const activeProvider = this.providers.get(this.activeProviderName);
    if (!activeProvider) return false;

    return typeof activeProvider.chat === 'function';
  }

  /**
   * Wire the cloud chat backend (#593). The LLMProviderRegistry is
   * constructed after this manager during startup (Story 29-1 ordering), so
   * this uses setter injection and stays optional: without a registry,
   * mode='cloud' chat honestly reports canChat()=false and chat() fails fast
   * with a typed error.
   */
  setLLMRegistry(registry: LLMRegistryChatPort | null): void {
    this.llmRegistry = registry ?? undefined;
  }

  /**
   * Honest chat-capability signal (#593). True only when a chat() call made
   * right now can actually be serviced:
   * - mode='cloud'  → the LLMProviderRegistry can select a cloud model
   *   (registry wired + API key + consent). Never throws.
   * - other modes / legacy routing → the active provider implements chat AND
   *   its own capability probe passes; providers without a probe fall back to
   *   isAvailable(). TransformersProvider serves chat on local Gemma since
   *   Story 51.2 / #565 and does not override canChat(), so mode='local'
   *   chat serveability follows provider availability.
   *
   * Consult this before calling chat() — getAIStatus().available covers the
   * always-local pipelines (embeddings/extraction/dedup) and deliberately
   * says nothing about chat.
   */
  async canChat(): Promise<boolean> {
    if (this.config.mode === 'cloud') {
      return canChatViaRegistry(this.llmRegistry);
    }

    const activeProvider = this.providers.get(this.activeProviderName);
    if (!activeProvider || typeof activeProvider.chat !== 'function') {
      return false;
    }
    if (activeProvider.canChat) {
      return activeProvider.canChat();
    }
    return this.isProviderAvailable(this.activeProviderName);
  }

  /**
   * Chat using the mode-appropriate backend (#593).
   *
   * - mode='ollama' → OllamaProvider (strict, no fallback)
   * - mode='cloud'  → the LLMProviderRegistry-selected cloud provider; fails
   *   fast with AIModeProviderUnavailableError when the registry is not
   *   wired or cannot serve (no API key / consent)
   * - mode='local'  → TransformersProvider.chat() on the bundled Gemma model
   *   (Story 51.2 / #565); canChat() derives serveability from provider
   *   availability, since that provider does not override canChat()
   *
   * Strict: no cross-mode fallback. Use executeWithFallback with an empty
   * `fallbackChain` to guarantee errors propagate instead of being silently
   * rerouted.
   *
   * `options` (DW-10) is forwarded to the active provider: TransformersProvider
   * honours `max_new_tokens` over its fixed 512 default; OllamaProvider's
   * `chat(messages)` ignores it. The cloud branch (`chatViaRegistry`)
   * deliberately drops it — cloud models have no fixed small cap, so a budget
   * there could only LOWER their output limit.
   */
  async chat(messages: Message[], options?: ChatOptions): Promise<string> {
    if (this.config.mode === 'cloud') {
      if (!this.llmRegistry) {
        throw new AIModeProviderUnavailableError(
          'cloud',
          'unknown',
          'No cloud chat backend is wired (LLMProviderRegistry unavailable)'
        );
      }
      return chatViaRegistry(this.llmRegistry, messages);
    }

    const activeProvider = this.providers.get(this.activeProviderName);
    if (!activeProvider) {
      throw new Error('No active provider available');
    }

    if (!activeProvider.chat) {
      throw new Error(
        `Chat interface not supported by ${this.activeProviderName} provider. Please use Ollama provider.`
      );
    }

    return executeWithFallback({
      activeProvider,
      activeProviderName: this.activeProviderName,
      operation: (provider) => provider.chat!(messages, options),
      fallbackChain: this.config.mode ? [] : undefined,
      providersMap: this.providers,
    });
  }

  /**
   * Trigger download of the local text-generation model (Gemma-3-1B-IT).
   * Forwards progress events to the caller via `onProgress`. No-op when the
   * model is already cached on disk.
   *
   * The user deletion flag (`ai.localModelDeleted`) is not cleared here —
   * the caller (IPC handler) is responsible for setting it to false after
   * a successful download.
   */
  async downloadLocalTextModel(
    onProgress?: (event: {
      status: string;
      file?: string;
      progress?: number;
      loaded?: number;
      total?: number;
    }) => void
  ): Promise<{ modelId: string }> {
    const transformers = this.providers.get('transformers');
    if (!(transformers instanceof TransformersProvider)) {
      throw new Error(
        'Transformers provider does not expose downloadTextModel'
      );
    }
    return transformers.downloadTextModel(onProgress);
  }

  /**
   * Get status of all providers
   */
  async getProviderStatus(): Promise<ProviderStatus> {
    const status: ProviderStatus = {};

    for (const [name, provider] of this.providers) {
      const info = await provider.getModelInfo();
      status[name] = {
        ...info,
        active: name === this.activeProviderName,
      };
    }

    return status;
  }

  /**
   * Per-capability serveability (Story 51.2, AC4/AC6).
   *
   * `generate`/`embed` always run on the local Transformers provider
   * (privacy invariant — see extractEntities/generateEmbedding), so they
   * track ITS health regardless of the active mode. `chat` tracks the
   * ACTIVE provider: presence of the method is necessary but not
   * sufficient — the provider must also be healthy. Post-51.2 the
   * Transformers provider serves chat on the same Gemma pipeline as
   * generate, so both share one health signal (the pre-fix bug was
   * reporting chat available while `chat()` threw unconditionally).
   */
  async getCapabilities(): Promise<AICapabilities> {
    const transformersHealthy = await this.isProviderAvailable('transformers');
    const activeProvider = this.providers.get(this.activeProviderName);

    let chat = false;
    if (activeProvider && typeof activeProvider.chat === 'function') {
      chat =
        this.activeProviderName === 'transformers'
          ? transformersHealthy
          : await this.isProviderAvailable(this.activeProviderName);
    }

    return {
      chat,
      generate: transformersHealthy,
      embed: transformersHealthy,
    };
  }

  /**
   * Thin per-capability accessor (Story 51.2, Task 2.4).
   */
  async getCapabilityStatus(
    capability: keyof AICapabilities
  ): Promise<boolean> {
    const capabilities = await this.getCapabilities();
    return capabilities[capability];
  }

  /**
   * Get overall AI status for frontend
   */
  async getAIStatus(): Promise<AIStatus> {
    const providerDetails = await this.getProviderStatus();
    const activeProvider = this.providers.get(this.activeProviderName);
    const isAvailable = activeProvider
      ? await this.isProviderAvailable(this.activeProviderName)
      : false;
    const capabilities = await this.getCapabilities();

    return {
      available: isAvailable,
      provider: isAvailable ? this.activeProviderName : null,
      degradedFeatures: isAvailable ? [] : AI_DEPENDENT_FEATURES,
      lastCheckedAt: this.lastCheckedAt?.toISOString() || null,
      providerDetails,
      capabilities,
    };
  }

  /**
   * Start periodic provider availability retry
   */
  startPeriodicRetry(): void {
    if (this.retryIntervalId) return;

    this.retryIntervalId = setInterval(async () => {
      try {
        // Re-check all providers
        for (const providerName of this.providers.keys()) {
          const wasAvailable = this.providerCache.get(providerName)?.available;
          const isNowAvailable = await this.checkProviderHealth(providerName);

          if (!wasAvailable && isNowAvailable) {
            // Provider recovered - this is intentionally debug-level
            // eslint-disable-next-line no-console
            console.debug(
              `[AIProviderManager] Provider '${providerName}' recovered`
            );
          }

          this.providerCache.set(providerName, {
            available: isNowAvailable,
            checkedAt: Date.now(),
          });
        }

        this.lastCheckedAt = new Date();

        // Re-select active provider if current is unavailable.
        // Only when the user has NOT pinned an explicit mode — otherwise
        // honoring the mode is more important than silently recovering.
        const currentAvailable = await this.isProviderAvailable(
          this.activeProviderName
        );
        if (
          !currentAvailable &&
          this.config.preferredProvider === 'auto' &&
          !this.config.mode
        ) {
          await this.selectActiveProvider();
        }
      } catch {
        // Periodic retry should never crash the interval
      }
    }, this.RETRY_INTERVAL);
  }

  /**
   * Stop periodic provider availability retry
   */
  stopPeriodicRetry(): void {
    if (this.retryIntervalId) {
      clearInterval(this.retryIntervalId);
      this.retryIntervalId = null;
    }
  }

  /**
   * Clean up all providers
   */
  async cleanup(): Promise<void> {
    this.stopPeriodicRetry();
    this.providerCache.clear();
    await cleanupProviders(this.providers);
    this.providers.clear();
    this.isInitialized = false;
  }
}
