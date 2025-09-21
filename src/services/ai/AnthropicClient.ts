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
      // Test with a minimal request
      const response = await fetch(`${this.baseUrl}/messages`, {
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
      });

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

    const result = await withApiErrorHandling(
      async () => {
        const startTime = Date.now();

        const response = await fetch(`${this.baseUrl}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': this.apiKey!,
            'anthropic-version': this.anthropicVersion,
          },
          body: JSON.stringify({
            model: this.model,
            messages: [{ role: 'user', content: prompt }],
            max_tokens: options?.maxTokens ?? 1000,
            temperature: options?.temperature ?? 0.7,
            top_p: options?.topP,
          }),
        });

        const data = (await response.json()) as AnthropicResponse;

        if (!response.ok) {
          this.handleAPIError(response.status, data);
        }

        const latencyMs = Date.now() - startTime;
        const tokenUsage = this.extractTokenUsage(data, prompt);
        const cost = this.calculateCost(tokenUsage);

        return {
          response: data.content[0].text,
          metadata: {
            model: this.model,
            provider: AIProvider.ANTHROPIC,
            latencyMs,
            tokenUsage,
            cost,
          },
        } as AIResponse;
      },
      createErrorContext('generate text with Anthropic', 'AnthropicClient', {
        model: this.model,
        promptLength: prompt.length,
        options,
      }),
      'Anthropic API'
    );

    if (!result.success) {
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