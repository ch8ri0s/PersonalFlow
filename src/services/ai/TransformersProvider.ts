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
import {
  cosineSimilarity,
  convertToEntityFormat,
  createDuplicationResult,
  createErrorDuplicationResult,
} from './helpers/TransformersHelpers';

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
   * Extract entities from text using Gemma-3-1B-IT LLM
   */
  async extractEntities(
    text: string,
    entityTypes: string[]
  ): Promise<Entity[]> {
    const result = await this.transformersService.extractEntitiesWithLLM(
      text,
      entityTypes
    );

    if (!result.success || !result.data) {
      // Story 51.3 (AC2, OQ3 minimal resolution): the Entity[] signature is
      // kept (several callers legitimately treat [] as "nothing found"), but
      // an extraction FAILURE is no longer conflated silently with a genuine
      // empty result — it is logged at warn with the typed error. Full
      // propagation of the distinction is deferred (see story record).
      const logger = (await import('../../utils/logger')).logger;
      logger.warn(
        'extractEntities: local extraction FAILED (validation or generation) — returning [] for caller compatibility; this is NOT an empty extraction',
        { error: result.error }
      );
      return [];
    }

    // Convert extracted data to Entity format
    return result.data.map((extracted: any) =>
      convertToEntityFormat(extracted)
    );
  }

  /**
   * Analyze two entity texts for duplication using embeddings + LLM
   */
  async analyzeForDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    // Use TransformersService's deduplication analysis
    const result = await this.transformersService.analyzeForDuplication(
      text1,
      text2
    );

    if (!result.success || !result.data) {
      // Fall back to simple embedding comparison
      return this.fallbackDuplicationAnalysis(text1, text2);
    }

    return {
      isDuplicate: result.data.isDuplicate,
      confidence: result.data.confidence,
      // Schema default is '' — strip it so "no reasoning" is `undefined` on
      // both the local and cloud paths (LLMExtractionHelpers parity).
      reasoning: result.data.reasoning || undefined,
      method: 'transformers-llm',
      matchedFields: result.data.matchedFields,
      conflictingFields: result.data.conflictingFields,
    };
  }

  /**
   * Fallback duplication analysis using only embeddings
   */
  private async fallbackDuplicationAnalysis(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    try {
      const [emb1, emb2] = await Promise.all([
        this.generateEmbedding(text1),
        this.generateEmbedding(text2),
      ]);

      const similarity = cosineSimilarity(emb1, emb2);
      return createDuplicationResult(similarity, 'transformers-embeddings');
    } catch {
      return createErrorDuplicationResult();
    }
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
