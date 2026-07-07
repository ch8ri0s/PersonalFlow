// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat-formatted text generation against the configured Gemma instruct
 * model. Wraps prompts in the role-tagged message envelope the model
 * expects (`{role: 'user', content: ...}`) and applies sampling defaults
 * tuned for Gemma-3-1B-IT.
 *
 * When `return_json` is set, the response is run through a forgiving
 * regex extractor that pulls out the first balanced `[...]` or `{...}`
 * block — leaves the raw text untouched on parse failure so callers can
 * still log it.
 */
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import type { Message } from '../../../ai/types';
import { extractAssistantReply } from '../../../ai/helpers/TransformersHelpers';
import { extractFirstJsonValue } from '../helpers/jsonExtractor';
import type { TextGenerationOptions } from '../TransformersFacade.types';
import type { TransformersPipelineManager } from '../pipeline/TransformersPipelineManager';

const SERVICE_NAME = 'TransformersService';

export class TextGenerationService {
  constructor(private readonly pipelineManager: TransformersPipelineManager) {}

  async generateText(
    prompt: string,
    options: TextGenerationOptions = {}
  ): Promise<ServiceResult<string>> {
    // Single-message envelope over the shared chat path — behavior-identical
    // to the original implementation (the JSON hint lands on the same, only,
    // user turn).
    return this.runChatGeneration(
      [{ role: 'user', content: prompt }],
      options,
      'generateText'
    );
  }

  /**
   * Multi-message chat generation (Story 51.2, AC1/AC2). Passes the full
   * role array to the pipeline — the Gemma-3 chat template accepts a leading
   * `system` message and folds its content into the first user turn (the
   * text SURVIVES verbatim; verified against the model's tokenizer_config
   * chat_template), then enforces strict user/assistant alternation. We do
   * NOT pre-flatten roles here.
   */
  async generateChat(
    messages: Message[],
    options: TextGenerationOptions = {}
  ): Promise<ServiceResult<string>> {
    return this.runChatGeneration(messages, options, 'generateChat');
  }

  private async runChatGeneration(
    messages: Message[],
    options: TextGenerationOptions,
    operation: 'generateText' | 'generateChat'
  ): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => {
        // The HF pipeline's behavior on an empty messages array is
        // undefined — fail typed before touching the model.
        if (messages.length === 0) {
          throw new Error(`${operation} requires at least one message`);
        }
        const pipeline = await this.pipelineManager.getTextGenerationPipeline();
        const enhancedMessages = this.enhanceMessagesForJSON(
          messages,
          options.return_json
        );

        const output = await pipeline(enhancedMessages, {
          max_new_tokens: options.max_new_tokens || 200,
          temperature: options.temperature || 0.3,
          do_sample: options.do_sample !== false,
          top_p: options.top_p || 0.95,
          repetition_penalty: 1.1,
          return_full_text: false,
        });

        const rawText = extractAssistantReply(output);

        if (options.return_json) {
          return await this.extractAndValidateJSON(rawText);
        }

        return rawText;
      },
      {
        service: SERVICE_NAME,
        operation,
      }
    );
  }

  /**
   * Appends the JSON instruction to the LAST message (clone — never mutates
   * the caller's array). For the single-message generateText path this is
   * exactly the legacy `enhancePromptForJSON` behavior.
   */
  private enhanceMessagesForJSON(
    messages: Message[],
    returnJson?: boolean
  ): Message[] {
    if (!returnJson || messages.length === 0) {
      return messages;
    }
    const enhanced = messages.map((m) => ({ ...m }));
    const last = enhanced[enhanced.length - 1];
    last.content = `${last.content}\n\nPlease provide your response in valid JSON format.`;
    return enhanced;
  }

  /**
   * Pull a balanced JSON value out of an LLM response and validate it parses.
   *
   * Uses a single-pass balanced-bracket scanner instead of `/(\[.*\]|\{.*\})/s`
   * to avoid the regex's O(n²) backtracking on malformed inputs (CWE-1333).
   * Behavior is preserved for clean inputs (returns the JSON value); for
   * inputs with multiple JSON-like spans this returns the FIRST balanced
   * one, which is a strict improvement — the original greedy regex would
   * span across them and fail downstream `JSON.parse` in callers.
   */
  private async extractAndValidateJSON(text: string): Promise<string> {
    try {
      const jsonValue = extractFirstJsonValue(text);
      if (jsonValue) {
        JSON.parse(jsonValue);
        return jsonValue;
      }
    } catch (error) {
      const logger = (await import('../../../../utils/logger')).logger;
      logger.warn('Failed to parse JSON from LLM output:', error as Error);
    }
    return text;
  }
}
