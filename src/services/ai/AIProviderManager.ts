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
  AIProvider,
  Message,
  DuplicationAnalysis,
  ProviderStatus,
  AIProviderManagerConfig,
  AIStatus,
  ProviderCacheEntry,
} from './types';
import {
  selectActiveProviderName,
  executeWithFallback,
  initializeProviders,
  cleanupProviders,
} from './helpers/AIProviderHelpers';
import { getAIConfigDefaults } from '../../config/ai.config';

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
  private providers: Map<string, AIProvider> = new Map();
  private activeProviderName: string = 'transformers';
  private isInitialized = false;
  private config: AIProviderManagerConfig;

  // Provider availability caching - values from centralized config
  private providerCache: Map<string, ProviderCacheEntry> = new Map();
  private readonly aiConfigDefaults = getAIConfigDefaults();
  private readonly CACHE_TTL = this.aiConfigDefaults.PROVIDER_CACHE_TTL_MS;
  private readonly RETRY_INTERVAL =
    this.aiConfigDefaults.PROVIDER_RETRY_INTERVAL_MS;
  private retryIntervalId: NodeJS.Timeout | null = null;
  private lastCheckedAt: Date | null = null;

  constructor(
    private db: IDatabaseAccess,
    config?: AIProviderManagerConfig
  ) {
    this.config = {
      preferredProvider: config?.preferredProvider || 'auto',
      enableFallback: config?.enableFallback !== false, // Default true
    };
  }

  /**
   * Initialize all providers and detect availability
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    // Register Transformers.js provider (always available)
    const transformersProvider = new TransformersProvider(this.db);
    this.providers.set('transformers', transformersProvider);

    // Register Ollama provider (may not be available)
    const ollamaProvider = new OllamaProvider(this.db);
    this.providers.set('ollama', ollamaProvider);

    // Initialize all providers
    await initializeProviders(this.providers);

    // Select active provider based on availability and configuration
    await this.selectActiveProvider();

    // Start periodic retry for provider availability
    this.startPeriodicRetry();

    this.isInitialized = true;
  }

  /**
   * Select active provider based on configuration and availability
   */
  private async selectActiveProvider(): Promise<void> {
    this.activeProviderName = await selectActiveProviderName(
      this.config.preferredProvider ?? 'auto',
      this.isProviderAvailable.bind(this)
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
   * Generate embedding using active provider with fallback
   */
  async generateEmbedding(text: string): Promise<Float32Array | number[]> {
    return executeWithFallback(
      this.providers.get(this.activeProviderName),
      this.activeProviderName,
      this.providers.get('transformers'),
      this.config.enableFallback ?? true,
      (provider) => provider.generateEmbedding(text)
    );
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
   * Extract entities using active provider with fallback
   */
  async extractEntities(
    text: string,
    entityTypes: string[]
  ): Promise<Entity[]> {
    return executeWithFallback(
      this.providers.get(this.activeProviderName),
      this.activeProviderName,
      this.providers.get('transformers'),
      this.config.enableFallback ?? true,
      (provider) => provider.extractEntities(text, entityTypes)
    );
  }

  /**
   * Analyze for duplication using active provider with fallback
   */
  async analyzeForDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    return executeWithFallback(
      this.providers.get(this.activeProviderName),
      this.activeProviderName,
      this.providers.get('transformers'),
      this.config.enableFallback ?? true,
      (provider) => provider.analyzeForDuplication(text1, text2)
    );
  }

  /**
   * Check if chat interface is supported by active provider
   */
  supportsChatInterface(): boolean {
    const activeProvider = this.providers.get(this.activeProviderName);
    if (!activeProvider) return false;

    return typeof activeProvider.chat === 'function';
  }

  /**
   * Chat using active provider (Ollama only)
   */
  async chat(messages: Message[]): Promise<string> {
    const activeProvider = this.providers.get(this.activeProviderName);
    if (!activeProvider) {
      throw new Error('No active provider available');
    }

    if (!activeProvider.chat) {
      throw new Error(
        `Chat interface not supported by ${this.activeProviderName} provider. Please use Ollama provider.`
      );
    }

    return await activeProvider.chat(messages);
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
   * Get overall AI status for frontend
   */
  async getAIStatus(): Promise<AIStatus> {
    const providerDetails = await this.getProviderStatus();
    const activeProvider = this.providers.get(this.activeProviderName);
    const isAvailable = activeProvider
      ? await this.isProviderAvailable(this.activeProviderName)
      : false;

    return {
      available: isAvailable,
      provider: isAvailable ? this.activeProviderName : null,
      degradedFeatures: isAvailable ? [] : AI_DEPENDENT_FEATURES,
      lastCheckedAt: this.lastCheckedAt?.toISOString() || null,
      providerDetails,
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

        // Re-select active provider if current is unavailable
        const currentAvailable = await this.isProviderAvailable(
          this.activeProviderName
        );
        if (!currentAvailable && this.config.preferredProvider === 'auto') {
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
