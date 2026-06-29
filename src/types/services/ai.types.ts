// SPDX-License-Identifier: EUPL-1.2
/**
 * AI / ML service type definitions (Transformers, Opik, Embeddings).
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';

export interface TransformersService extends BaseService {
  initialized: boolean;
  modelId: string;
  cacheDir: string;
  useLocalModels: boolean;
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  generateText(prompt: string, options?: any): Promise<string>;
  generateEmbedding(text: string): Promise<Float32Array>;
  clearCache(): Promise<boolean>;
  ensureModelLoaded(): Promise<void>;
  initializeModule(): Promise<void>;
  loadModel(modelId: string): Promise<void>;
  pipeline(task: string, ...args: any[]): Promise<any>;
  getLoadingStatus(): Map<string, any>;
  getCacheInfo(): Array<{ modelId: string; size: number; lastAccessed: Date }>;
  preloadModels(modelIds: string[]): Promise<void>;
}

// Add OpikService type definition before Services interface
export interface OpikService extends BaseService {
  isEnabled(): boolean;
  getConfiguration(): any;
  createTrace(
    name: string,
    input: any,
    metadata?: Record<string, any>,
    tags?: string[]
  ): Promise<ServiceResult<string | null>>;
  completeTrace(
    traceId: string,
    output: any,
    metadata?: Record<string, any>,
    feedbackScores?: Array<{ name: string; value: number; reason?: string }>
  ): Promise<ServiceResult<void>>;
  logLLMCall(
    model: string,
    provider: string,
    prompt: string,
    response: string,
    metadata: any
  ): Promise<ServiceResult<void>>;
  createDataset(
    name: string,
    description?: string
  ): Promise<ServiceResult<string | null>>;
  addFeedbackScore(
    traceId: string,
    name: string,
    value: number,
    reason?: string
  ): Promise<ServiceResult<void>>;
  setEnabled(enabled: boolean): Promise<ServiceResult<boolean>>;
  updateConfiguration(config: any): Promise<ServiceResult<void>>;
  getTrackingDecorator(): any;
  flush(): Promise<void>;
}

// Forward declaration for EmbeddingsService to avoid circular dependencies
export interface EmbeddingsServiceInterface {
  embedText(text: string): Promise<
    ServiceResult<{
      values: Float32Array;
      dim: number;
      modelId: string;
    }>
  >;
  embedContact(contact: {
    first_name?: string;
    last_name?: string;
    emails?: Array<{ value?: string } | string>;
    phones?: Array<{ value?: string } | string>;
    company?: string;
    job_title?: string;
    notes?: string;
  }): Promise<
    ServiceResult<{
      values: Float32Array;
      dim: number;
      modelId: string;
    }>
  >;
}
