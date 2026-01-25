/**
 * AI Provider Manager
 * Manages multiple AI providers (Transformers.js, Ollama) with automatic fallback
 */

import type { DatabaseService } from '../../types/services';
import type { Entity } from '../kg/EntityService.types';
import { TransformersProvider } from './TransformersProvider';
import { OllamaProvider } from './OllamaProvider';
import type {
  AIProvider,
  Message,
  DuplicationAnalysis,
  ProviderStatus,
  AIProviderManagerConfig,
} from './types';
import {
  selectActiveProviderName,
  executeWithFallback,
  initializeProviders,
  cleanupProviders,
} from './helpers/AIProviderHelpers';

export class AIProviderManager {
  private providers: Map<string, AIProvider> = new Map();
  private activeProviderName: string = 'transformers';
  private isInitialized = false;
  private config: AIProviderManagerConfig;

  constructor(
    private db: DatabaseService,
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
   * Check if a specific provider is available
   */
  async isProviderAvailable(providerName: string): Promise<boolean> {
    const provider = this.providers.get(providerName);
    if (!provider) return false;

    return await provider.isAvailable();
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
   * Clean up all providers
   */
  async cleanup(): Promise<void> {
    await cleanupProviders(this.providers);
    this.providers.clear();
    this.isInitialized = false;
  }
}
