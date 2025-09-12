/**
 * Network Retry Utility
 * 
 * Implements exponential backoff and retry logic for network operations
 * with circuit breaker pattern for fault tolerance.
 */

import { logger } from './logger';

export interface RetryOptions {
  maxRetries?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffMultiplier?: number;
  retryableErrors?: string[];
  retryableStatusCodes?: number[];
  timeout?: number;
  onRetry?: (attempt: number, error: any, nextDelay: number) => void;
  shouldRetry?: (error: any, attempt: number) => boolean;
  jitter?: boolean;
  circuitBreakerThreshold?: number;
  circuitBreakerResetMs?: number;
}

export interface RetryResult<T> {
  success: boolean;
  data?: T;
  error?: any;
  attempts: number;
  totalTime: number;
  finalDelay?: number;
}

export interface CircuitBreakerState {
  failures: number;
  lastFailureTime: number;
  state: 'closed' | 'open' | 'half-open';
  successCount: number;
}

export class NetworkRetry {
  private static readonly DEFAULT_OPTIONS: Required<RetryOptions> = {
    maxRetries: 3,
    initialDelayMs: 1000,
    maxDelayMs: 30000,
    backoffMultiplier: 2,
    retryableErrors: [
      'ECONNREFUSED',
      'ETIMEDOUT',
      'ENOTFOUND',
      'ENETUNREACH',
      'EHOSTUNREACH',
      'EPIPE',
      'ECONNRESET'
    ],
    retryableStatusCodes: [408, 429, 500, 502, 503, 504],
    timeout: 60000,
    onRetry: () => {},
    shouldRetry: () => true,
    jitter: true,
    circuitBreakerThreshold: 5,
    circuitBreakerResetMs: 60000
  };

  private static circuitBreakers = new Map<string, CircuitBreakerState>();

  /**
   * Execute operation with retry logic
   */
  static async withRetry<T>(
    operation: () => Promise<T>,
    options?: RetryOptions,
    operationId?: string
  ): Promise<RetryResult<T>> {
    const config = { ...this.DEFAULT_OPTIONS, ...options };
    const startTime = Date.now();
    let lastError: any;
    let currentDelay = config.initialDelayMs;

    // Check circuit breaker if operation ID provided
    if (operationId && this.isCircuitOpen(operationId)) {
      return {
        success: false,
        error: new Error('Circuit breaker is open'),
        attempts: 0,
        totalTime: 0
      };
    }

    for (let attempt = 1; attempt <= config.maxRetries + 1; attempt++) {
      try {
        // Execute with timeout
        const result = await this.executeWithTimeout(operation, config.timeout);
        
        // Reset circuit breaker on success
        if (operationId) {
          this.recordSuccess(operationId);
        }
        
        return {
          success: true,
          data: result,
          attempts: attempt,
          totalTime: Date.now() - startTime
        };
      } catch (error) {
        lastError = error;
        
        // Record failure for circuit breaker
        if (operationId) {
          this.recordFailure(operationId, config.circuitBreakerThreshold, config.circuitBreakerResetMs);
        }
        
        // Check if we should retry
        if (attempt > config.maxRetries || !this.isRetryable(error, config, attempt)) {
          break;
        }
        
        // Calculate delay with exponential backoff
        const delay = this.calculateDelay(currentDelay, config.jitter, config.maxDelayMs);
        
        // Notify retry callback
        config.onRetry(attempt, error, delay);
        
        // Log retry attempt
        logger.info('Retrying operation', {
          attempt,
          delay,
          error: this.extractErrorInfo(error),
          operationId
        });
        
        // Wait before retry
        await this.sleep(delay);
        
        // Update delay for next attempt
        currentDelay = Math.min(currentDelay * config.backoffMultiplier, config.maxDelayMs);
      }
    }

    return {
      success: false,
      error: lastError,
      attempts: config.maxRetries + 1,
      totalTime: Date.now() - startTime,
      finalDelay: currentDelay
    };
  }

  /**
   * Execute multiple operations with retry
   */
  static async withBatchRetry<T>(
    operations: Array<() => Promise<T>>,
    options?: RetryOptions
  ): Promise<RetryResult<T>[]> {
    return Promise.all(
      operations.map(op => this.withRetry(op, options))
    );
  }

  /**
   * Execute operation with exponential backoff (simpler API)
   */
  static async exponentialBackoff<T>(
    operation: () => Promise<T>,
    maxRetries: number = 3,
    initialDelayMs: number = 1000
  ): Promise<T> {
    const result = await this.withRetry(operation, {
      maxRetries,
      initialDelayMs
    });
    
    if (!result.success) {
      throw result.error;
    }
    
    return result.data!;
  }

  /**
   * Execute operation with linear backoff
   */
  static async linearBackoff<T>(
    operation: () => Promise<T>,
    maxRetries: number = 3,
    delayMs: number = 1000
  ): Promise<T> {
    const result = await this.withRetry(operation, {
      maxRetries,
      initialDelayMs: delayMs,
      backoffMultiplier: 1,
      jitter: false
    });
    
    if (!result.success) {
      throw result.error;
    }
    
    return result.data!;
  }

  /**
   * Execute operation with custom retry strategy
   */
  static async customRetry<T>(
    operation: () => Promise<T>,
    retryStrategy: (attempt: number, error: any) => number | null
  ): Promise<T> {
    let attempt = 1;
    
    while (true) {
      try {
        return await operation();
      } catch (error) {
        const delay = retryStrategy(attempt, error);
        
        if (delay === null) {
          throw error;
        }
        
        await this.sleep(delay);
        attempt++;
      }
    }
  }

  // ==================== Helper Methods ====================

  /**
   * Execute operation with timeout
   */
  private static async executeWithTimeout<T>(
    operation: () => Promise<T>,
    timeoutMs: number
  ): Promise<T> {
    return new Promise(async (resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error(`Operation timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      
      try {
        const result = await operation();
        clearTimeout(timeoutId);
        resolve(result);
      } catch (error) {
        clearTimeout(timeoutId);
        reject(error);
      }
    });
  }

  /**
   * Check if error is retryable
   */
  private static isRetryable(
    error: any,
    config: Required<RetryOptions>,
    attempt: number
  ): boolean {
    // Check custom retry logic
    if (!config.shouldRetry(error, attempt)) {
      return false;
    }
    
    // Check network errors
    if (error.code && config.retryableErrors.includes(error.code)) {
      return true;
    }
    
    // Check HTTP status codes
    if (error.response?.status && config.retryableStatusCodes.includes(error.response.status)) {
      return true;
    }
    
    // Check specific error messages
    const errorMessage = error.message?.toLowerCase() || '';
    const retryableMessages = [
      'network',
      'timeout',
      'econnrefused',
      'socket hang up',
      'enotfound',
      'etimedout'
    ];
    
    return retryableMessages.some(msg => errorMessage.includes(msg));
  }

  /**
   * Calculate delay with optional jitter
   */
  private static calculateDelay(
    baseDelay: number,
    jitter: boolean,
    maxDelay: number
  ): number {
    let delay = baseDelay;
    
    if (jitter) {
      // Add random jitter (±25% of base delay)
      const jitterAmount = baseDelay * 0.25;
      delay += (Math.random() - 0.5) * 2 * jitterAmount;
    }
    
    return Math.min(Math.max(0, delay), maxDelay);
  }

  /**
   * Sleep for specified milliseconds
   */
  private static sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Extract error information for logging
   */
  private static extractErrorInfo(error: any): any {
    return {
      message: error.message,
      code: error.code,
      statusCode: error.response?.status,
      stack: error.stack?.split('\n').slice(0, 3).join('\n')
    };
  }

  // ==================== Circuit Breaker ====================

  /**
   * Check if circuit is open
   */
  private static isCircuitOpen(operationId: string): boolean {
    const breaker = this.circuitBreakers.get(operationId);
    
    if (!breaker) {
      return false;
    }
    
    if (breaker.state === 'open') {
      // Check if enough time has passed to try half-open
      const resetTime = breaker.lastFailureTime + this.DEFAULT_OPTIONS.circuitBreakerResetMs;
      
      if (Date.now() > resetTime) {
        breaker.state = 'half-open';
        breaker.successCount = 0;
        return false;
      }
      
      return true;
    }
    
    return false;
  }

  /**
   * Record operation failure
   */
  private static recordFailure(
    operationId: string,
    threshold: number,
    resetMs: number
  ): void {
    let breaker = this.circuitBreakers.get(operationId);
    
    if (!breaker) {
      breaker = {
        failures: 0,
        lastFailureTime: 0,
        state: 'closed',
        successCount: 0
      };
      this.circuitBreakers.set(operationId, breaker);
    }
    
    breaker.failures++;
    breaker.lastFailureTime = Date.now();
    
    if (breaker.state === 'half-open') {
      // Failure in half-open state reopens the circuit
      breaker.state = 'open';
      breaker.failures = threshold;
      logger.warn('Circuit breaker opened', { operationId });
    } else if (breaker.failures >= threshold) {
      // Open the circuit
      breaker.state = 'open';
      logger.warn('Circuit breaker opened', { 
        operationId, 
        failures: breaker.failures,
        threshold 
      });
    }
  }

  /**
   * Record operation success
   */
  private static recordSuccess(operationId: string): void {
    const breaker = this.circuitBreakers.get(operationId);
    
    if (!breaker) {
      return;
    }
    
    if (breaker.state === 'half-open') {
      breaker.successCount++;
      
      // Close circuit after successful operations in half-open state
      if (breaker.successCount >= 3) {
        breaker.state = 'closed';
        breaker.failures = 0;
        breaker.successCount = 0;
        logger.info('Circuit breaker closed', { operationId });
      }
    } else if (breaker.state === 'closed') {
      // Reset failure count on success
      breaker.failures = Math.max(0, breaker.failures - 1);
    }
  }

  /**
   * Reset circuit breaker
   */
  static resetCircuitBreaker(operationId: string): void {
    this.circuitBreakers.delete(operationId);
  }

  /**
   * Get circuit breaker state
   */
  static getCircuitBreakerState(operationId: string): CircuitBreakerState | null {
    return this.circuitBreakers.get(operationId) || null;
  }
}

// ==================== Specialized Retry Strategies ====================

/**
 * Retry strategy for API calls
 */
export class APIRetryStrategy {
  static async retry<T>(
    apiCall: () => Promise<T>,
    options?: Partial<RetryOptions>
  ): Promise<T> {
    const result = await NetworkRetry.withRetry(apiCall, {
      maxRetries: 3,
      initialDelayMs: 1000,
      maxDelayMs: 10000,
      retryableStatusCodes: [408, 429, 500, 502, 503, 504],
      jitter: true,
      ...options
    });
    
    if (!result.success) {
      throw result.error;
    }
    
    return result.data!;
  }
}

/**
 * Retry strategy for database operations
 */
export class DatabaseRetryStrategy {
  static async retry<T>(
    dbOperation: () => Promise<T>,
    options?: Partial<RetryOptions>
  ): Promise<T> {
    const result = await NetworkRetry.withRetry(dbOperation, {
      maxRetries: 2,
      initialDelayMs: 100,
      maxDelayMs: 1000,
      backoffMultiplier: 2,
      retryableErrors: ['SQLITE_BUSY', 'SQLITE_LOCKED', 'ECONNREFUSED'],
      jitter: false,
      ...options
    });
    
    if (!result.success) {
      throw result.error;
    }
    
    return result.data!;
  }
}

/**
 * Retry strategy for file operations
 */
export class FileRetryStrategy {
  static async retry<T>(
    fileOperation: () => Promise<T>,
    options?: Partial<RetryOptions>
  ): Promise<T> {
    const result = await NetworkRetry.withRetry(fileOperation, {
      maxRetries: 2,
      initialDelayMs: 50,
      maxDelayMs: 500,
      retryableErrors: ['EBUSY', 'EACCES', 'EMFILE', 'ENFILE'],
      jitter: false,
      ...options
    });
    
    if (!result.success) {
      throw result.error;
    }
    
    return result.data!;
  }
}

export default NetworkRetry;