// SPDX-License-Identifier: EUPL-1.2
/**
 * Natural Language Query Service (Story 29.3)
 *
 * Accepts natural language questions, translates them into structured KGQueryPlan
 * objects via an LLM, validates with Zod, and executes against the Knowledge Graph.
 *
 * Security model:
 * 1. Input length cap (500 chars) at IPC handler
 * 2. Strict Zod schema with enum allow-lists
 * 3. Defensive re-check in executor
 * 4. Parameterized facade calls — no LLM string in SQL
 * 5. Rate limiting at IPC handler (30/60s)
 */

import { generateText, Output } from 'ai';
import type { LLMProviderRegistry } from '../../ai/LLMProviderRegistry';
import { logger } from '../../../utils/logger';
import {
  KGQueryPlanSchema,
  NL_QUERY_ERRORS,
  type KGQueryPlan,
  type NLQueryResult,
} from './nl-query-types';
import {
  buildSystemPrompt,
  buildUserPrompt,
  buildRetryPrompt,
} from './nl-query-prompts';
import type { NLQueryExecutor } from './NLQueryExecutor';

/** Options for NL query execution */
export interface NLQueryOptions {
  /** The natural language question from the user */
  query: string;
}

/** Result from the NL query service — either success data or typed error */
export interface NLQueryServiceResult {
  success: boolean;
  data?: NLQueryResult;
  error?: string;
  error_code?: string;
}

export class NLQueryService {
  constructor(
    private readonly registry: LLMProviderRegistry,
    private readonly executor: NLQueryExecutor
  ) {}

  /**
   * Process a natural language query end-to-end:
   * 1. Select a model from the registry
   * 2. Generate a query plan via LLM
   * 3. Validate with Zod (retry once on failure)
   * 4. Execute via NLQueryExecutor
   */
  async query(options: NLQueryOptions): Promise<NLQueryServiceResult> {
    const { query } = options;

    // 1. Select best available model for 'query' task
    const modelId = await this.registry.selectModel('query');
    if (!modelId) {
      logger.info('[NLQueryService] No LLM provider available for NL query');
      return {
        success: false,
        error_code: NL_QUERY_ERRORS.NO_PROVIDER,
      };
    }

    // 2. Generate query plan from LLM
    let queryPlan: KGQueryPlan;
    try {
      queryPlan = await this.generateQueryPlan(modelId, query);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.warn('[NLQueryService] Query plan generation failed', {
        error: message,
      });
      return {
        success: false,
        error_code: NL_QUERY_ERRORS.PARSE_ERROR,
        error: message,
      };
    }

    // 3. Execute the validated query plan
    try {
      const result = await this.executor.execute(queryPlan);
      return {
        success: true,
        data: result,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logger.error('[NLQueryService] Query execution failed', {
        error: message,
        queryPlan,
      });

      if (message.includes('timeout') || message.includes('TIMEOUT')) {
        return {
          success: false,
          error_code: NL_QUERY_ERRORS.TIMEOUT,
          error: message,
        };
      }

      return {
        success: false,
        error_code: NL_QUERY_ERRORS.PLAN_INVALID,
        error: message,
      };
    }
  }

  /**
   * Generate and validate a KGQueryPlan from a natural language question.
   * Retries once with a clarified prompt if Zod validation fails.
   */
  private async generateQueryPlan(
    modelId: string,
    question: string
  ): Promise<KGQueryPlan> {
    const model = this.registry.getModel(modelId);
    const systemPrompt = buildSystemPrompt();

    // First attempt
    const firstResult = await generateText({
      model,
      output: Output.object({ schema: KGQueryPlanSchema }),
      system: systemPrompt,
      prompt: buildUserPrompt(question),
    });

    if (firstResult.output) {
      return firstResult.output;
    }

    // First attempt failed Zod validation — retry once with error context
    const validationError = this.extractValidationError(firstResult);
    logger.info('[NLQueryService] First attempt failed validation, retrying', {
      validationError,
    });

    const retryResult = await generateText({
      model,
      output: Output.object({ schema: KGQueryPlanSchema }),
      system: systemPrompt,
      prompt: buildRetryPrompt(question, validationError),
    });

    if (retryResult.output) {
      return retryResult.output;
    }

    // Both attempts failed
    throw new Error(
      `Query plan validation failed after retry: ${this.extractValidationError(retryResult)}`
    );
  }

  /**
   * Extract a human-readable validation error from a generateText result.
   */
  private extractValidationError(result: { output?: unknown }): string {
    if (!result.output) {
      return 'LLM did not return a valid object';
    }
    // If we got here, the output existed but didn't match schema
    const parseResult = KGQueryPlanSchema.safeParse(result.output);
    if (!parseResult.success) {
      return parseResult.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
    }
    return 'Unknown validation error';
  }
}
