/**
 * EmbeddingService - Specialized service for embedding generation and storage
 *
 * This service handles:
 * - Generating embeddings for text content using TransformersService or fallback methods
 * - Storing embeddings in the database for entities
 * - Simple embedding generation for demo/fallback purposes
 *
 * Part of the IntelligenceService facade architecture
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { TransformersService } from '../TransformersService';
import type { AIProviderManager } from '../../ai/AIProviderManager';
import type { EmbeddingOptions } from '../IntelligenceService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';

export class EmbeddingService extends BaseService {
  private readonly EMBEDDING_DIMENSIONS = 384; // Default for all-MiniLM-L6-v2

  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private aiProvider?: AIProviderManager | TransformersService // AI provider (new abstraction or legacy)
  ) {
    super('EmbeddingService', db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize any AI models or external services here
    // For now, we'll use local implementations
  }

  /**
   * Type guard to check if provider is AIProviderManager
   */
  private isAIProviderManager(provider: any): provider is AIProviderManager {
    return provider && typeof provider.getActiveProvider === 'function';
  }

  /**
   * Generate embeddings for text content
   */
  async generateEmbedding(
    options: EmbeddingOptions
  ): Promise<ServiceResult<Float32Array>> {
    return safeExecute(
      async () => {
        const {
          text,
          model = 'local',
          dimensions = this.EMBEDDING_DIMENSIONS,
        } = options;

        // Use AIProviderManager if available (new abstraction)
        if (this.isAIProviderManager(this.aiProvider)) {
          const embedding = await this.aiProvider.generateEmbedding(text);
          // AIProviderManager returns Float32Array | number[] directly
          return embedding instanceof Float32Array ? embedding : new Float32Array(embedding);
        }

        // Use TransformersService if available (legacy)
        if (this.aiProvider) {
          const result = await (this.aiProvider as TransformersService).generateEmbedding(text);
          if (result.data) {
            return result.data.embedding;
          }
        }

        // Fallback to simple embedding
        return await this.generateSimpleEmbedding(text, dimensions);
      },
      {
        service: this.serviceName,
        operation: 'generateEmbedding',
      }
    );
  }

  /**
   * Store embedding for an entity
   */
  async storeEmbedding(
    entity_id: string,
    embedding: Float32Array
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Use TransformersService if available for complete storage
        if (this.transformersService) {
          // Get the entity first
          const entityResult = await this.entityService.getEntity(entity_id);
          if (entityResult.data) {
            await this.transformersService.generateEntityEmbedding(
              entityResult.data
            );
            return;
          }
        }

        // Fallback to direct database storage
        const buffer = Buffer.from(embedding.buffer);
        const stmt = (this.db as any).db.prepare(`
          UPDATE entities
          SET embedding = ?,
              embedding_model = 'simple',
              embedding_version = '1.0',
              embedding_generated_at = CURRENT_TIMESTAMP,
              embedding_dimensions = ?
          WHERE id = ?
        `);
        stmt.run(buffer, embedding.length, entity_id);
      },
      {
        service: this.serviceName,
        operation: 'storeEmbedding',
      }
    );
  }

  /**
   * Generate simple embedding for fallback/demo purposes
   * In production, use proper embedding models via TransformersService
   */
  private async generateSimpleEmbedding(
    text: string,
    dimensions: number
  ): Promise<Float32Array> {
    // Simple TF-IDF-like embedding (for demo purposes)
    // In production, use proper embedding models
    const words = text
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 0);
    const embedding = new Float32Array(dimensions);

    for (let i = 0; i < words.length && i < dimensions; i++) {
      // Simple hash-based feature
      let hash = 0;
      for (let j = 0; j < words[i].length; j++) {
        hash = ((hash << 5) - hash + words[i].charCodeAt(j)) & 0xffffffff;
      }
      embedding[i % dimensions] = (hash % 1000) / 1000;
    }

    // Normalize
    const magnitude = Math.sqrt(
      embedding.reduce((sum, val) => sum + val * val, 0)
    );
    if (magnitude > 0) {
      for (let i = 0; i < dimensions; i++) {
        embedding[i] /= magnitude;
      }
    }

    return embedding;
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}