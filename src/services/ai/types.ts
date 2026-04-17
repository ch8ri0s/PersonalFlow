// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Provider Types
 * Defines the interface for AI providers (Transformers.js, Ollama, etc.)
 */

import type { Entity } from '../kg/EntityService.types';

/**
 * Message format for chat interfaces
 */
export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Deduplication analysis result
 */
export interface DuplicationAnalysis {
  isDuplicate: boolean;
  confidence: number;
  reasoning?: string;
  method?: string;
  matchedFields?: string[];
}

/**
 * Provider model information
 */
export interface ProviderModelInfo {
  name: string;
  embeddingModel?: string;
  textModel?: string;
  chatModel?: string;
  embeddingDimensions?: number;
  available: boolean;
  active?: boolean;
}

/**
 * Provider status information
 */
export interface ProviderStatus {
  [providerName: string]: ProviderModelInfo;
}

/**
 * Core AI Provider interface
 * All AI providers (Transformers.js, Ollama, OpenAI, etc.) must implement this
 */
export interface AIProvider {
  /**
   * Provider name (e.g., 'transformers', 'ollama')
   */
  name: string;

  /**
   * Check if this provider is available on the system
   */
  isAvailable(): Promise<boolean>;

  /**
   * Initialize the provider
   */
  initialize(): Promise<void>;

  /**
   * Generate embedding for text
   * @returns Float32Array or number[] of embedding values
   */
  generateEmbedding(text: string): Promise<Float32Array | number[]>;

  /**
   * Extract entities from text
   * @param text - Input text to extract entities from
   * @param entityTypes - Types of entities to extract (Contact, Company, etc.)
   */
  extractEntities(text: string, entityTypes: string[]): Promise<Entity[]>;

  /**
   * Analyze two texts for duplication
   * @param text1 - First entity text
   * @param text2 - Second entity text
   */
  analyzeForDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis>;

  /**
   * Get model information
   */
  getModelInfo(): Promise<ProviderModelInfo>;

  /**
   * Optional: Chat interface (only supported by some providers)
   */
  chat?(messages: Message[]): Promise<string>;

  /**
   * Optional: Check if a specific model is available
   */
  isModelAvailable?(modelName: string): Promise<boolean>;

  /**
   * Optional: List available models
   */
  listAvailableModels?(): Promise<string[]>;

  /**
   * Optional: Clean up resources
   */
  cleanup?(): Promise<void>;
}

/**
 * Provider configuration options
 */
export interface ProviderConfig {
  embeddingModel?: string;
  textModel?: string;
  chatModel?: string;
  host?: string;
  [key: string]: any;
}

/**
 * AI Provider Manager configuration
 */
export interface AIProviderManagerConfig {
  preferredProvider?: 'auto' | 'transformers' | 'ollama';
  enableFallback?: boolean;
}

/**
 * AI availability status returned to frontend
 */
export interface AIStatus {
  /** Whether any AI provider is available */
  available: boolean;
  /** Name of the current active provider, or null if none available */
  provider: string | null;
  /** List of features that are degraded when AI is unavailable */
  degradedFeatures: string[];
  /** Last time providers were checked */
  lastCheckedAt: string | null;
  /** Detailed provider statuses */
  providerDetails: ProviderStatus;
}

/**
 * Provider availability cache entry
 */
export interface ProviderCacheEntry {
  available: boolean;
  checkedAt: number;
}

/**
 * AI-related error types
 */
export class AIProviderUnavailableError extends Error {
  constructor(
    public providerName: string,
    message?: string
  ) {
    super(
      message || `AI provider '${providerName}' is temporarily unavailable`
    );
    this.name = 'AIProviderUnavailableError';
  }
}

export class AIAllProvidersUnavailableError extends Error {
  constructor(message?: string) {
    super(message || 'All AI providers are currently unavailable');
    this.name = 'AIAllProvidersUnavailableError';
  }
}
