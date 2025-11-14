/**
 * Comprehensive unit tests for AIErrorHandling
 * 
 * Tests all AI error handling patterns including error classification,
 * retry logic, fallback mechanisms, and error transformation.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  classifyAIError,
  handleAIError,
  createAIErrorResponse,
  shouldRetryAIOperation,
  getRetryDelay,
  transformAIError,
  sanitizeAIError,
  logAIError,
  createFallbackResponse,
  isRecoverableAIError,
  type AIErrorCategory,
  type AIErrorContext,
  type AIErrorResponse,
  type RetryConfig,
} from '../../../../src/electron/handlers/utils/AIErrorHandling';

// Mock dependencies
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../../../../src/utils/modernErrorHandling', () => ({
  ErrorMigrationHelpers: {
    createErrorResult: vi.fn(),
    sanitizeErrorForLogging: vi.fn(),
  },
}));

import { logger } from '../../../../src/utils/logger';
import { ErrorMigrationHelpers } from '../../../../src/utils/modernErrorHandling';

describe('AIErrorHandling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    
    // Default mock implementations
    vi.mocked(ErrorMigrationHelpers.createErrorResult).mockImplementation((error, code, context) => ({
      success: false,
      error: typeof error === 'string' ? error : error.message,
      code,
      context,
    }));
    
    vi.mocked(ErrorMigrationHelpers.sanitizeErrorForLogging).mockImplementation((error) => 
      `[SANITIZED: ${typeof error === 'string' ? error : error.message}]`
    );
  });

  describe('classifyAIError', () => {
    it('should classify rate limit errors', () => {
      const rateLimitErrors = [
        new Error('Rate limit exceeded'),
        new Error('Too many requests'),
        new Error('API quota exceeded'),
        { message: 'Rate limit', status: 429 },
        { message: 'Too many API calls', code: 'rate_limit_exceeded' },
      ];

      rateLimitErrors.forEach(error => {
        const category = classifyAIError(error);
        expect(category).toBe('rate_limit');
      });
    });

    it('should classify authentication errors', () => {
      const authErrors = [
        new Error('Invalid API key'),
        new Error('Authentication failed'),
        new Error('Unauthorized access'),
        { message: 'API key invalid', status: 401 },
        { message: 'Token expired', code: 'invalid_api_key' },
      ];

      authErrors.forEach(error => {
        const category = classifyAIError(error);
        expect(category).toBe('authentication');
      });
    });

    it('should classify network errors', () => {
      const networkErrors = [
        new Error('Network error'),
        new Error('Connection timeout'),
        new Error('ECONNREFUSED'),
        new Error('Request timeout'),
        { message: 'Network unreachable', code: 'ENOTFOUND' },
        { message: 'Connection failed', status: 0 },
      ];

      networkErrors.forEach(error => {
        const category = classifyAIError(error);
        expect(category).toBe('network');
      });
    });

    it('should classify validation errors', () => {
      const validationErrors = [
        new Error('Invalid input'),
        new Error('Validation failed'),
        new Error('Parameter missing'),
        { message: 'Invalid prompt', status: 400 },
        { message: 'Bad request format', code: 'validation_error' },
      ];

      validationErrors.forEach(error => {
        const category = classifyAIError(error);
        expect(category).toBe('validation');
      });
    });

    it('should classify quota errors', () => {
      const quotaErrors = [
        new Error('Quota exceeded'),
        new Error('Usage limit reached'),
        new Error('Billing limit exceeded'),
        { message: 'Monthly quota exceeded', status: 402 },
        { message: 'Credit limit reached', code: 'insufficient_quota' },
      ];

      quotaErrors.forEach(error => {
        const category = classifyAIError(error);
        expect(category).toBe('quota');
      });
    });

    it('should classify content policy errors', () => {
      const contentPolicyErrors = [
        new Error('Content policy violation'),
        new Error('Inappropriate content'),
        new Error('Content filtered'),
        { message: 'Policy violation detected', status: 400 },
        { message: 'Content moderation triggered', code: 'content_filter' },
      ];

      contentPolicyErrors.forEach(error => {
        const category = classifyAIError(error);
        expect(category).toBe('content_policy');
      });
    });

    it('should classify server errors', () => {
      const serverErrors = [
        new Error('Internal server error'),
        new Error('Service unavailable'),
        new Error('Bad gateway'),
        { message: 'Server error', status: 500 },
        { message: 'Service down', status: 503 },
        { message: 'Gateway timeout', status: 504 },
      ];

      serverErrors.forEach(error => {
        const category = classifyAIError(error);
        expect(category).toBe('server');
      });
    });

    it('should classify unknown errors', () => {
      const unknownErrors = [
        new Error('Something went wrong'),
        new Error('Unexpected error'),
        { message: 'Unknown issue' },
        'string error',
        null,
        undefined,
      ];

      unknownErrors.forEach(error => {
        const category = classifyAIError(error);
        expect(category).toBe('unknown');
      });
    });

    it('should handle errors with multiple indicators', () => {
      const complexError = {
        message: 'Rate limit exceeded due to authentication issues',
        status: 429,
        code: 'rate_limit_exceeded',
      };

      const category = classifyAIError(complexError);
      // Should prioritize status code over message content
      expect(category).toBe('rate_limit');
    });
  });

  describe('shouldRetryAIOperation', () => {
    it('should retry rate limit errors by default', () => {
      const shouldRetry = shouldRetryAIOperation('rate_limit', 0);
      expect(shouldRetry).toBe(true);
    });

    it('should retry network errors by default', () => {
      const shouldRetry = shouldRetryAIOperation('network', 1);
      expect(shouldRetry).toBe(true);
    });

    it('should retry server errors by default', () => {
      const shouldRetry = shouldRetryAIOperation('server', 2);
      expect(shouldRetry).toBe(true);
    });

    it('should not retry authentication errors', () => {
      const shouldRetry = shouldRetryAIOperation('authentication', 0);
      expect(shouldRetry).toBe(false);
    });

    it('should not retry validation errors', () => {
      const shouldRetry = shouldRetryAIOperation('validation', 0);
      expect(shouldRetry).toBe(false);
    });

    it('should not retry quota errors', () => {
      const shouldRetry = shouldRetryAIOperation('quota', 0);
      expect(shouldRetry).toBe(false);
    });

    it('should not retry content policy errors', () => {
      const shouldRetry = shouldRetryAIOperation('content_policy', 0);
      expect(shouldRetry).toBe(false);
    });

    it('should respect max retry attempts', () => {
      const shouldRetry1 = shouldRetryAIOperation('rate_limit', 2); // Under max (3)
      const shouldRetry2 = shouldRetryAIOperation('rate_limit', 3); // At max (3)
      const shouldRetry3 = shouldRetryAIOperation('rate_limit', 4); // Over max (3)

      expect(shouldRetry1).toBe(true);
      expect(shouldRetry2).toBe(false);
      expect(shouldRetry3).toBe(false);
    });

    it('should use custom retry configuration', () => {
      const config: RetryConfig = {
        maxRetries: 5,
        retryableCategories: ['network', 'quota'], // Custom: include quota
        nonRetryableCategories: ['rate_limit'], // Custom: exclude rate_limit
      };

      expect(shouldRetryAIOperation('network', 4, config)).toBe(true);
      expect(shouldRetryAIOperation('quota', 3, config)).toBe(true);
      expect(shouldRetryAIOperation('rate_limit', 1, config)).toBe(false);
      expect(shouldRetryAIOperation('network', 6, config)).toBe(false); // Over max
    });

    it('should handle unknown categories conservatively', () => {
      const shouldRetry = shouldRetryAIOperation('unknown', 1);
      expect(shouldRetry).toBe(false); // Default conservative approach
    });
  });

  describe('getRetryDelay', () => {
    it('should use exponential backoff for rate limits', () => {
      const delay0 = getRetryDelay('rate_limit', 0);
      const delay1 = getRetryDelay('rate_limit', 1);
      const delay2 = getRetryDelay('rate_limit', 2);

      expect(delay0).toBe(1000); // Base delay
      expect(delay1).toBe(2000); // 2^1 * 1000
      expect(delay2).toBe(4000); // 2^2 * 1000
    });

    it('should use different base delays for different categories', () => {
      const networkDelay = getRetryDelay('network', 0);
      const serverDelay = getRetryDelay('server', 0);
      const rateLimitDelay = getRetryDelay('rate_limit', 0);

      expect(networkDelay).toBe(500); // Shorter for network
      expect(serverDelay).toBe(1500); // Longer for server
      expect(rateLimitDelay).toBe(1000); // Standard for rate limit
    });

    it('should cap maximum delay', () => {
      const highAttemptDelay = getRetryDelay('rate_limit', 10); // 2^10 * 1000 = 1,024,000
      expect(highAttemptDelay).toBeLessThanOrEqual(30000); // Max 30 seconds
    });

    it('should add jitter to prevent thundering herd', () => {
      const delays = [];
      for (let i = 0; i < 10; i++) {
        delays.push(getRetryDelay('network', 1, { disableJitter: false }));
      }

      // Should have some variation due to jitter
      const uniqueDelays = [...new Set(delays)];
      expect(uniqueDelays.length).toBeGreaterThan(1);
    });

    it('should use custom retry configuration', () => {
      const config: RetryConfig = {
        baseDelay: 2000,
        maxDelay: 60000,
        backoffMultiplier: 3,
      };

      const delay0 = getRetryDelay('network', 0, config);
      const delay1 = getRetryDelay('network', 1, config);

      expect(delay0).toBe(2000); // Custom base
      expect(delay1).toBe(6000); // 2000 * 3
    });

    it('should handle edge cases gracefully', () => {
      expect(getRetryDelay('unknown', 0)).toBeGreaterThan(0);
      expect(getRetryDelay('rate_limit', -1)).toBeGreaterThan(0);
      expect(getRetryDelay('network', 100)).toBeLessThanOrEqual(30000);
    });
  });

  describe('transformAIError', () => {
    it('should transform rate limit error to user-friendly message', () => {
      const error = new Error('Rate limit exceeded');
      const context: AIErrorContext = {
        operation: 'text_generation',
        model: 'gpt-4',
        prompt: 'Generate text',
      };

      const transformed = transformAIError(error, context);

      expect(transformed.userMessage).toContain('rate limit');
      expect(transformed.userMessage).toContain('try again');
      expect(transformed.category).toBe('rate_limit');
      expect(transformed.isRetryable).toBe(true);
    });

    it('should transform authentication error with helpful message', () => {
      const error = new Error('Invalid API key');
      const context: AIErrorContext = {
        operation: 'summarization',
        model: 'claude-3-sonnet',
      };

      const transformed = transformAIError(error, context);

      expect(transformed.userMessage).toContain('authentication');
      expect(transformed.userMessage).toContain('API key');
      expect(transformed.category).toBe('authentication');
      expect(transformed.isRetryable).toBe(false);
    });

    it('should include context information in error details', () => {
      const error = new Error('Network timeout');
      const context: AIErrorContext = {
        operation: 'email_generation',
        model: 'gpt-3.5-turbo',
        prompt: 'Generate professional email',
        attempt: 2,
      };

      const transformed = transformAIError(error, context);

      expect(transformed.context).toEqual(context);
      expect(transformed.technicalDetails).toContain('Network timeout');
    });

    it('should handle errors without standard message property', () => {
      const error = { code: 'ECONNREFUSED', errno: -61 };
      const context: AIErrorContext = {
        operation: 'test',
      };

      const transformed = transformAIError(error, context);

      expect(transformed.userMessage).toBeDefined();
      expect(transformed.category).toBe('network');
    });

    it('should sanitize sensitive information from error details', () => {
      const error = new Error('API error with key: sk-abc123xyz789');
      const context: AIErrorContext = {
        operation: 'content_generation',
        apiKey: 'sk-secret123',
      };

      const transformed = transformAIError(error, context);

      expect(transformed.technicalDetails).not.toContain('sk-abc123xyz789');
      expect(transformed.technicalDetails).not.toContain('sk-secret123');
    });

    it('should provide specific guidance for quota errors', () => {
      const error = new Error('Quota exceeded');
      const context: AIErrorContext = {
        operation: 'bulk_processing',
        model: 'gpt-4',
      };

      const transformed = transformAIError(error, context);

      expect(transformed.userMessage).toContain('quota');
      expect(transformed.userMessage).toContain('billing');
      expect(transformed.suggestions).toContain('upgrade');
    });

    it('should provide guidance for content policy errors', () => {
      const error = new Error('Content policy violation');
      const context: AIErrorContext = {
        operation: 'text_generation',
      };

      const transformed = transformAIError(error, context);

      expect(transformed.userMessage).toContain('content policy');
      expect(transformed.suggestions).toContain('modify');
      expect(transformed.suggestions).toContain('guidelines');
    });
  });

  describe('createAIErrorResponse', () => {
    it('should create structured error response', () => {
      const error = new Error('Test error');
      const context: AIErrorContext = {
        operation: 'test_operation',
        model: 'test-model',
      };

      vi.mocked(ErrorMigrationHelpers.createErrorResult).mockReturnValue({
        success: false,
        error: 'Test error',
        code: 'AI_ERROR',
        context: 'AI Operation',
      });

      const response = createAIErrorResponse(error, context);

      expect(response.success).toBe(false);
      expect(response.error).toBe('Test error');
      expect(response.aiError).toBeDefined();
      expect(response.aiError.category).toBeDefined();
      expect(response.aiError.userMessage).toBeDefined();
    });

    it('should include retry information for retryable errors', () => {
      const error = new Error('Rate limit exceeded');
      const context: AIErrorContext = {
        operation: 'text_generation',
        attempt: 1,
      };

      const response = createAIErrorResponse(error, context);

      expect(response.aiError.isRetryable).toBe(true);
      expect(response.aiError.retryAfter).toBeGreaterThan(0);
    });

    it('should not include retry info for non-retryable errors', () => {
      const error = new Error('Invalid API key');
      const context: AIErrorContext = {
        operation: 'text_generation',
      };

      const response = createAIErrorResponse(error, context);

      expect(response.aiError.isRetryable).toBe(false);
      expect(response.aiError.retryAfter).toBeUndefined();
    });

    it('should use custom error code when provided', () => {
      const error = new Error('Custom error');
      const context: AIErrorContext = {
        operation: 'test',
      };

      vi.mocked(ErrorMigrationHelpers.createErrorResult).mockReturnValue({
        success: false,
        error: 'Custom error',
        code: 'CUSTOM_AI_ERROR',
      });

      const response = createAIErrorResponse(error, context, 'CUSTOM_AI_ERROR');

      expect(ErrorMigrationHelpers.createErrorResult).toHaveBeenCalledWith(
        'Custom error',
        'CUSTOM_AI_ERROR',
        'AI Operation'
      );
    });
  });

  describe('handleAIError', () => {
    it('should log error and return response for non-retryable error', () => {
      const error = new Error('Authentication failed');
      const context: AIErrorContext = {
        operation: 'text_generation',
        model: 'gpt-4',
      };

      const result = handleAIError(error, context);

      expect(logger.error).toHaveBeenCalledWith(
        'AI operation failed',
        expect.objectContaining({
          operation: 'text_generation',
          model: 'gpt-4',
          category: 'authentication',
        })
      );

      expect(result.shouldRetry).toBe(false);
      expect(result.response).toBeDefined();
      expect(result.response.success).toBe(false);
    });

    it('should suggest retry for retryable error', () => {
      const error = new Error('Rate limit exceeded');
      const context: AIErrorContext = {
        operation: 'summarization',
        attempt: 1,
      };

      const result = handleAIError(error, context);

      expect(result.shouldRetry).toBe(true);
      expect(result.retryAfter).toBeGreaterThan(0);
      expect(result.response.aiError.isRetryable).toBe(true);
    });

    it('should not retry when max attempts reached', () => {
      const error = new Error('Network timeout');
      const context: AIErrorContext = {
        operation: 'text_generation',
        attempt: 3, // At max default
      };

      const result = handleAIError(error, context);

      expect(result.shouldRetry).toBe(false);
      expect(logger.warn).toHaveBeenCalledWith(
        'AI operation failed after max retries',
        expect.objectContaining({
          attempt: 3,
          maxRetries: 3,
        })
      );
    });

    it('should use custom retry configuration', () => {
      const error = new Error('Server error');
      const context: AIErrorContext = {
        operation: 'processing',
        attempt: 1,
      };
      const config: RetryConfig = {
        maxRetries: 5,
        baseDelay: 2000,
      };

      const result = handleAIError(error, context, config);

      expect(result.shouldRetry).toBe(true);
      expect(result.retryAfter).toBeGreaterThanOrEqual(2000);
    });
  });

  describe('sanitizeAIError', () => {
    it('should remove sensitive information from error message', () => {
      const error = new Error('API key sk-abc123 is invalid for request');

      const sanitized = sanitizeAIError(error);

      expect(sanitized).not.toContain('sk-abc123');
      expect(sanitized).toContain('[API_KEY]');
    });

    it('should remove email addresses', () => {
      const error = new Error('User john@example.com not authorized');

      const sanitized = sanitizeAIError(error);

      expect(sanitized).not.toContain('john@example.com');
      expect(sanitized).toContain('[EMAIL]');
    });

    it('should remove URLs with query parameters', () => {
      const error = new Error('Request failed: https://api.example.com/v1/chat?token=secret123');

      const sanitized = sanitizeAIError(error);

      expect(sanitized).not.toContain('token=secret123');
      expect(sanitized).toContain('[URL]');
    });

    it('should remove bearer tokens', () => {
      const error = new Error('Bearer token Bearer abc123xyz is expired');

      const sanitized = sanitizeAIError(error);

      expect(sanitized).not.toContain('Bearer abc123xyz');
      expect(sanitized).toContain('[BEARER_TOKEN]');
    });

    it('should handle error objects with nested properties', () => {
      const error = {
        message: 'Authentication failed',
        details: {
          apiKey: 'sk-secret123',
          endpoint: 'https://api.openai.com/v1/chat/completions?org=org-123',
        },
      };

      const sanitized = sanitizeAIError(error);

      expect(sanitized).not.toContain('sk-secret123');
      expect(sanitized).not.toContain('org-123');
    });

    it('should preserve error structure while sanitizing content', () => {
      const error = new Error('Rate limit exceeded for key sk-test123');
      error.stack = 'Error: Rate limit exceeded\n  at function (file.js:10:5)';

      const sanitized = sanitizeAIError(error);

      expect(sanitized).toContain('Rate limit exceeded');
      expect(sanitized).not.toContain('sk-test123');
      expect(sanitized).toContain('[API_KEY]');
    });

    it('should handle non-error objects', () => {
      const errorString = 'API key sk-abc123 failed';
      const errorObject = { error: 'Token bearer-xyz is invalid' };

      expect(sanitizeAIError(errorString)).toContain('[API_KEY]');
      expect(sanitizeAIError(errorObject)).toContain('[BEARER_TOKEN]');
    });
  });

  describe('logAIError', () => {
    it('should log error with appropriate level based on category', () => {
      const error = new Error('Rate limit exceeded');
      const context: AIErrorContext = {
        operation: 'text_generation',
        model: 'gpt-4',
      };

      logAIError(error, context);

      expect(logger.warn).toHaveBeenCalledWith(
        'AI operation rate limit',
        expect.objectContaining({
          category: 'rate_limit',
          operation: 'text_generation',
          model: 'gpt-4',
        })
      );
    });

    it('should log authentication errors as errors', () => {
      const error = new Error('Invalid API key');
      const context: AIErrorContext = {
        operation: 'summarization',
      };

      logAIError(error, context);

      expect(logger.error).toHaveBeenCalledWith(
        'AI operation authentication error',
        expect.objectContaining({
          category: 'authentication',
        })
      );
    });

    it('should log network errors as warnings', () => {
      const error = new Error('Connection timeout');
      const context: AIErrorContext = {
        operation: 'processing',
      };

      logAIError(error, context);

      expect(logger.warn).toHaveBeenCalledWith(
        'AI operation network error',
        expect.objectContaining({
          category: 'network',
        })
      );
    });

    it('should include retry information when available', () => {
      const error = new Error('Server error');
      const context: AIErrorContext = {
        operation: 'generation',
        attempt: 2,
        maxRetries: 3,
      };

      logAIError(error, context);

      expect(logger.warn).toHaveBeenCalledWith(
        'AI operation server error',
        expect.objectContaining({
          attempt: 2,
          maxRetries: 3,
        })
      );
    });

    it('should sanitize error information in logs', () => {
      const error = new Error('Failed with API key sk-secret123');
      const context: AIErrorContext = {
        operation: 'test',
      };

      logAIError(error, context);

      expect(ErrorMigrationHelpers.sanitizeErrorForLogging).toHaveBeenCalledWith(error);
    });
  });

  describe('createFallbackResponse', () => {
    it('should create fallback for text generation', () => {
      const context: AIErrorContext = {
        operation: 'text_generation',
        prompt: 'Generate a professional email',
      };

      const fallback = createFallbackResponse(context);

      expect(fallback.text).toContain('unable to generate');
      expect(fallback.text).toContain('AI service');
      expect(fallback.isFallback).toBe(true);
      expect(fallback.fallbackReason).toContain('AI service');
    });

    it('should create fallback for summarization', () => {
      const context: AIErrorContext = {
        operation: 'summarization',
        content: 'Long content to summarize...',
      };

      const fallback = createFallbackResponse(context);

      expect(fallback.summary).toContain('unable to summarize');
      expect(fallback.isFallback).toBe(true);
    });

    it('should create fallback for template generation', () => {
      const context: AIErrorContext = {
        operation: 'template_generation',
        templateType: 'email',
      };

      const fallback = createFallbackResponse(context);

      expect(fallback.template).toContain('template unavailable');
      expect(fallback.isFallback).toBe(true);
    });

    it('should create generic fallback for unknown operations', () => {
      const context: AIErrorContext = {
        operation: 'unknown_operation',
      };

      const fallback = createFallbackResponse(context);

      expect(fallback.result).toContain('AI service unavailable');
      expect(fallback.isFallback).toBe(true);
    });

    it('should include helpful suggestions in fallback', () => {
      const context: AIErrorContext = {
        operation: 'text_generation',
        category: 'rate_limit',
      };

      const fallback = createFallbackResponse(context);

      expect(fallback.suggestions).toContain('try again');
      expect(fallback.suggestions).toContain('later');
    });

    it('should provide different suggestions based on error category', () => {
      const authContext: AIErrorContext = {
        operation: 'text_generation',
        category: 'authentication',
      };

      const networkContext: AIErrorContext = {
        operation: 'text_generation',
        category: 'network',
      };

      const authFallback = createFallbackResponse(authContext);
      const networkFallback = createFallbackResponse(networkContext);

      expect(authFallback.suggestions).toContain('API key');
      expect(networkFallback.suggestions).toContain('connection');
    });
  });

  describe('isRecoverableAIError', () => {
    it('should identify recoverable errors', () => {
      const recoverableCategories: AIErrorCategory[] = [
        'rate_limit',
        'network',
        'server',
      ];

      recoverableCategories.forEach(category => {
        expect(isRecoverableAIError(category)).toBe(true);
      });
    });

    it('should identify non-recoverable errors', () => {
      const nonRecoverableCategories: AIErrorCategory[] = [
        'authentication',
        'validation',
        'quota',
        'content_policy',
      ];

      nonRecoverableCategories.forEach(category => {
        expect(isRecoverableAIError(category)).toBe(false);
      });
    });

    it('should handle unknown categories conservatively', () => {
      expect(isRecoverableAIError('unknown')).toBe(false);
    });

    it('should work with error objects', () => {
      const recoverableError = new Error('Rate limit exceeded');
      const nonRecoverableError = new Error('Invalid API key');

      expect(isRecoverableAIError(recoverableError)).toBe(true);
      expect(isRecoverableAIError(nonRecoverableError)).toBe(false);
    });
  });

  describe('Edge Cases and Integration', () => {
    it('should handle null and undefined errors gracefully', () => {
      expect(() => classifyAIError(null)).not.toThrow();
      expect(() => classifyAIError(undefined)).not.toThrow();
      expect(() => transformAIError(null, { operation: 'test' })).not.toThrow();
    });

    it('should handle circular reference in error objects', () => {
      const circularError: any = { message: 'Circular error' };
      circularError.self = circularError;

      expect(() => classifyAIError(circularError)).not.toThrow();
      expect(() => sanitizeAIError(circularError)).not.toThrow();
    });

    it('should handle very large error messages', () => {
      const largeError = new Error('A'.repeat(10000));
      
      expect(() => transformAIError(largeError, { operation: 'test' })).not.toThrow();
      expect(sanitizeAIError(largeError).length).toBeLessThan(largeError.message.length);
    });

    it('should handle errors with non-string message property', () => {
      const errorWithNumberMessage = { message: 42 };
      const errorWithObjectMessage = { message: { nested: 'error' } };

      expect(() => classifyAIError(errorWithNumberMessage)).not.toThrow();
      expect(() => classifyAIError(errorWithObjectMessage)).not.toThrow();
    });

    it('should maintain error classification consistency', () => {
      const error = new Error('Rate limit exceeded');
      
      const category1 = classifyAIError(error);
      const category2 = classifyAIError(error);
      
      expect(category1).toBe(category2);
    });

    it('should handle concurrent error processing', async () => {
      const errors = Array(100).fill(0).map((_, i) => new Error(`Error ${i}`));
      const context: AIErrorContext = { operation: 'bulk_test' };

      const results = await Promise.all(
        errors.map(error => Promise.resolve(handleAIError(error, context)))
      );

      results.forEach((result, i) => {
        expect(result.response).toBeDefined();
        expect(result.response.success).toBe(false);
      });
    });

    it('should preserve error stack traces when available', () => {
      const error = new Error('Test error with stack');
      Error.captureStackTrace?.(error);

      const transformed = transformAIError(error, { operation: 'test' });

      if (error.stack) {
        expect(transformed.technicalDetails).toContain('stack trace');
      }
    });

    it('should handle custom error types', () => {
      class CustomAIError extends Error {
        constructor(message: string, public code: string, public statusCode: number) {
          super(message);
          this.name = 'CustomAIError';
        }
      }

      const customError = new CustomAIError('Custom error', 'CUSTOM_CODE', 429);
      
      const category = classifyAIError(customError);
      expect(category).toBe('rate_limit'); // Should classify by status code
    });
  });
});