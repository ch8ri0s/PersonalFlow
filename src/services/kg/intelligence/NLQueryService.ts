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

import type { GenerationPort } from '../../ai/GenerationPort';
import { AIModeProviderUnavailableError } from '../../ai/types';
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
    private readonly port: GenerationPort,
    private readonly executor: NLQueryExecutor
  ) {}

  /**
   * Process a natural language query end-to-end:
   * 1. Generate a query plan through the generation port (Ollama, `think: false`)
   * 2. Validate with Zod (retry once on failure)
   * 3. Execute via NLQueryExecutor
   *
   * An unreachable Ollama is `NO_PROVIDER`, never a parse error.
   */
  async query(options: NLQueryOptions): Promise<NLQueryServiceResult> {
    const { query } = options;

    // 1-2. Generate and validate a query plan
    let queryPlan: KGQueryPlan;
    try {
      queryPlan = await this.generateQueryPlan(query);
    } catch (error) {
      if (error instanceof AIModeProviderUnavailableError) {
        logger.info('[NLQueryService] No LLM provider available for NL query', {
          reason: error.reason,
        });
        return {
          success: false,
          error_code: NL_QUERY_ERRORS.NO_PROVIDER,
        };
      }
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
   * Retries once with a clarified prompt if the structured output does not
   * validate.
   */
  private async generateQueryPlan(question: string): Promise<KGQueryPlan> {
    const systemPrompt = buildSystemPrompt();

    const first = await this.port.generateObject({
      task: 'query',
      schema: KGQueryPlanSchema,
      system: systemPrompt,
      prompt: buildUserPrompt(question),
    });
    if (first.output) {
      return first.output;
    }

    // First attempt failed validation — retry once with error context
    const validationError = first.error ?? 'LLM did not return a valid object';
    logger.info('[NLQueryService] First attempt failed validation, retrying', {
      validationError,
    });

    const retry = await this.port.generateObject({
      task: 'query',
      schema: KGQueryPlanSchema,
      system: systemPrompt,
      prompt: buildRetryPrompt(question, validationError),
    });
    if (retry.output) {
      return retry.output;
    }

    throw new Error(
      `Query plan validation failed after retry: ${retry.error ?? 'LLM did not return a valid object'}`
    );
  }
}
