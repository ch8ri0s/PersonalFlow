// SPDX-License-Identifier: EUPL-1.2
/**
 * LLM Provider Registry Types
 * Type definitions for multi-tier LLM provider abstraction (Story 29.1)
 *
 * These types are ADDITIVE — they do not modify AIProviderManager or its types.
 */

/**
 * Tasks that can be routed to an LLM provider
 */
export type LLMTask = 'query' | 'extraction' | 'dedup' | 'chat';

/**
 * LLM provider tiers — determines routing priority
 */
export enum LLMTier {
  LOCAL_OLLAMA = 'ollama',
  CLOUD_ANTHROPIC = 'anthropic',
  CLOUD_OPENAI = 'openai',
  CLOUD_MISTRAL = 'mistral',
}

/**
 * Configuration for the LLMProviderRegistry.
 *
 * NOTE: Per-provider consent is NOT stored here — it lives as Consent entities
 * in the KG and is checked via ConsentService at initialize() time. Runtime
 * consent changes require updateConfig() to take effect.
 */
export interface LLMConfig {
  /** Ollama base URL, defaults to http://localhost:11434 */
  ollamaUrl?: string;

  /** Anthropic API key (from SecureConfigService) — null means not configured */
  anthropicApiKey: string | null;

  /** OpenAI API key (from SecureConfigService) — null means not configured */
  openaiApiKey: string | null;

  /** Mistral API key (from SecureConfigService) — null means not configured */
  mistralApiKey: string | null;

  /**
   * User's preferred tier. 'auto' means follow priority order.
   * Defaults to 'auto'.
   */
  preferredTier: 'auto' | LLMTier;

  /**
   * Whether the in-app local SLM (Gemma-3-1B-IT) has been deleted by the user.
   * The registry itself does not manage the local model; this flag is for
   * informational/logging purposes and future stories (29-4, 29-5).
   * Defaults to false.
   */
  localModelDeleted: boolean;
}
