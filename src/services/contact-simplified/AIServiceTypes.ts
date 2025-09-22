/**
 * AI Service Type Definitions
 *
 * Simplified type definitions for AI services to avoid circular dependencies
 * These are stub types that match the interfaces our simplified services expect
 */

import { ServiceResult } from '../../types/services';

/**
 * Simplified AIService interface
 */
export interface AIService {
  generateCompletion(
    prompt: string,
    options?: {
      temperature?: number;
      maxTokens?: number;
    }
  ): Promise<ServiceResult<string>>;

  enhanceContact?(contact: any): Promise<ServiceResult<any>>;
}

/**
 * Simplified EmbeddingsService interface
 */
export interface EmbeddingsService {
  generateEmbedding(text: string): Promise<ServiceResult<number[]>>;
  generateBatchEmbeddings(texts: string[]): Promise<ServiceResult<number[][]>>;
}

/**
 * Simplified VectorStoreService interface
 */
export interface VectorStoreService {
  searchSimilar(
    embedding: number[],
    limit: number,
    threshold: number
  ): Promise<ServiceResult<Array<{
    id: string;
    score: number;
    metadata?: any;
  }>>>;

  getStats(): Promise<ServiceResult<{
    totalVectors: number;
    dimensions: number;
  }>>;
}

// Re-export from actual implementations if they exist
// These are commented out to avoid import errors until services are available
// export { AIService as ActualAIService } from '../AIService';
// export { EmbeddingsService as ActualEmbeddingsService } from '../EmbeddingsService';
// export { VectorStoreService as ActualVectorStoreService } from '../VectorStoreService';