// SPDX-License-Identifier: EUPL-1.2
/**
 * LLM task types (Story 29.1, narrowed by Story 91.1 / AD-29).
 *
 * The cloud tiers and the registry config that lived here are gone: every
 * generation goes to Ollama through `AIProviderManager` (the port).
 */

/**
 * Tasks a generation request can carry. The task picks the explicit Ollama
 * `think` value (see `OLLAMA_THINK` in `ollamaConfig.ts`).
 */
export type LLMTask =
  'query' | 'extraction' | 'dedup' | 'classification' | 'chat';
