/**
 * Transformers.js AI Provider
 * Wraps TransformersService to implement AIProvider interface
 */

import type { DatabaseService } from '../../types/services';
import { TransformersService } from '../kg/TransformersService';
import type { Entity } from '../kg/EntityService.types';
import type {
  AIProvider,
  Message,
  DuplicationAnalysis,
  ProviderModelInfo,
  ProviderConfig,
} from './types';

export class TransformersProvider implements AIProvider {
  public readonly name = 'transformers';
  private transformersService: TransformersService;
  private isInitialized = false;

  constructor(db: DatabaseService, config?: ProviderConfig) {
    this.transformersService = new TransformersService(db, {
      useLocalModels: true,
      embeddingModel: config?.embeddingModel || 'Xenova/all-MiniLM-L6-v2',
      textModel: config?.textModel || 'Xenova/flan-t5-base',
      cacheModels: true,
      modelsPath: config?.modelsPath || './models',
    });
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
    } catch (error) {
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
   * Extract entities from text using Flan-T5-base LLM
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
      // Return empty array on error instead of throwing
      return [];
    }

    // Convert extracted data to Entity format
    return result.data.map((extracted: any) => ({
      id: `temp-${Date.now()}-${Math.random()}`,
      type: extracted.type,
      name: extracted.name,
      properties: extracted.properties || {},
      is_current: 1,
      confidence: 1.0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    }));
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
      reasoning: result.data.reasoning,
      method: 'transformers-llm',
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

      const similarity = this.cosineSimilarity(emb1, emb2);

      return {
        isDuplicate: similarity > 0.85,
        confidence: similarity,
        reasoning: `Embedding-based similarity: ${(similarity * 100).toFixed(1)}%`,
        method: 'transformers-embeddings',
      };
    } catch (error) {
      return {
        isDuplicate: false,
        confidence: 0,
        reasoning: 'Analysis failed',
        method: 'error',
      };
    }
  }

  /**
   * Calculate cosine similarity between embeddings
   */
  private cosineSimilarity(
    a: Float32Array | number[],
    b: Float32Array | number[]
  ): number {
    if (a.length !== b.length) return 0;

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) return 0;

    return dotProduct / (normA * normB);
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<ProviderModelInfo> {
    return {
      name: this.name,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      textModel: 'Xenova/flan-t5-base',
      embeddingDimensions: 384,
      available: await this.isAvailable(),
      active: false,
    };
  }

  /**
   * Chat interface is not supported by Transformers.js provider
   * Flan-T5 is not designed for conversational AI
   */
  async chat(messages: Message[]): Promise<string> {
    throw new Error(
      'Chat interface not supported by Transformers.js provider. Please use Ollama provider for chat features.'
    );
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    await this.transformersService.cleanup();
    this.isInitialized = false;
  }
}
