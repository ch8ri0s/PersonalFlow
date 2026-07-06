// SPDX-License-Identifier: EUPL-1.2
/**
 * Ollama AI Provider
 * Integrates with local Ollama installation for advanced AI features
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Entity } from '../kg/EntityService.types';
import type {
  AIProvider,
  Message,
  DuplicationAnalysis,
  ProviderModelInfo,
  ProviderConfig,
} from './types';

export class OllamaProvider implements AIProvider {
  public readonly name = 'ollama';
  private ollama: any = null;
  private isInitialized = false;
  private available = false;
  private readonly config: {
    host: string;
    embeddingModel: string;
    chatModel: string;
  };

  constructor(
    private db: IDatabaseAccess,
    config?: ProviderConfig
  ) {
    this.config = {
      host: config?.host || 'http://localhost:11434',
      embeddingModel: config?.embeddingModel || 'nomic-embed-text',
      chatModel: config?.chatModel || 'llama3',
    };
  }

  /**
   * Check if Ollama is available on the system
   * Uses a 2-second timeout to prevent blocking startup
   * Returns cached result if already initialized to avoid redundant network calls
   */
  async isAvailable(): Promise<boolean> {
    // Return cached result if already initialized (avoid double timeout during startup)
    if (this.isInitialized) {
      return this.available;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);

      const response = await globalThis.fetch(`${this.config.host}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      this.available = response.ok;
      return response.ok;
    } catch {
      this.available = false;
      return false;
    }
  }

  /**
   * Initialize Ollama provider
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      // Dynamically import ollama package
      // @ts-ignore - Ollama is an optional dependency loaded at runtime
      const { Ollama } = await import('ollama');

      this.ollama = new Ollama({
        host: this.config.host,
      });

      // Check if available
      this.available = await this.isAvailable();

      this.isInitialized = true;
    } catch {
      // Ollama package not installed or connection failed
      this.available = false;
      this.isInitialized = true; // Mark as initialized but unavailable
    }
  }

  /**
   * Generate embeddings using Ollama's embedding model.
   *
   * Unreachable in practice: `AIProviderManager.generateEmbedding()` hard-routes
   * embeddings to the Transformers.js provider (`Xenova/all-MiniLM-L6-v2`,
   * 384-dim) regardless of active mode, because Ollama's embedding models
   * (e.g. `nomic-embed-text`, 768-dim) are dimensionally incompatible with
   * the 384-dim vectors already stored in SQLite. Kept as a throwing stub so
   * the `AIProvider` interface stays satisfied without a silent dead path.
   */
  async generateEmbedding(_text: string): Promise<Float32Array | number[]> {
    throw new Error(
      'OllamaProvider.generateEmbedding is unsupported: Ollama embedding models are dimensionally incompatible (768-dim) with the 384-dim Transformers.js vectors PersonalFLOW stores; embeddings always route through the Transformers provider — see AIProviderManager.generateEmbedding().'
    );
  }

  /**
   * Extract entities from text using Llama model with structured output.
   *
   * Unreachable in practice: `AIProviderManager.extractEntities()` always
   * routes to the Transformers.js provider — entity extraction is a
   * privacy-sensitive batch operation deliberately kept off any
   * network-capable provider path. Kept as a throwing stub so the
   * `AIProvider` interface stays satisfied without a silent dead path.
   */
  async extractEntities(
    _text: string,
    _entityTypes: string[]
  ): Promise<Entity[]> {
    throw new Error(
      'OllamaProvider.extractEntities is unsupported: entity extraction always routes through the Transformers provider — see AIProviderManager.extractEntities().'
    );
  }

  /**
   * Analyze for duplication using both embeddings and LLM reasoning.
   *
   * Unreachable in practice: `AIProviderManager.analyzeForDuplication()`
   * always routes to the Transformers.js provider for the same
   * privacy/batch-operation reasons as `extractEntities`. Kept as a
   * throwing stub so the `AIProvider` interface stays satisfied without a
   * silent dead path.
   */
  async analyzeForDuplication(
    _text1: string,
    _text2: string
  ): Promise<DuplicationAnalysis> {
    throw new Error(
      'OllamaProvider.analyzeForDuplication is unsupported: duplication analysis always routes through the Transformers provider — see AIProviderManager.analyzeForDuplication().'
    );
  }

  /**
   * Chat interface using Llama model
   */
  async chat(messages: Message[]): Promise<string> {
    if (!this.available || !this.ollama) {
      throw new Error(
        'Ollama is not available. Please install and start Ollama service.'
      );
    }

    try {
      const response = await this.ollama.chat({
        model: this.config.chatModel,
        messages: messages.map((msg) => ({
          role: msg.role,
          content: msg.content,
        })),
        stream: false,
      });

      return response.message.content;
    } catch (error: any) {
      if (
        error.message?.includes('model') &&
        error.message?.includes('not found')
      ) {
        throw new Error(
          `Ollama model '${this.config.chatModel}' not found. Please run: ollama pull ${this.config.chatModel}`
        );
      }
      throw new Error(`Ollama chat failed: ${error.message}`);
    }
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<ProviderModelInfo> {
    return {
      name: this.name,
      embeddingModel: this.config.embeddingModel,
      chatModel: this.config.chatModel,
      embeddingDimensions: undefined, // Varies by model
      available: this.available,
      active: false,
    };
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    this.ollama = null;
    this.isInitialized = false;
    this.available = false;
  }
}
