/**
 * OpenAI Client Module
 *
 * Handles OpenAI-specific API implementation and communication
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withApiErrorHandling,
  createErrorContext,
} from '../../utils/errorHandling';
import { ErrorMigrationHelpers } from '../../utils/modernErrorHandling';
import {
  AIProvider,
  AIProviderClient,
  AIGenerationOptions,
  AIResponse,
  OpenAIResponse,
  TokenUsage,
  AIError,
  AIErrorType,
  DEFAULT_COST_CONFIG,
} from './types';
import { getAuditLogger } from './AIAuditLogger';
import { sanitizeHeaders, sanitizeUrl, createSafeErrorMessage } from './utils/secureLogger';
import { validateTimeout, validateMaxTokens, validateTemperature, validatePromptLength } from './utils/requestValidation';

/**
 * Create a fetch request with timeout and secure logging
 */
async function fetchWithTimeout(url: string, options: RequestInit, timeout = 30000): Promise<Response> {
  // Validate and sanitize timeout
  const validatedTimeout = validateTimeout(timeout);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), validatedTimeout);

  // Log sanitized request for debugging (without exposing sensitive data)
  logger.debug('Making API request', {
    url: sanitizeUrl(url),
    method: options.method,
    headers: sanitizeHeaders(options.headers as Record<string, any>),
    timeout: validatedTimeout,
  });

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } catch (error: any) {
    if (error.name === 'AbortError') {
      throw new Error(`Request timeout after ${validatedTimeout}ms`);
    }
    // Log sanitized error
    logger.error('API request failed', {
      error: createSafeErrorMessage(error, 'fetchWithTimeout'),
      url: sanitizeUrl(url),
    });
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * OpenAI API client implementation
 */
export class OpenAIClient implements AIProviderClient {
  private apiKey: string | null;
  private model: string;
  private baseUrl = 'https://api.openai.com/v1';

  constructor(apiKey: string | null, model: string = 'gpt-4') {
    this.apiKey = apiKey;
    this.model = model;
  }

  /**
   * Update API key
   */
  updateApiKey(apiKey: string | null): void {
    this.apiKey = apiKey;
  }

  /**
   * Update model
   */
  updateModel(model: string): void {
    this.model = model;
  }

  /**
   * Get provider type
   */
  getProvider(): AIProvider {
    return AIProvider.OPENAI;
  }

  /**
   * Get model name
   */
  getModelName(): string {
    return this.model;
  }

  /**
   * Validate configuration
   */
  async validateConfiguration(): Promise<boolean> {
    if (!this.apiKey) {
      logger.warn('[OpenAIClient] No API key configured');
      return false;
    }

    try {
      // Test with a minimal request
      const response = await fetch(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
        },
      });

      if (!response.ok) {
        logger.error('[OpenAIClient] Configuration validation failed', {
          status: response.status,
          statusText: response.statusText,
        });
        return false;
      }

      logger.info('[OpenAIClient] Configuration validated successfully');
      return true;
    } catch (error) {
      logger.error('[OpenAIClient] Configuration validation error', { error });
      return false;
    }
  }

  /**
   * Generate text using OpenAI API
   */
  async generate(
    prompt: string,
    options?: AIGenerationOptions
  ): Promise<ServiceResult<AIResponse>> {
    if (!this.apiKey) {
      const keyCheck = ErrorMigrationHelpers.validateCondition(
        false,
        'OpenAI API key not configured',
        { service: 'OpenAIClient', operation: 'generate' }
      );
      if (keyCheck && 'error' in keyCheck) {
        return ServiceResultBuilder.error(keyCheck.error!);
      }
    }

    // Validate prompt length
    const promptValidation = validatePromptLength(prompt);
    if (!promptValidation.valid) {
      return ServiceResultBuilder.error(promptValidation.error!);
    }

    const auditLogger = getAuditLogger();
    const startTime = Date.now();

    const result = await withApiErrorHandling(
      async () => {
        // Validate and sanitize all parameters
        const validatedTimeout = validateTimeout(options?.timeout);
        const validatedMaxTokens = validateMaxTokens(options?.maxTokens);
        const validatedTemperature = validateTemperature(options?.temperature);

        const response = await fetchWithTimeout(
          `${this.baseUrl}/chat/completions`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${this.apiKey}`,
            },
            body: JSON.stringify({
              model: this.model,
              messages: [
                { role: 'system', content: 'You are a helpful assistant.' },
                { role: 'user', content: prompt },
              ],
              temperature: validatedTemperature,
              max_tokens: validatedMaxTokens,
              top_p: options?.topP,
            }),
          },
          validatedTimeout
        );

        const data = (await response.json()) as OpenAIResponse;

        if (!response.ok) {
          this.handleAPIError(response.status, data);
        }

        const latencyMs = Date.now() - startTime;
        const tokenUsage = this.extractTokenUsage(data);
        const cost = this.calculateCost(tokenUsage);

        const aiResponse: AIResponse = {
          response: data.choices[0].message.content,
          metadata: {
            model: this.model,
            provider: AIProvider.OPENAI,
            latencyMs,
            tokenUsage,
            cost,
          },
        };

        // Audit log successful call
        await auditLogger.logAPICall(AIProvider.OPENAI, 'generate', {
          model: this.model,
          promptLength: prompt.length,
          success: true,
          response: aiResponse,
          metadata: options?.metadata,
          startTime,
        });

        return aiResponse;
      },
      createErrorContext('generate text with OpenAI', 'OpenAIClient', {
        model: this.model,
        promptLength: prompt.length,
        options,
      }),
      'OpenAI API'
    );

    if (!result.success) {
      // Audit log failed call
      await auditLogger.logAPICall(AIProvider.OPENAI, 'generate', {
        model: this.model,
        promptLength: prompt.length,
        success: false,
        error: result.error || 'Failed to generate text with OpenAI',
        metadata: options?.metadata,
        startTime,
      });

      const errorResult = ErrorMigrationHelpers.validateCondition(
        result.success,
        result.error || 'Failed to generate text with OpenAI',
        { service: 'OpenAIClient', operation: 'generate' }
      );
      if (errorResult && 'error' in errorResult) {
        return ServiceResultBuilder.error(errorResult.error!);
      }
    }

    return ServiceResultBuilder.success(result.data!);
  }

  /**
   * Handle API errors
   */
  private handleAPIError(status: number, data: OpenAIResponse): void {
    let errorType = AIErrorType.PROVIDER_ERROR;
    let message = data.error?.message || 'OpenAI API error';

    switch (status) {
      case 401:
        errorType = AIErrorType.INVALID_KEY;
        message = 'Invalid OpenAI API key';
        break;
      case 429:
        errorType = AIErrorType.RATE_LIMIT;
        message = 'OpenAI rate limit exceeded';
        break;
      case 500:
      case 502:
      case 503:
        errorType = AIErrorType.PROVIDER_ERROR;
        message = 'OpenAI service error';
        break;
      default:
        break;
    }

    throw new AIError(message, errorType, AIProvider.OPENAI, {
      status,
      error: data.error,
    });
  }

  /**
   * Extract token usage from response
   */
  private extractTokenUsage(data: OpenAIResponse): TokenUsage {
    if (data.usage) {
      return {
        input: data.usage.prompt_tokens,
        output: data.usage.completion_tokens,
        total: data.usage.total_tokens,
      };
    }

    // Estimate if not provided
    const inputEstimate = Math.ceil(data.choices[0].message.content.length / 4);
    const outputEstimate = Math.ceil(data.choices[0].message.content.length / 4);

    return {
      input: inputEstimate,
      output: outputEstimate,
      total: inputEstimate + outputEstimate,
    };
  }

  /**
   * Calculate cost based on token usage
   */
  private calculateCost(tokenUsage: TokenUsage): number {
    const isGPT4 = this.model.includes('gpt-4');
    const costs = isGPT4
      ? DEFAULT_COST_CONFIG.openai.gpt4
      : DEFAULT_COST_CONFIG.openai.gpt35;

    const inputCost = (tokenUsage.input / 1000) * costs.input;
    const outputCost = (tokenUsage.output / 1000) * costs.output;

    return inputCost + outputCost;
  }

  /**
   * Create a streaming response (future enhancement)
   */
  async *generateStream(
    prompt: string,
    options?: AIGenerationOptions
  ): AsyncGenerator<string, void, unknown> {
    // Placeholder for streaming implementation
    const result = await this.generate(prompt, options);
    if (result.success && result.data) {
      yield result.data.response;
    }
  }
}