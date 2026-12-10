// SPDX-License-Identifier: EUPL-1.2
/**
 * Ollama-backed `TextGenerationPort` (Story 91.1).
 *
 * The prompt-level extraction services (entity extraction, sender
 * classification, dedup analysis) keep their prompts, validation and retry
 * logic; this adapter only swaps the backend from the bundled Gemma pipeline
 * to Ollama through the port. One adapter per task, so each request carries
 * that task's explicit `think` value.
 *
 * Mirrored from `TextGenerationService`: only the `return_json` JSON hint and
 * the first-balanced-JSON extraction (falling back to the raw text). Its
 * defaults (200 tokens / temperature 0.3) are NOT copied: callers pass their
 * own `max_new_tokens` / `temperature`. Generation failures — including an unreachable Ollama — become a
 * failed `ServiceResult`, which the services already treat as "fall back".
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { extractFirstJsonValue } from '../../kg/transformers/helpers/jsonExtractor';
import type { LLMTask } from '../llm-types';
import type {
  GenerateTextRequest,
  TextGenerationPort,
  TextGenerationRequestOptions,
} from '../GenerationPort';

/** Appended to every `return_json` prompt; prompt budgets reserve its bytes (Story 91.7). */
export const JSON_HINT =
  '\n\nPlease provide your response in valid JSON format.';

/** The slice of the port the adapter needs. */
export interface TextGenerator {
  generateText(request: GenerateTextRequest): Promise<string>;
}

function pickJson(text: string): string {
  const candidate = extractFirstJsonValue(text);
  if (!candidate) return text;
  try {
    JSON.parse(candidate);
    return candidate;
  } catch {
    return text;
  }
}

export function createOllamaTextGeneration(
  generator: TextGenerator,
  task: LLMTask
): TextGenerationPort {
  return {
    async generateText(
      prompt: string,
      options: TextGenerationRequestOptions = {}
    ): Promise<ServiceResult<string>> {
      try {
        const text = await generator.generateText({
          task,
          prompt: options.return_json ? `${prompt}${JSON_HINT}` : prompt,
          maxOutputTokens: options.max_new_tokens,
          temperature: options.do_sample === false ? 0 : options.temperature,
        });
        return {
          success: true,
          data: options.return_json ? pickJson(text) : text,
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
  };
}
