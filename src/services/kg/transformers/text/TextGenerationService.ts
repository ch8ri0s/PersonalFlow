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
    return safeExecute(
      async () => {
        const pipeline = await this.pipelineManager.getTextGenerationPipeline();
        const enhancedPrompt = this.enhancePromptForJSON(
          prompt,
          options.return_json
        );

        const messages = [{ role: 'user' as const, content: enhancedPrompt }];

        const output = await pipeline(messages, {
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
        operation: 'generateText',
      }
    );
  }

  private enhancePromptForJSON(prompt: string, returnJson?: boolean): string {
    if (returnJson) {
      return `${prompt}\n\nPlease provide your response in valid JSON format.`;
    }
    return prompt;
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
