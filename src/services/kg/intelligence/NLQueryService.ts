// SPDX-License-Identifier: EUPL-1.2
/**
 * Natural Language Query Service (Story 29.3)
 *
 * Accepts natural language questions, translates them into structured KGQueryPlan
 * objects via an LLM, validates with Zod, and executes against the Knowledge Graph.
 *
 * Order (Story 91.5): budget refusal → phone/email lookup (no model, every
 * local AI state) → local AI status gate → plan through the port.
 *
 * Security model:
 * 1. Input length cap at IPC (palette 500, chat 2000 chars; `shared/nlQueryLimits`)
 *    plus the `num_ctx` budget here; the question is never cut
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
  questionFitsContext,
  NL_QUERY_MAX_OUTPUT_TOKENS,
} from './nl-query-prompts';
import { findLookupTerm } from './nl-query-lookup';
import type { NLQueryExecutor } from './NLQueryExecutor';

/**
 * Local AI readiness gate (Story 91.5): `true` only when the one status read
 * says `ready`. Production adapts `AIProviderManager.getLocalAIStatus()`.
 */
export interface NLQueryReadiness {
  isGenerationReady(): Promise<boolean>;
}

/** The one local AI status read (`AIProviderManager.getLocalAIStatus`). */
export interface LocalAIStatusReader {
  getLocalAIStatus(): Promise<{ state: string }>;
}

/**
 * Readiness over the local AI status reader; `undefined` when no reader is
 * wired (the service then calls the port as before).
 */
export function readinessFromLocalAIStatus(
  reader: LocalAIStatusReader | null | undefined
): NLQueryReadiness | undefined {
  if (!reader) return undefined;
  return {
    isGenerationReady: async () =>
      (await reader.getLocalAIStatus()).state === 'ready',
  };
}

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
    private readonly executor: NLQueryExecutor,
    /** Absent (tests, old wiring): the port is called as before. */
    private readonly readiness?: NLQueryReadiness
  ) {}

  /**
   * Process a natural language query end-to-end:
   * a. Refuse a question too long for `num_ctx` (`TOO_LONG`, never cut)
   * b. Answer a phone/email lookup with the contacts matcher (no model)
   * c. Local AI not `ready` → `NO_PROVIDER` without calling the port
   * 1. Generate a query plan through the generation port (Ollama, `think: false`)
   * 2. Validate with Zod (retry once on failure)
   * 3. Execute via NLQueryExecutor
   *
   * An unreachable Ollama is `NO_PROVIDER`, never a parse error.
   */
  async query(options: NLQueryOptions): Promise<NLQueryServiceResult> {
    const { query } = options;

    if (!questionFitsContext(query)) {
      logger.info('[NLQueryService] Question exceeds the context budget', {
        length: query.length,
      });
      return { success: false, error_code: NL_QUERY_ERRORS.TOO_LONG };
    }

    const lookupTerm = findLookupTerm(query);
    if (lookupTerm !== null) {
      return this.runExecution(() => this.executor.executeLookup(lookupTerm));
    }

    if (!(await this.isGenerationReady())) {
      logger.info('[NLQueryService] Local AI not ready for NL query');
      return { success: false, error_code: NL_QUERY_ERRORS.NO_PROVIDER };
    }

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
    return this.runExecution(() => this.executor.execute(queryPlan), queryPlan);
  }

  /** A status read that throws counts as not ready; no gate → ready. */
  private async isGenerationReady(): Promise<boolean> {
    if (!this.readiness) return true;
    try {
      return await this.readiness.isGenerationReady();
    } catch (error) {
      logger.debug('[NLQueryService] Local AI status read failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /** Run an execution and map its failure to TIMEOUT / PLAN_INVALID. */
  private async runExecution(
    run: () => Promise<NLQueryResult>,
    queryPlan?: KGQueryPlan
  ): Promise<NLQueryServiceResult> {
    try {
      const result = await run();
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
      maxOutputTokens: NL_QUERY_MAX_OUTPUT_TOKENS,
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
      maxOutputTokens: NL_QUERY_MAX_OUTPUT_TOKENS,
    });
    if (retry.output) {
      return retry.output;
    }

    throw new Error(
      `Query plan validation failed after retry: ${retry.error ?? 'LLM did not return a valid object'}`
    );
  }
}
