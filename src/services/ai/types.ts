// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Provider Types
 * Defines the interface for AI providers (Transformers.js, Ollama, etc.)
 */

import type { Entity } from '../kg/EntityService.types';
import type { IsolatedInferenceClient } from './process/protocol';

/**
 * Message format for chat interfaces
 */
export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Optional per-call hints for `chat()` (DW-10). Additive: every existing
 * `chat(messages)` caller keeps its behaviour.
 */
export interface ChatOptions {
  /**
   * Output-token budget for this call. Honoured only on the local
   * Transformers (Gemma) path, which has a fixed small default cap
   * ({@link LOCAL_CHAT_MAX_NEW_TOKENS}). Ollama and cloud chat ignore it —
   * they have no such cap, so passing a budget could only LOWER their limit.
   */
  max_new_tokens?: number;
}

/**
 * Default output-token budget for local Gemma chat (Story 51.2): chat callers
 * (the rich-profile extractor) emit whole JSON documents that the 200-token
 * generateText default would truncate into invalid JSON. Shared with the
 * prompt-eval chat port so the eval measures the shipped budget.
 */
export const LOCAL_CHAT_MAX_NEW_TOKENS = 512;

/**
 * Deduplication analysis result
 */
export interface DuplicationAnalysis {
  isDuplicate: boolean;
  confidence: number;
  reasoning?: string;
  method?: string;
  matchedFields?: string[];
  /** Fields present in both entities with DIFFERENT values (Story 51.4). */
  conflictingFields?: string[];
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
   * Optional: Chat interface (only supported by some providers). `options`
   * is a hint a provider may ignore (see {@link ChatOptions}).
   */
  chat?(messages: Message[], options?: ChatOptions): Promise<string>;

  /**
   * Optional: Whether chat() can actually be serviced right now (#593).
   * Distinct from isAvailable(): a provider can be available for
   * embeddings/extraction while its chat capability is unimplemented or not
   * ready. When absent, callers may treat chat as servable iff `chat` exists
   * and isAvailable() is true — e.g. TransformersProvider, which serves chat
   * on local Gemma since Story 51.2 / #565 and does not override canChat().
   */
  canChat?(): Promise<boolean>;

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
 * User-selected AI mode. Single source of truth for where text generation
 * (chat/summaries) is routed. Embeddings, entity extraction, and duplicate
 * detection always run locally on Transformers.js regardless of this value.
 */
export type AIMode = 'local' | 'cloud' | 'ollama';

/**
 * Cloud LLM provider when AIMode='cloud'. Exactly one is active.
 */
export type AICloudProvider = 'anthropic' | 'openai' | 'mistral';

/**
 * AI Provider Manager configuration
 */
export interface AIProviderManagerConfig {
  preferredProvider?: 'auto' | 'transformers' | 'ollama';
  /**
   * @deprecated Use `fallbackChain` instead. Retained for backward compatibility.
   * When true and `fallbackChain` is not provided, a legacy single-step fallback
   * to `transformers` is applied.
   */
  enableFallback?: boolean;
  /**
   * Ordered list of provider names to try if the active provider fails.
   * Empty array = no fallback (strict mode). Takes precedence over
   * `enableFallback`.
   */
  fallbackChain?: string[];
  /**
   * User-selected AI mode read from `ai.mode` setting. Drives provider
   * selection and whether cross-mode fallback is allowed.
   */
  mode?: AIMode;
  /**
   * Active cloud provider when `mode='cloud'`. Meaningless otherwise.
   */
  cloudProvider?: AICloudProvider;
  /**
   * Directory where Transformers.js caches downloaded model files. Forwarded
   * to the internal TransformersProvider so it downloads to the same place
   * the IPC handlers probe for "installed" status.
   */
  modelsPath?: string;
  /**
   * Optional utilityProcess client. When healthy, TransformersProvider
   * runs ONNX off the SQLite writer process (AD-14).
   */
  isolatedInference?: IsolatedInferenceClient;
}

/**
 * Per-capability availability (Story 51.2, FR-AR11). Availability means
 * "the active routing will actually serve this call" — NOT merely "a method
 * with that name exists" (the UU-1 false positive this replaces).
 * `generate` and `embed` always run on the local Transformers provider
 * (privacy invariant), so they track its health regardless of mode; `chat`
 * tracks the ACTIVE provider.
 */
export interface AICapabilities {
  chat: boolean;
  generate: boolean;
  embed: boolean;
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
  /** Per-capability serveability (additive — Story 51.2). */
  capabilities: AICapabilities;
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

/**
 * Thrown when the user-selected AI mode cannot be honored — e.g. `mode='cloud'`
 * but the selected `cloudProvider` has no API key or consent, or `mode='ollama'`
 * but Ollama is not running. Never fall back across modes when this is thrown.
 */
export class AIModeProviderUnavailableError extends Error {
  constructor(
    public mode: AIMode,
    public reason:
      | 'no_api_key'
      | 'consent_missing'
      | 'ollama_unreachable'
      | 'slm_not_installed'
      | 'unknown',
    public details?: string
  ) {
    super(
      `AI mode '${mode}' cannot be used: ${reason}${
        details ? ` (${details})` : ''
      }`
    );
    this.name = 'AIModeProviderUnavailableError';
  }
}
