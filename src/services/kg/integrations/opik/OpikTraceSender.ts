// SPDX-License-Identifier: EUPL-1.2
/**
 * OpikTraceSender — HTTP transport + retry machinery for Opik traces.
 *
 * Extracted from OpikService to keep the service within the max-lines budget.
 * Owns: payload serialization, the retry loop with exponential backoff +
 * jitter, HTTP/network error classification, and error-response parsing.
 *
 * The sender reads the API key and endpoint lazily via the injected config
 * accessor so OpikService.initialize() can populate credentials after the
 * sender is constructed without re-wiring it.
 */

import { logger } from '../../../../utils/logger';
import type {
  OpikApiError,
  OpikApiTracePayload,
  OpikTrace,
} from './OpikService.types';

/**
 * Lazily-resolved transport configuration. Mirrors the fields OpikService
 * owns; read fresh on each send so credentials set during initialize() apply.
 */
export interface OpikTraceSenderConfig {
  apiKey: string | null;
  endpoint: string;
  projectName: string;
}

type HttpErrorAction =
  | { type: 'throw'; error: Error }
  | { type: 'retry'; delay: number; error?: Error };

type AttemptResult = {
  success: boolean;
  shouldThrow?: boolean;
  error?: Error;
};

export class OpikTraceSender {
  // Retry configuration for API calls
  private readonly MAX_RETRIES = 3;
  private readonly INITIAL_RETRY_DELAY_MS = 1000;
  private readonly MAX_RETRY_DELAY_MS = 10000;

  constructor(private readonly getConfig: () => OpikTraceSenderConfig) {}

  /**
   * Send trace to Opik server via REST API
   * Implements retry logic with exponential backoff for transient failures
   */
  async sendToOpik(trace: OpikTrace): Promise<void> {
    const { apiKey, endpoint } = this.getConfig();
    if (!apiKey || !endpoint) {
      logger.warn('Cannot send trace to Opik: missing API key or endpoint');
      return;
    }

    const payload = this.transformTraceToApiPayload(trace);
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.MAX_RETRIES; attempt++) {
      const result = await this.attemptTraceSend(trace, payload, attempt);
      if (result.success) {
        return;
      }
      if (result.shouldThrow) {
        throw result.error;
      }
      lastError = result.error || null;
    }

    this.throwAfterRetriesExhausted(trace.id, lastError);
  }

  /**
   * Attempt a single trace transmission
   */
  private async attemptTraceSend(
    trace: OpikTrace,
    payload: OpikApiTracePayload,
    attempt: number
  ): Promise<AttemptResult> {
    const { apiKey, endpoint } = this.getConfig();
    const url = `${endpoint}/v1/traces`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        this.logSuccessfulTrace(trace, attempt);
        return { success: true };
      }

      return this.processHttpError(response, attempt);
    } catch (error) {
      return this.processNetworkError(error as Error, attempt);
    }
  }

  /**
   * Process HTTP error and determine action
   */
  private async processHttpError(
    response: Response,
    attempt: number
  ): Promise<AttemptResult> {
    const action = await this.handleHttpError(response, attempt);
    if (action.type === 'throw') {
      return { success: false, shouldThrow: true, error: action.error };
    }
    await this.sleep(action.delay);
    return { success: false, error: action.error };
  }

  /**
   * Process network error and determine action
   */
  private async processNetworkError(
    error: Error,
    attempt: number
  ): Promise<AttemptResult> {
    const result = await this.handleNetworkError(error, attempt);
    if (result.shouldThrow) {
      return { success: false, shouldThrow: true, error };
    }
    return { success: false, error: result.error };
  }

  /**
   * Handle network errors during trace transmission
   */
  private async handleNetworkError(
    error: Error,
    attempt: number
  ): Promise<{ shouldThrow: boolean; shouldContinue: boolean; error: Error }> {
    if (this.isNonRetryableError(error)) {
      return { shouldThrow: true, shouldContinue: false, error };
    }

    if (attempt < this.MAX_RETRIES - 1) {
      const delay = this.calculateBackoffDelay(attempt);
      logger.warn('Failed to send trace to Opik, retrying...', {
        attempt: attempt + 1,
        error: error.message,
        retryAfterMs: delay,
      });
      await this.sleep(delay);
      return { shouldThrow: false, shouldContinue: true, error };
    }

    return { shouldThrow: false, shouldContinue: false, error };
  }

  /**
   * Throw error after all retries exhausted
   */
  private throwAfterRetriesExhausted(
    traceId: string,
    lastError: Error | null
  ): never {
    logger.error('Failed to send trace to Opik after all retries', {
      traceId,
      attempts: this.MAX_RETRIES,
      lastError: lastError?.message,
    });
    throw lastError || new Error('Unknown error sending trace to Opik');
  }

  /**
   * Log successful trace transmission
   */
  private logSuccessfulTrace(trace: OpikTrace, attempt: number): void {
    logger.debug('Successfully sent trace to Opik', {
      traceId: trace.id,
      duration: trace.endTime
        ? trace.endTime.getTime() - trace.startTime.getTime()
        : 0,
      attempt: attempt + 1,
    });
  }

  /**
   * Handle HTTP error responses and determine retry action
   */
  private async handleHttpError(
    response: Response,
    attempt: number
  ): Promise<HttpErrorAction> {
    // Authentication errors - don't retry
    if (response.status === 401 || response.status === 403) {
      const errorData = await this.parseErrorResponse(response);
      return {
        type: 'throw',
        error: new Error(
          `Opik authentication failed: ${errorData.message || 'Unauthorized'}`
        ),
      };
    }

    // Rate limit - use retry-after header if available
    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after');
      const delay = retryAfter
        ? parseInt(retryAfter, 10) * 1000
        : this.calculateBackoffDelay(attempt);
      logger.warn('Opik rate limit exceeded, retrying...', {
        attempt: attempt + 1,
        retryAfterMs: delay,
      });
      return { type: 'retry', delay };
    }

    // Server error - retry with backoff
    if (response.status >= 500 && attempt < this.MAX_RETRIES - 1) {
      const errorData = await this.parseErrorResponse(response);
      const error = new Error(
        `Opik server error: ${errorData.message || response.statusText}`
      );
      const delay = this.calculateBackoffDelay(attempt);
      logger.warn('Opik server error, retrying...', {
        attempt: attempt + 1,
        error: error.message,
        retryAfterMs: delay,
      });
      return { type: 'retry', delay, error };
    }

    // Client error (4xx) or final server error - don't retry
    const errorData = await this.parseErrorResponse(response);
    return {
      type: 'throw',
      error: new Error(
        `Opik API error (${response.status}): ${errorData.message || response.statusText}`
      ),
    };
  }

  /**
   * Check if an error is non-retryable
   */
  private isNonRetryableError(error: Error): boolean {
    return (
      error instanceof TypeError || error.message.includes('authentication')
    );
  }

  /**
   * Transform internal OpikTrace to Opik API payload format
   */
  private transformTraceToApiPayload(trace: OpikTrace): OpikApiTracePayload {
    const { projectName } = this.getConfig();
    return {
      id: trace.id,
      project_name: projectName,
      name: trace.name,
      start_time: trace.startTime.toISOString(),
      end_time: trace.endTime?.toISOString(),
      input: trace.input,
      output: trace.output,
      metadata: trace.metadata,
      tags: trace.tags,
      error_info: trace.error,
    };
  }

  /**
   * Parse error response from Opik API
   */
  private async parseErrorResponse(response: Response): Promise<OpikApiError> {
    try {
      const data = await response.json();
      return {
        error: data.error || 'Unknown error',
        message: data.message || data.error || response.statusText,
        status: response.status,
      };
    } catch {
      return {
        error: 'Failed to parse error response',
        message: response.statusText,
        status: response.status,
      };
    }
  }

  /**
   * Calculate exponential backoff delay with jitter
   */
  private calculateBackoffDelay(attempt: number): number {
    const exponentialDelay = Math.min(
      this.INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt),
      this.MAX_RETRY_DELAY_MS
    );
    // Add jitter (±25%) to avoid thundering herd
    const jitter = exponentialDelay * 0.25 * (Math.random() * 2 - 1);
    return Math.floor(exponentialDelay + jitter);
  }

  /**
   * Sleep for specified milliseconds
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
