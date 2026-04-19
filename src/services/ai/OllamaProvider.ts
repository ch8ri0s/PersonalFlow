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
   * Generate embeddings using Ollama's embedding model
   */
  async generateEmbedding(text: string): Promise<Float32Array | number[]> {
    if (!this.available || !this.ollama) {
      throw new Error(
        'Ollama is not available. Please install and start Ollama service.'
      );
    }

    try {
      const response = await this.ollama.embeddings({
        model: this.config.embeddingModel,
        prompt: text,
      });

      // Convert to Float32Array for consistency
      return new Float32Array(response.embedding);
    } catch (error: any) {
      if (
        error.message?.includes('model') &&
        error.message?.includes('not found')
      ) {
        throw new Error(
          `Ollama model '${this.config.embeddingModel}' not found. Please run: ollama pull ${this.config.embeddingModel}`
        );
      }
      throw new Error(`Ollama embedding generation failed: ${error.message}`);
    }
  }

  /**
   * Extract entities from text using Llama model with structured output
   */
  async extractEntities(
    text: string,
    entityTypes: string[]
  ): Promise<Entity[]> {
    if (!this.available || !this.ollama) {
      throw new Error(
        'Ollama is not available. Please install and start Ollama service.'
      );
    }

    try {
      const prompt = `Extract ${entityTypes.join(', ')} entities from the following text.
Return a JSON array with objects containing these fields:
- type: entity type (${entityTypes.join(', ')})
- name: entity name
- properties: object with relevant properties

Text: ${text}

Respond with ONLY valid JSON, no additional text.`;

      const response = await this.ollama.chat({
        model: this.config.chatModel,
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
        format: 'json',
        stream: false,
      });

      // Parse JSON response
      const content = response.message.content;
      let entities: any[];

      try {
        entities = JSON.parse(content);
        if (!Array.isArray(entities)) {
          entities = [entities];
        }
      } catch {
        // Try to extract JSON from response
        const jsonMatch = content.match(/\[.*\]/s);
        if (jsonMatch) {
          entities = JSON.parse(jsonMatch[0]);
        } else {
          return [];
        }
      }

      // Convert to Entity format
      return entities.map((extracted: any) => ({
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
    } catch {
      // Return empty array on error instead of throwing
      return [];
    }
  }

  /**
   * Analyze for duplication using both embeddings and LLM reasoning
   */
  async analyzeForDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    if (!this.available || !this.ollama) {
      throw new Error(
        'Ollama is not available. Please install and start Ollama service.'
      );
    }

    try {
      // Get embeddings for similarity calculation
      const [emb1, emb2] = await Promise.all([
        this.generateEmbedding(text1),
        this.generateEmbedding(text2),
      ]);

      const embeddingSimilarity = this.cosineSimilarity(emb1, emb2);

      // Use LLM for reasoning if similarity is borderline
      if (embeddingSimilarity > 0.7) {
        const prompt = `Analyze if these two entities are duplicates of each other:

Entity 1: ${text1}
Entity 2: ${text2}

Are these the same entity (duplicate)? Explain your reasoning clearly and concisely.`;

        const response = await this.ollama.chat({
          model: this.config.chatModel,
          messages: [
            {
              role: 'user',
              content: prompt,
            },
          ],
          stream: false,
        });

        const reasoning = response.message.content;
        const isDuplicate =
          reasoning.toLowerCase().includes('yes') ||
          reasoning.toLowerCase().includes('same') ||
          reasoning.toLowerCase().includes('duplicate') ||
          embeddingSimilarity > 0.9;

        // Adjust confidence based on LLM reasoning
        let confidence = embeddingSimilarity;
        if (reasoning.toLowerCase().includes('definitely')) {
          confidence = Math.max(confidence, 0.95);
        } else if (reasoning.toLowerCase().includes('likely')) {
          confidence = Math.max(confidence, 0.8);
        }

        return {
          isDuplicate,
          confidence,
          reasoning,
          method: 'ollama-hybrid',
        };
      }

      // Low similarity - no need for LLM reasoning
      return {
        isDuplicate: false,
        confidence: embeddingSimilarity,
        reasoning: `Low embedding similarity: ${(embeddingSimilarity * 100).toFixed(1)}%`,
        method: 'ollama-embeddings',
      };
    } catch (error: any) {
      throw new Error(`Ollama deduplication analysis failed: ${error.message}`);
    }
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
   * Check if a specific model is available
   */
  async isModelAvailable(modelName: string): Promise<boolean> {
    if (!this.available || !this.ollama) {
      return false;
    }

    try {
      const response = await this.ollama.list();
      return response.models.some((model: any) =>
        model.name.includes(modelName)
      );
    } catch {
      return false;
    }
  }

  /**
   * List all available models
   */
  async listAvailableModels(): Promise<string[]> {
    if (!this.available || !this.ollama) {
      return [];
    }

    try {
      const response = await this.ollama.list();
      return response.models.map((model: any) => model.name);
    } catch {
      return [];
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
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    this.ollama = null;
    this.isInitialized = false;
    this.available = false;
  }
}
