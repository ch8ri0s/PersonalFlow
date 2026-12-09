// SPDX-License-Identifier: EUPL-1.2
/**
 * Generation port (AD-29, Story 91.1) — type-only.
 *
 * Every generating caller (NL query, extraction, chat extraction, dedup,
 * sender classification) depends on this interface, never on the AI SDK or
 * an Ollama client package directly. `AIProviderManager` implements
 * it over `OllamaProvider`; `LLMProviderRegistry` is a stateless delegate.
 *
 * Unavailability contract: when Ollama cannot be reached, port methods throw
 * `AIModeProviderUnavailableError('ollama', 'ollama_unreachable')` (from
 * `./types`). Callers keep their existing fallback or degraded behaviour.
 */
import type { ZodType } from 'zod';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { LLMTask } from './llm-types';
import type { Message } from './types';

/** One text-generation request. Provide `prompt` or `messages`. */
export interface GenerateTextRequest {
  /** Picks the explicit Ollama `think` value. */
  task: LLMTask;
  /** Single user prompt (ignored when `messages` is set). */
  prompt?: string;
  /** Optional system instruction (sent alongside `prompt`). */
  system?: string;
  /** Full conversation; takes precedence over `prompt`. */
  messages?: Message[];
  /** Output-token budget, sent as Ollama `options.num_predict`. */
  maxOutputTokens?: number;
  /** Sampling temperature. */
  temperature?: number;
  /** Cancels the in-flight request. */
  abortSignal?: AbortSignal;
}

/** Structured-output request: the response is validated against `schema`. */
export interface GenerateObjectRequest<T> extends GenerateTextRequest {
  schema: ZodType<T>;
}

/**
 * Structured-output result. `output` is `null` when the model answered but
 * the answer did not parse or validate — never thrown, so callers can retry.
 */
export interface GenerateObjectResult<T> {
  output: T | null;
  /** Why `output` is null (parse or validation detail). */
  error?: string;
}

/** Sender-classification input (Gmail stage-2 fallback). */
export interface SenderClassificationInput {
  email: string;
  displayName?: string;
  headers?: Record<string, string>;
}

export type SenderClassificationLabel =
  | 'personal_contact'
  | 'business_contact'
  | 'automated_service'
  | 'mailing_list';

/** Sender classification; failures resolve to `business_contact` / 0. */
export interface SenderClassificationResult {
  classification: SenderClassificationLabel;
  confidence: number;
}

/** The single generation port. */
export interface GenerationPort {
  generateText(request: GenerateTextRequest): Promise<string>;
  generateObject<T>(
    request: GenerateObjectRequest<T>
  ): Promise<GenerateObjectResult<T>>;
  classifySender(
    input: SenderClassificationInput
  ): Promise<SenderClassificationResult>;
}

/** Options the prompt-level extraction services pass per call. */
export interface TextGenerationRequestOptions {
  max_new_tokens?: number;
  temperature?: number;
  /** `false` requests greedy decoding (sent as temperature 0). */
  do_sample?: boolean;
  /** Append a JSON hint and return the first balanced JSON value. */
  return_json?: boolean;
}

/**
 * Prompt-in / text-out port the extraction services
 * (`kg/transformers/extraction/*`) depend on. Production backs it with an
 * Ollama adapter (one per task); the prompt-eval harness backs it with the
 * bundled `TextGenerationService`, which satisfies it structurally.
 */
export interface TextGenerationPort {
  generateText(
    prompt: string,
    options?: TextGenerationRequestOptions
  ): Promise<ServiceResult<string>>;
}
