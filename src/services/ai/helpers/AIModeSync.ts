// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Mode Sync Helper
 *
 * Derives the legacy `ai.preferredTier` value from the authoritative
 * (`ai.mode`, `ai.cloudProvider`) pair. Callers that write the mode
 * setting should also write the derived `preferredTier` so older code
 * paths (and diagnostics that still read `ai.preferredTier`) stay
 * consistent.
 *
 * `LLMProviderRegistry` itself reads `ai.mode` directly as of Layer 2;
 * this helper is advisory only, kept for backward compatibility.
 */
import type { AICloudProvider, AIMode } from '../types';
import { LLMTier } from '../llm-types';

export type PreferredTierValue = 'auto' | LLMTier;

/**
 * Map (mode, cloudProvider) to the equivalent legacy `ai.preferredTier`.
 *
 * - local → 'auto' (registry's own auto-pick still prefers in-app SLM when
 *   mode is local, because Layer 2 makes the registry mode-aware)
 * - ollama → LLMTier.LOCAL_OLLAMA
 * - cloud → LLMTier.CLOUD_{PROVIDER}
 */
export function derivePreferredTier(
  mode: AIMode,
  cloudProvider: AICloudProvider
): PreferredTierValue {
  switch (mode) {
    case 'ollama':
      return LLMTier.LOCAL_OLLAMA;
    case 'cloud':
      switch (cloudProvider) {
        case 'anthropic':
          return LLMTier.CLOUD_ANTHROPIC;
        case 'openai':
          return LLMTier.CLOUD_OPENAI;
        case 'mistral':
          return LLMTier.CLOUD_MISTRAL;
      }
      return 'auto';
    case 'local':
    default:
      return 'auto';
  }
}
