// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Provider Manager — the single generation port (AD-29, Story 91.1).
 *
 * - Generation (chat, NL query, extraction, sender classification, dedup
 *   analysis) always goes to Ollama through `OllamaProvider`, whatever the
 *   stored `ai.mode`. The model is read from `ai.model` on every call
 *   (`resolveOllamaModel`).
 * - Embeddings always run on Transformers.js (`TransformersProvider`).
 * - An unreachable Ollama never blocks startup: generation methods throw the
 *   typed `AIModeProviderUnavailableError('ollama', 'ollama_unreachable')`
 *   (chat, generateText, generateObject) or fall back as before
 *   (extraction → [], dedup → embedding cosine, sender → business_contact).
 *
 * Ollama status (Story 91.2): `LocalAIStatusService`, owned here, is the
 * only Ollama prober and poller. `canChat`, `capabilities.chat/generate` and
 * the provider's availability equal `state === 'ready'` from its cache; a
 * failed or timed-out call invalidates it.
 *
 * Configuration values for caching/retry are centralized in
 * src/config/ai.config.ts; Ollama constants live in ./ollamaConfig.ts.
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Entity } from '../kg/EntityService.types';
import { TransformersProvider } from './TransformersProvider';
import { OllamaProvider } from './OllamaProvider';
import type {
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
import type {
  GenerateObjectRequest,
  GenerateObjectResult,
  GenerateTextRequest,
  GenerationPort,
  SenderClassificationInput,
  SenderClassificationResult,
} from './GenerationPort';
import {
  selectActiveProviderName,
  initializeProviders,
  cleanupProviders,
} from './helpers/AIProviderHelpers';
import { OllamaPromptServices } from './helpers/OllamaPromptServices';
import {
  OLLAMA_ALTERNATIVE_MODEL,
  OLLAMA_ALTERNATIVE_MODEL_MIN_MEMORY_GB,
  OLLAMA_DEFAULT_MODEL,
  resolveOllamaModel,
} from './ollamaConfig';
import {
  LocalAIStatusService,
  normalizeOllamaTag,
} from './LocalAIStatusService';
import type {
  LocalAIStatus,
  LocalAIStatusListener,
  LocalModelChoice,
  LocalModelChoices,
} from './LocalAIStatusService';
import { getAIConfigDefaults } from '../../config/ai.config';
import type { SettingsService } from '../kg/SettingsService';
import { logger } from '../../utils/logger';

/** The part of the status read the manager uses (injectable for tests). */
export interface LocalAIStatusReader {
  getStatus(options?: { recheck?: boolean }): Promise<LocalAIStatus>;
  /** The last read, without triggering one (null before the first read). */
  getCachedStatus(): LocalAIStatus | null;
  invalidate(): void;
  onChange(listener: LocalAIStatusListener): () => void;
  /** Eligible installed models (on demand; `[]` when Ollama is silent). */
  listUsableModels(exclude?: readonly string[]): Promise<string[]>;
  start(): void;
  stop(): void;
}

/**
 * Features that depend on the local (Transformers.js) embeddings provider.
 */
const AI_DEPENDENT_FEATURES = [
  'semantic-search',
  'entity-extraction',
  'duplicate-detection',
  'embedding-generation',
];

export class AIProviderManager implements GenerationPort {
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
  private readonly ollama: OllamaProvider;
  private readonly promptServices: OllamaPromptServices;
  private readonly localAIStatus: LocalAIStatusReader;

  constructor(
    private readonly db: IDatabaseAccess,
    config?: AIProviderManagerConfig,
    settingsService?: SettingsService,
    localAIStatus?: LocalAIStatusReader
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
    this.localAIStatus =
      localAIStatus ??
      new LocalAIStatusService({
        resolveModel: () => this.resolveModel(),
        ttlMs: this.CACHE_TTL,
        refreshIntervalMs: this.RETRY_INTERVAL,
      });
    this.ollama = new OllamaProvider(db, {
      resolveModel: () => this.resolveModel(),
      isReady: () => this.isLocalAIReady(),
      onUnavailable: () => this.onGenerationUnavailable(),
    });
    // The reported "active" provider follows the status (cache is fresh here).
    this.localAIStatus.onChange(() => {
      if (this.config.preferredProvider !== 'auto') return;
      this.selectActiveProvider().catch(() => undefined);
    });
    this.promptServices = new OllamaPromptServices(
      this.ollama,
      (text) => this.generateEmbedding(text),
      () => this.isLocalAIReady()
    );
  }

  /**
   * Initialize all providers and detect availability. Never throws on an
   * unreachable Ollama — generation degrades per call, embeddings work.
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    // Register Transformers.js provider (embeddings; always local).
    // Forward modelsPath so the internal TransformersService downloads to the
    // same directory the IPC handlers probe for "installed" status.
    const transformersProvider = new TransformersProvider(this.db, {
      ...(this.config.modelsPath ? { modelsPath: this.config.modelsPath } : {}),
      ...(this.config.isolatedInference
        ? { isolatedInference: this.config.isolatedInference }
        : {}),
    });
    this.providers.set('transformers', transformersProvider);
    this.providers.set('ollama', this.ollama);

    await initializeProviders(this.providers);
    await this.selectActiveProvider();
    this.startPeriodicRetry();
    // The status read refreshes on its own interval (the only Ollama poller).
    // The first read runs in the background: startup never waits on Ollama.
    this.localAIStatus.start();
    this.localAIStatus.getStatus().catch(() => undefined);

    this.isInitialized = true;
  }

  /**
   * Model tag for the next request: `ai.model` when it is a real tag, the
   * pinned default otherwise (empty / legacy `embedded` / `openai`).
   */
  private async resolveModel(): Promise<string> {
    if (!this.settingsService) return resolveOllamaModel(undefined);
    try {
      const result = await this.settingsService.getSetting('ai.model');
      return resolveOllamaModel(result.success ? result.data : undefined);
    } catch {
      return resolveOllamaModel(undefined);
    }
  }

  // ===== Local AI status (Story 91.2) =====

  /**
   * The local AI status: cached for the provider TTL, one shared read when
   * stale, a fresh read with `recheck`. Never throws.
   */
  async getLocalAIStatus(options?: {
    recheck?: boolean;
  }): Promise<LocalAIStatus> {
    return this.localAIStatus.getStatus(options);
  }

  /**
   * "Use this model" (Story 91.9): adopt the installed model the status
   * found. A fresh read decides: only when it is still
   * `other_model_available` with that exact `found_model` is `ai.model`
   * saved (the raw `/api/tags` name, so the next probe matches it), then the
   * status is read again. Otherwise nothing is written and the fresh status
   * is returned. Never throws.
   */
  async adoptFoundLocalModel(model: string): Promise<LocalAIStatus> {
    const fresh = await this.localAIStatus.getStatus({ recheck: true });
    if (
      fresh.state !== 'other_model_available' ||
      fresh.found_model !== model
    ) {
      return fresh;
    }
    return this.saveLocalModel(model, fresh);
  }

  /**
   * The Settings model picker (Story 91.10): the model in use and the
   * models offered — the default, the alternative at
   * {@link OLLAMA_ALTERNATIVE_MODEL_MIN_MEMORY_GB} GB or more (nominal
   * `total_memory_gb`), then the eligible installed models (same rule as the
   * status read's found model). The default and alternative tags are never
   * listed as installed, so the alternative stays gated. Never throws.
   */
  async getLocalModelChoices(): Promise<LocalModelChoices> {
    const status = await this.localAIStatus.getStatus();
    const current = normalizeOllamaTag(await this.resolveModel());
    const defaultModel = normalizeOllamaTag(OLLAMA_DEFAULT_MODEL);
    const alternative = normalizeOllamaTag(OLLAMA_ALTERNATIVE_MODEL);
    const choices: LocalModelChoice[] = [
      { model: defaultModel, kind: 'default' },
    ];
    if (status.total_memory_gb >= OLLAMA_ALTERNATIVE_MODEL_MIN_MEMORY_GB) {
      choices.push({ model: alternative, kind: 'alternative' });
    }
    const installed = await this.localAIStatus.listUsableModels([
      defaultModel,
      alternative,
    ]);
    for (const model of installed) {
      choices.push({ model, kind: 'installed' });
    }
    return { current, choices };
  }

  /**
   * Save a picked model as `ai.model` (Story 91.10). Main recomputes the
   * choices: a model not among them, or equal to the current `ai.model`,
   * writes nothing. Returns the status after it. Never throws.
   */
  async setLocalModel(model: string): Promise<LocalAIStatus> {
    const { current, choices } = await this.getLocalModelChoices();
    const picked = normalizeOllamaTag(model);
    if (picked === current || !choices.some((c) => c.model === picked)) {
      return this.localAIStatus.getStatus({ recheck: true });
    }
    return this.saveLocalModel(picked, await this.localAIStatus.getStatus());
  }

  /**
   * Save `ai.model`, then read the status again. On a failed write nothing
   * changes and `fallback` is returned (also without a settings service).
   */
  private async saveLocalModel(
    model: string,
    fallback: LocalAIStatus
  ): Promise<LocalAIStatus> {
    if (!this.settingsService) return fallback;
    try {
      const saved = await this.settingsService.setSetting({
        key: 'ai.model',
        value: model,
        category: 'ai',
      });
      if (!saved.success) {
        logger.warn('[AIProviderManager] could not save ai.model', {
          error: saved.error,
        });
        return fallback;
      }
    } catch (error) {
      logger.warn('[AIProviderManager] could not save ai.model', {
        error: error instanceof Error ? error.message : String(error),
      });
      return fallback;
    }
    // A background read started under the old `ai.model` must not answer
    // for the reread: invalidate() makes the next read wait for it, then
    // read again.
    this.localAIStatus.invalidate();
    return this.localAIStatus.getStatus({ recheck: true });
  }

  /** Subscribe to status changes (state, model, found model). */
  onLocalAIStatusChange(listener: LocalAIStatusListener): () => void {
    return this.localAIStatus.onChange(listener);
  }

  /**
   * Availability for the reported "active" provider: Ollama from the last
   * status read only, so selection (startup, periodic retry) never triggers
   * an Ollama read.
   */
  private async isAvailableForSelection(name: string): Promise<boolean> {
    if (name === 'ollama') {
      return this.localAIStatus.getCachedStatus()?.state === 'ready';
    }
    return this.isProviderAvailable(name);
  }

  /** `state === 'ready'` from the cache (a stale cache reads once). */
  private async isLocalAIReady(): Promise<boolean> {
    try {
      return (await this.localAIStatus.getStatus()).state === 'ready';
    } catch {
      return false;
    }
  }

  /**
   * A generation call failed after the status said `ready` (connection,
   * timeout, model missing): drop the cached status and refresh it in the
   * background so the renderer hears about the change.
   */
  private onGenerationUnavailable(): void {
    this.localAIStatus.invalidate();
    this.localAIStatus.getStatus().catch(() => undefined);
  }

  /**
   * Re-check availability after the user changes AI settings. Generation
   * routing does not depend on `ai.mode` (AD-29); `ai.model` is read per
   * request, so there is nothing else to reload.
   */
  async reloadMode(): Promise<void> {
    this.invalidateCache();
    // `ai.model` may have changed: the cached status names the old tag.
    this.localAIStatus.invalidate();
    await this.selectActiveProvider();
  }

  /**
   * Pick the provider reported as "active" in status. Status only — routing
   * never reads it. Never throws (startup trap removed in Story 91.1).
   */
  private async selectActiveProvider(): Promise<void> {
    try {
      this.activeProviderName = await selectActiveProviderName(
        this.config.preferredProvider ?? 'auto',
        (name) => this.isAvailableForSelection(name)
      );
    } catch (error) {
      logger.debug('[AIProviderManager] active provider selection fell back', {
        error: error instanceof Error ? error.message : String(error),
      });
      this.activeProviderName = 'transformers';
    }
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
    // Ollama availability is the status read's own cache (no second TTL).
    if (providerName === 'ollama') return this.isLocalAIReady();

    const cached = this.providerCache.get(providerName);
    if (cached && Date.now() - cached.checkedAt < this.CACHE_TTL) {
      return cached.available;
    }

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
   * Get currently active provider name (status reporting only).
   */
  getActiveProvider(): string {
    return this.activeProviderName;
  }

  /**
   * Set the provider reported as active. Status only — generation always
   * goes to Ollama and embeddings always to Transformers.js.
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
   * (`Xenova/all-MiniLM-L6-v2`) and never depend on Ollama, keeping the
   * existing 384-dim vectors in SQLite compatible.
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

  // ===== Generation port (AD-29) =====

  /** @throws AIModeProviderUnavailableError when Ollama is unreachable. */
  async generateText(request: GenerateTextRequest): Promise<string> {
    return this.ollama.generateText(request);
  }

  /** @throws AIModeProviderUnavailableError when Ollama is unreachable. */
  async generateObject<T>(
    request: GenerateObjectRequest<T>
  ): Promise<GenerateObjectResult<T>> {
    return this.ollama.generateObject(request);
  }

  /** Never throws: failures resolve to `business_contact` / 0. */
  async classifySender(
    input: SenderClassificationInput
  ): Promise<SenderClassificationResult> {
    return this.promptServices.classifySender(input);
  }

  /**
   * Extract entities on Ollama (task `extraction`, `think: false`).
   * Never throws: any failure (including an unreachable Ollama) is logged
   * and returns `[]`, so callers keep their regex/heuristic entities.
   */
  async extractEntities(
    text: string,
    entityTypes: string[]
  ): Promise<Entity[]> {
    return this.promptServices.extractEntities(text, entityTypes);
  }

  /**
   * Analyze for duplication on Ollama (task `dedup`). Story 91.8: when local
   * AI is not `ready` nothing is generated or embedded and the verdict is
   * for review; when the LLM fails while ready, the embedding cosine (local
   * Transformers.js) is returned as `confidence` only — `isDuplicate: false`,
   * `requiresReview: true`, never a merge verdict on a guess.
   */
  async analyzeForDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    return this.promptServices.analyzeForDuplication(text1, text2);
  }

  /**
   * @deprecated Reports only that chat is implemented, NOT that a chat()
   * call will succeed. Use the async {@link canChat} probe instead.
   */
  supportsChatInterface(): boolean {
    return true;
  }

  /**
   * Honest chat-capability signal: the local AI status is `ready` (cached
   * for the provider TTL). Never throws.
   */
  async canChat(): Promise<boolean> {
    return this.isLocalAIReady();
  }

  /**
   * Chat on Ollama (task `chat`). `options.max_new_tokens` becomes
   * `num_predict`. Strict: no fallback to another backend.
   * @throws AIModeProviderUnavailableError when Ollama is unreachable.
   */
  async chat(messages: Message[], options?: ChatOptions): Promise<string> {
    return this.ollama.chat(messages, options);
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
   * Per-capability serveability. `chat` and `generate` equal the local AI
   * status being `ready` (Ollama running WITH `ai.model` pulled — DW-395);
   * `embed` follows the local Transformers provider, which never depends
   * on Ollama.
   */
  async getCapabilities(): Promise<AICapabilities> {
    const [ready, transformersHealthy] = await Promise.all([
      this.isLocalAIReady(),
      this.isProviderAvailable('transformers'),
    ]);
    return {
      chat: ready,
      generate: ready,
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
   * Get overall AI status for frontend. `available` / `degradedFeatures`
   * track the local embeddings provider, so an absent Ollama never marks
   * semantic search or embeddings degraded; generation shows in
   * `capabilities.chat` / `capabilities.generate` (from the status read).
   */
  async getAIStatus(): Promise<AIStatus> {
    const providerDetails = await this.getProviderStatus();
    const isAvailable = await this.isProviderAvailable('transformers');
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
   * Start periodic provider availability retry. Ollama is skipped: its
   * status read refreshes on its own interval (the only Ollama poller).
   */
  startPeriodicRetry(): void {
    if (this.retryIntervalId) return;

    this.retryIntervalId = setInterval(async () => {
      try {
        for (const providerName of this.providers.keys()) {
          if (providerName === 'ollama') continue;
          const wasAvailable = this.providerCache.get(providerName)?.available;
          const isNowAvailable = await this.checkProviderHealth(providerName);

          if (!wasAvailable && isNowAvailable) {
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

        const currentAvailable = await this.isAvailableForSelection(
          this.activeProviderName
        );
        if (!currentAvailable && this.config.preferredProvider === 'auto') {
          await this.selectActiveProvider();
        }
      } catch {
        // Periodic retry should never crash the interval
      }
    }, this.RETRY_INTERVAL);
    this.retryIntervalId.unref?.();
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
    this.localAIStatus.stop();
    this.providerCache.clear();
    await cleanupProviders(this.providers);
    this.providers.clear();
    this.isInitialized = false;
  }
}
