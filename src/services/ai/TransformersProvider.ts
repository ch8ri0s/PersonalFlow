// SPDX-License-Identifier: EUPL-1.2
/**
 * Transformers.js AI Provider
 * Wraps TransformersService to implement AIProvider interface
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { TransformersService } from '../kg/TransformersService';
import type { Entity } from '../kg/EntityService.types';
import type {
  AIProvider,
  ChatOptions,
  Message,
  DuplicationAnalysis,
  ProviderModelInfo,
  ProviderConfig,
} from './types';
import { LOCAL_CHAT_MAX_NEW_TOKENS } from './types';

export class TransformersProvider implements AIProvider {
  public readonly name = 'transformers';
  private readonly transformersService: TransformersService;
  private isInitialized = false;

  constructor(db: IDatabaseAccess, config?: ProviderConfig) {
    this.transformersService = new TransformersService(
      db,
      {
        useLocalModels: true,
        embeddingModel: config?.embeddingModel || 'Xenova/all-MiniLM-L6-v2',
        textModel: config?.textModel || 'onnx-community/gemma-3-1b-it-ONNX',
        cacheModels: true,
        modelsPath: config?.modelsPath || './models',
      },
      config?.isolatedInference
    );
  }

  /**
   * Transformers.js is always available (bundled with app)
   */
  async isAvailable(): Promise<boolean> {
    return true;
  }

  /**
   * Initialize the Transformers.js service
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      await this.transformersService.initialize();
      this.isInitialized = true;
    } catch {
      // Don't throw - just mark as not initialized
      // This allows graceful degradation
      this.isInitialized = false;
    }
  }

  /**
   * Generate 384-dimensional embedding using all-MiniLM-L6-v2
   */
  async generateEmbedding(text: string): Promise<Float32Array | number[]> {
    const result = await this.transformersService.generateEmbedding(text);

    if (!result.success || !result.data) {
      throw new Error(
        result.error || 'Failed to generate embedding with Transformers.js'
      );
    }

    return result.data.embedding;
  }

  /**
   * Story 91.1 (AD-29): LLM entity extraction generates on Ollama through
   * `AIProviderManager.extractEntities()`; the bundled pipeline no longer
   * serves it. Kept as a throwing stub so the `AIProvider` interface stays
   * satisfied without a silent dead path.
   */
  async extractEntities(
    _text: string,
    _entityTypes: string[]
  ): Promise<Entity[]> {
    throw new Error(
      'TransformersProvider.extractEntities is unsupported: extraction generates on Ollama — see AIProviderManager.extractEntities().'
    );
  }

  /**
   * Story 91.1 (AD-29): duplication analysis generates on Ollama through
   * `AIProviderManager.analyzeForDuplication()` (whose embedding cosine
   * fallback is review-only since Story 91.8). Throwing stub for the
   * `AIProvider` interface.
   */
  async analyzeForDuplication(
    _text1: string,
    _text2: string
  ): Promise<DuplicationAnalysis> {
    throw new Error(
      'TransformersProvider.analyzeForDuplication is unsupported: duplication analysis generates on Ollama — see AIProviderManager.analyzeForDuplication().'
    );
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<ProviderModelInfo> {
    return {
      name: this.name,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      textModel: 'onnx-community/gemma-3-1b-it-ONNX',
      embeddingDimensions: 384,
      available: await this.isAvailable(),
      active: false,
    };
  }

  /**
   * Chat on the bundled local Gemma model (Story 51.2 — the UU-1 fix).
   *
   * Delegates to the facade's multi-message `generateChat`, which applies
   * the model's own chat template (a leading `system` turn is folded into
   * the first user turn by the template — the text survives verbatim).
   * Uses a {@link LOCAL_CHAT_MAX_NEW_TOKENS} (512) budget by default: chat
   * callers (the rich-profile extractor) emit whole JSON documents that the
   * 200-token generateText default would truncate into invalid JSON. A caller
   * may raise it per call via `options.max_new_tokens` (DW-10: the
   * rich-profile retry of a reply that was cut off by the budget).
   *
   * Failures surface as a thrown typed Error — AIProviderManager's strict
   * no-fallback chain propagates it, and the LinkedIn extractor maps it to
   * `llm_call_failed`.
   *
   * Note: this provider deliberately does NOT override `canChat()` — with a
   * real `chat()` present, AIProviderManager derives serveability from
   * provider availability, matching `getCapabilities().chat`. (Supersedes the
   * interim `canChat() => false` stub from #593, now that #565 chat has landed.)
   */
  async chat(messages: Message[], options?: ChatOptions): Promise<string> {
    const result = await this.transformersService.generateChat(messages, {
      max_new_tokens: options?.max_new_tokens ?? LOCAL_CHAT_MAX_NEW_TOKENS,
    });
    if (!result.success) {
      throw new Error(
        result.error || 'Local chat generation failed on the Gemma model'
      );
    }
    if (!result.data) {
      throw new Error('Gemma pipeline returned an empty chat reply');
    }
    return result.data;
  }

  /**
   * Trigger (or verify) download of the text-generation model with progress
   * callbacks. No-op when already cached locally.
   */
  async downloadTextModel(
    onProgress?: (event: {
      status: string;
      file?: string;
      progress?: number;
      loaded?: number;
      total?: number;
    }) => void
  ): Promise<{ modelId: string }> {
    const result = await this.transformersService.downloadTextModel(onProgress);
    if (!result.success || !result.data) {
      throw new Error(result.error || 'Failed to download local text model');
    }
    return result.data;
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    await this.transformersService.cleanup();
    this.isInitialized = false;
  }
}
