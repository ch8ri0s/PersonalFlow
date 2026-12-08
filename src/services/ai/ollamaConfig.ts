// SPDX-License-Identifier: EUPL-1.2
/**
 * Ollama constant module (AD-29, Story 91.1).
 *
 * The ONE place that pins how PersonalFLOW talks to Ollama: base URL, model
 * tags, context size, the per-task `think` flag and the minimum Ollama
 * version. Changing the default tag or the minimum version touches only this
 * file (Story 91.6 confirms the provisional values).
 */
import type { AIMode } from './types';
import type { LLMTask } from './llm-types';

/** Loopback Ollama endpoint (allowed by NetworkAllowlistService, `local`). */
export const OLLAMA_BASE_URL = 'http://127.0.0.1:11434';

/** Default model, pinned by exact tag (provisional until Story 91.6). */
export const OLLAMA_DEFAULT_MODEL = 'qwen3.5:4b-q4_K_M';

/** "Better answers, slower" alternative, offered only at 16 GB or more. */
export const OLLAMA_ALTERNATIVE_MODEL = 'qwen3.5:9b-q4_K_M';

/**
 * Context window sent on EVERY request. Ollama's default is 4096 on target
 * machines and overflow truncates silently, so it is never left implicit.
 */
export const OLLAMA_NUM_CTX = 8192;

/**
 * Explicit `think` request field per task. `chat` is also `false` for now:
 * the port's `chat()` serves LinkedIn JSON extraction too, and latency at the
 * memory floor matters. Stories 91.4 / 91.6 may flip it here only.
 */
export const OLLAMA_THINK: Readonly<Record<LLMTask, boolean>> = Object.freeze({
  query: false,
  extraction: false,
  dedup: false,
  classification: false,
  chat: false,
});

/**
 * Upper bound for one generation request. Callers that pass their own
 * `abortSignal` get the earlier of the two; callers that pass none (NL query,
 * prompt services, chat) can no longer hang on a stalled daemon.
 */
export const OLLAMA_REQUEST_TIMEOUT_MS = 120_000;

/** Minimum supported Ollama version (provisional — confirmed by Story 91.6). */
export const OLLAMA_MIN_VERSION = '0.40.0';

/** Generation mode seeded on fresh installs (AD-29: the mode collapses to ollama). */
export const AI_MODE_DEFAULT: AIMode = 'ollama';

/**
 * Legacy `ai.model` seed values that name no Ollama tag. Existing installs
 * still carry them until Epic 94 migrates settings.
 */
const LEGACY_MODEL_VALUES: ReadonlySet<string> = new Set([
  'embedded',
  'openai',
]);

/**
 * Resolve the stored `ai.model` setting to the Ollama tag a request uses.
 * Non-strings, empty values and legacy seeds fall back to the default tag.
 */
export function resolveOllamaModel(value: unknown): string {
  if (typeof value !== 'string') return OLLAMA_DEFAULT_MODEL;
  const trimmed = value.trim();
  if (trimmed === '' || LEGACY_MODEL_VALUES.has(trimmed.toLowerCase())) {
    return OLLAMA_DEFAULT_MODEL;
  }
  return trimmed;
}
