/**
 * Anthropic Client Module
 *
 * Handles Anthropic Claude API implementation and communication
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
  AnthropicResponse,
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
 * Anthropic API client implementation
 */
export class AnthropicClient implements AIProviderClient {
  private apiKey: string | null;
  private model: string;
  private baseUrl = 'https://api.anthropic.com/v1';
  private anthropicVersion = '2023-06-01';

  constructor(apiKey: string | null, model: string = 'claude-3-haiku-20240307') {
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
    return AIProvider.ANTHROPIC;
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
      logger.warn('[AnthropicClient] No API key configured');
      return false;
    }

    try {
      // Test with a minimal request (5 second timeout for validation)
      const response = await fetchWithTimeout(
        `${this.baseUrl}/messages`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': this.apiKey,
            'anthropic-version': this.anthropicVersion,
          },
          body: JSON.stringify({
            model: this.model,
            messages: [{ role: 'user', content: 'Hi' }],
            max_tokens: 1,
          }),
        },
        5000
      );

      // Even a 401 means the API is reachable
      if (response.status === 401) {
        logger.error('[AnthropicClient] Invalid API key');
        return false;
      }

      if (response.ok) {
        logger.info('[AnthropicClient] Configuration validated successfully');
        return true;
      }

      logger.error('[AnthropicClient] Configuration validation failed', {
        status: response.status,
        statusText: response.statusText,
      });
      return false;
    } catch (error) {
      logger.error('[AnthropicClient] Configuration validation error', { error });
      return false;
    }
  }

  /**
   * Generate text using Anthropic API
   */
  async generate(
    prompt: string,
    options?: AIGenerationOptions
  ): Promise<ServiceResult<AIResponse>> {
    if (!this.apiKey) {
      const keyCheck = ErrorMigrationHelpers.validateCondition(
        false,
        'Anthropic API key not configured',
        { service: 'AnthropicClient', operation: 'generate' }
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
          `${this.baseUrl}/messages`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': this.apiKey!,
              'anthropic-version': this.anthropicVersion,
            },
            body: JSON.stringify({
              model: this.model,
              messages: [{ role: 'user', content: prompt }],
              max_tokens: validatedMaxTokens,
              temperature: validatedTemperature,
              top_p: options?.topP,
            }),
          },
          validatedTimeout
        );

        const data = (await response.json()) as AnthropicResponse;

        if (!response.ok) {
          this.handleAPIError(response.status, data);
        }

        const latencyMs = Date.now() - startTime;
        const tokenUsage = this.extractTokenUsage(data, prompt);
        const cost = this.calculateCost(tokenUsage);

        const aiResponse: AIResponse = {
          response: data.content[0].text,
          metadata: {
            model: this.model,
            provider: AIProvider.ANTHROPIC,
            latencyMs,
            tokenUsage,
            cost,
          },
        };

        // Audit log successful call
        await auditLogger.logAPICall(AIProvider.ANTHROPIC, 'generate', {
          model: this.model,
          promptLength: prompt.length,
          success: true,
          response: aiResponse,
          metadata: options?.metadata,
          startTime,
        });

        return aiResponse;
      },
      createErrorContext('generate text with Anthropic', 'AnthropicClient', {
        model: this.model,
        promptLength: prompt.length,
        options,
      }),
      'Anthropic API'
    );

    if (!result.success) {
      // Audit log failed call
      await auditLogger.logAPICall(AIProvider.ANTHROPIC, 'generate', {
        model: this.model,
        promptLength: prompt.length,
        success: false,
        error: result.error || 'Failed to generate text with Anthropic',
        metadata: options?.metadata,
        startTime,
      });

      const errorResult = ErrorMigrationHelpers.validateCondition(
        result.success,
        result.error || 'Failed to generate text with Anthropic',
        { service: 'AnthropicClient', operation: 'generate' }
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
  private handleAPIError(status: number, data: AnthropicResponse): void {
    let errorType = AIErrorType.PROVIDER_ERROR;
    let message = data.error?.message || 'Anthropic API error';

    switch (status) {
      case 401:
        errorType = AIErrorType.INVALID_KEY;
        message = 'Invalid Anthropic API key';
        break;
      case 429:
        errorType = AIErrorType.RATE_LIMIT;
        message = 'Anthropic rate limit exceeded';
        break;
      case 500:
      case 502:
      case 503:
        errorType = AIErrorType.PROVIDER_ERROR;
        message = 'Anthropic service error';
        break;
      case 408:
        errorType = AIErrorType.TIMEOUT;
        message = 'Anthropic request timeout';
        break;
      default:
        break;
    }

    throw new AIError(message, errorType, AIProvider.ANTHROPIC, {
      status,
      error: data.error,
    });
  }

  /**
   * Extract token usage from response
   */
  private extractTokenUsage(data: AnthropicResponse, prompt: string): TokenUsage {
    if (data.usage) {
      return {
        input: data.usage.input_tokens,
        output: data.usage.output_tokens,
        total: data.usage.input_tokens + data.usage.output_tokens,
      };
    }

    // Estimate if not provided (roughly 1 token per 4 characters)
    const inputEstimate = Math.ceil(prompt.length / 4);
    const outputEstimate = Math.ceil(data.content[0].text.length / 4);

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
    const isHaiku = this.model.includes('haiku');
    const costs = isHaiku
      ? DEFAULT_COST_CONFIG.anthropic.haiku
      : DEFAULT_COST_CONFIG.anthropic.claude3;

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
    // Note: Anthropic supports streaming, but for now we'll use non-streaming
    const result = await this.generate(prompt, options);
    if (result.success && result.data) {
      yield result.data.response;
    }
  }
}