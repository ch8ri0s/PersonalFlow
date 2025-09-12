/**
 * Error Recovery Service
 * 
 * Comprehensive error recovery and resilience patterns for application stability.
 * Implements circuit breakers, fallbacks, and automated recovery strategies.
 */

import { ServiceResult, ServiceResultBuilder } from '../types/services';
import { logger } from './logger';
import { NetworkRetry } from './NetworkRetry';
import { EventEmitter } from 'events';

export interface RecoveryStrategy {
  type: 'retry' | 'fallback' | 'circuit-breaker' | 'compensate' | 'ignore';
  maxAttempts?: number;
  delayMs?: number;
  fallbackValue?: any;
  compensationAction?: () => Promise<void>;
  condition?: (error: any) => boolean;
}

export interface RecoveryContext {
  operation: string;
  error: any;
  attempts: number;
  startTime: number;
  metadata?: Record<string, any>;
}

export interface RecoveryResult<T> {
  success: boolean;
  data?: T;
  error?: any;
  recovered: boolean;
  strategy?: string;
  attempts: number;
  duration: number;
}

export interface ErrorPattern {
  pattern: RegExp | string;
  strategy: RecoveryStrategy;
  priority: number;
}

export interface HealthCheck {
  name: string;
  check: () => Promise<boolean>;
  interval: number;
  failureThreshold: number;
  recoveryAction?: () => Promise<void>;
}

export class ErrorRecoveryService extends EventEmitter {
  private static instance: ErrorRecoveryService;
  private errorPatterns: Map<string, ErrorPattern[]> = new Map();
  private healthChecks: Map<string, HealthCheck> = new Map();
  private healthCheckTimers: Map<string, NodeJS.Timeout> = new Map();
  private healthStatus: Map<string, { healthy: boolean; failures: number }> = new Map();
  private recoveryHistory: RecoveryContext[] = [];
  private readonly MAX_HISTORY = 100;

  private constructor() {
    super();
    this.setupDefaultPatterns();
  }

  static getInstance(): ErrorRecoveryService {
    if (!this.instance) {
      this.instance = new ErrorRecoveryService();
    }
    return this.instance;
  }

  /**
   * Setup default error patterns and recovery strategies
   */
  private setupDefaultPatterns(): void {
    // Network errors - retry with exponential backoff
    this.registerErrorPattern('network', {
      pattern: /network|timeout|ECONNREFUSED|ETIMEDOUT|ENOTFOUND/i,
      strategy: {
        type: 'retry',
        maxAttempts: 3,
        delayMs: 1000
      },
      priority: 10
    });

    // Rate limiting - retry with longer delay
    this.registerErrorPattern('rate-limit', {
      pattern: /rate limit|too many requests|429/i,
      strategy: {
        type: 'retry',
        maxAttempts: 2,
        delayMs: 5000
      },
      priority: 20
    });

    // Database lock - retry quickly
    this.registerErrorPattern('database-lock', {
      pattern: /SQLITE_BUSY|SQLITE_LOCKED|database is locked/i,
      strategy: {
        type: 'retry',
        maxAttempts: 5,
        delayMs: 100
      },
      priority: 15
    });

    // Authentication errors - use fallback
    this.registerErrorPattern('auth-failure', {
      pattern: /unauthorized|401|authentication failed/i,
      strategy: {
        type: 'fallback',
        fallbackValue: { authenticated: false, offline: true }
      },
      priority: 25
    });

    // Service unavailable - circuit breaker
    this.registerErrorPattern('service-unavailable', {
      pattern: /service unavailable|503|not available/i,
      strategy: {
        type: 'circuit-breaker',
        maxAttempts: 1
      },
      priority: 30
    });
  }

  /**
   * Execute operation with automatic error recovery
   */
  async executeWithRecovery<T>(
    operation: () => Promise<T>,
    context: string,
    customStrategy?: RecoveryStrategy
  ): Promise<RecoveryResult<T>> {
    const startTime = Date.now();
    let lastError: any;
    let attempts = 0;
    let recoveryStrategy: RecoveryStrategy | undefined = customStrategy;

    try {
      attempts++;
      const result = await operation();
      return {
        success: true,
        data: result,
        recovered: false,
        attempts,
        duration: Date.now() - startTime
      };
    } catch (initialError) {
      lastError = initialError;
      
      // Determine recovery strategy if not provided
      if (!recoveryStrategy) {
        recoveryStrategy = this.determineRecoveryStrategy(initialError, context);
      }

      if (!recoveryStrategy) {
        // No recovery strategy found
        return {
          success: false,
          error: lastError,
          recovered: false,
          attempts,
          duration: Date.now() - startTime
        };
      }

      // Execute recovery based on strategy
      const recoveryResult = await this.executeRecoveryStrategy(
        operation,
        recoveryStrategy,
        lastError,
        context,
        startTime
      );

      // Record recovery attempt
      this.recordRecoveryAttempt({
        operation: context,
        error: lastError,
        attempts: recoveryResult.attempts,
        startTime,
        metadata: { strategy: recoveryStrategy.type }
      });

      return recoveryResult;
    }
  }

  /**
   * Execute specific recovery strategy
   */
  private async executeRecoveryStrategy<T>(
    operation: () => Promise<T>,
    strategy: RecoveryStrategy,
    error: any,
    context: string,
    startTime: number
  ): Promise<RecoveryResult<T>> {
    switch (strategy.type) {
      case 'retry':
        return this.executeRetryStrategy(operation, strategy, context, startTime);
      
      case 'fallback':
        return this.executeFallbackStrategy(strategy, error, startTime);
      
      case 'circuit-breaker':
        return this.executeCircuitBreakerStrategy(operation, context, startTime);
      
      case 'compensate':
        return this.executeCompensationStrategy(strategy, error, startTime);
      
      case 'ignore':
        return {
          success: true,
          data: undefined as any,
          recovered: true,
          strategy: 'ignore',
          attempts: 1,
          duration: Date.now() - startTime
        };
      
      default:
        return {
          success: false,
          error,
          recovered: false,
          attempts: 1,
          duration: Date.now() - startTime
        };
    }
  }

  /**
   * Retry strategy implementation
   */
  private async executeRetryStrategy<T>(
    operation: () => Promise<T>,
    strategy: RecoveryStrategy,
    context: string,
    startTime: number
  ): Promise<RecoveryResult<T>> {
    const maxAttempts = strategy.maxAttempts || 3;
    const delayMs = strategy.delayMs || 1000;
    
    const result = await NetworkRetry.withRetry(operation, {
      maxRetries: maxAttempts - 1,
      initialDelayMs: delayMs,
      onRetry: (attempt, error) => {
        logger.info('Recovery retry attempt', { context, attempt, error: error.message });
        this.emit('recovery-retry', { context, attempt, error });
      }
    });

    if (result.success) {
      logger.info('Recovery successful', { context, attempts: result.attempts });
      return {
        success: true,
        data: result.data,
        recovered: true,
        strategy: 'retry',
        attempts: result.attempts,
        duration: Date.now() - startTime
      };
    }

    return {
      success: false,
      error: result.error,
      recovered: false,
      strategy: 'retry',
      attempts: result.attempts,
      duration: Date.now() - startTime
    };
  }

  /**
   * Fallback strategy implementation
   */
  private async executeFallbackStrategy<T>(
    strategy: RecoveryStrategy,
    error: any,
    startTime: number
  ): Promise<RecoveryResult<T>> {
    logger.info('Using fallback value', { error: error.message });
    this.emit('recovery-fallback', { error });
    
    return {
      success: true,
      data: strategy.fallbackValue,
      recovered: true,
      strategy: 'fallback',
      attempts: 1,
      duration: Date.now() - startTime
    };
  }

  /**
   * Circuit breaker strategy implementation
   */
  private async executeCircuitBreakerStrategy<T>(
    operation: () => Promise<T>,
    context: string,
    startTime: number
  ): Promise<RecoveryResult<T>> {
    const circuitState = NetworkRetry.getCircuitBreakerState(context);
    
    if (circuitState?.state === 'open') {
      logger.warn('Circuit breaker is open', { context });
      this.emit('circuit-breaker-open', { context });
      
      return {
        success: false,
        error: new Error('Circuit breaker is open'),
        recovered: false,
        strategy: 'circuit-breaker',
        attempts: 0,
        duration: Date.now() - startTime
      };
    }

    try {
      const result = await NetworkRetry.withRetry(operation, {
        maxRetries: 0,
        circuitBreakerThreshold: 5,
        circuitBreakerResetMs: 60000
      }, context);

      if (result.success) {
        return {
          success: true,
          data: result.data,
          recovered: false,
          strategy: 'circuit-breaker',
          attempts: 1,
          duration: Date.now() - startTime
        };
      }

      return {
        success: false,
        error: result.error,
        recovered: false,
        strategy: 'circuit-breaker',
        attempts: 1,
        duration: Date.now() - startTime
      };
    } catch (error) {
      return {
        success: false,
        error,
        recovered: false,
        strategy: 'circuit-breaker',
        attempts: 1,
        duration: Date.now() - startTime
      };
    }
  }

  /**
   * Compensation strategy implementation
   */
  private async executeCompensationStrategy<T>(
    strategy: RecoveryStrategy,
    error: any,
    startTime: number
  ): Promise<RecoveryResult<T>> {
    if (strategy.compensationAction) {
      try {
        await strategy.compensationAction();
        logger.info('Compensation action executed successfully');
        this.emit('recovery-compensation', { success: true });
        
        return {
          success: true,
          data: undefined as any,
          recovered: true,
          strategy: 'compensate',
          attempts: 1,
          duration: Date.now() - startTime
        };
      } catch (compensationError) {
        logger.error('Compensation action failed', { error: compensationError });
        this.emit('recovery-compensation', { success: false, error: compensationError });
        
        return {
          success: false,
          error: compensationError,
          recovered: false,
          strategy: 'compensate',
          attempts: 1,
          duration: Date.now() - startTime
        };
      }
    }

    return {
      success: false,
      error,
      recovered: false,
      strategy: 'compensate',
      attempts: 1,
      duration: Date.now() - startTime
    };
  }

  /**
   * Determine recovery strategy based on error
   */
  private determineRecoveryStrategy(error: any, context: string): RecoveryStrategy | undefined {
    const errorMessage = this.extractErrorMessage(error);
    const patterns = this.getErrorPatternsForContext(context);
    
    // Sort patterns by priority
    const sortedPatterns = patterns.sort((a, b) => a.priority - b.priority);
    
    for (const errorPattern of sortedPatterns) {
      if (this.matchesPattern(errorMessage, errorPattern.pattern)) {
        if (!errorPattern.strategy.condition || errorPattern.strategy.condition(error)) {
          return errorPattern.strategy;
        }
      }
    }

    return undefined;
  }

  /**
   * Register error pattern for recovery
   */
  registerErrorPattern(context: string, pattern: ErrorPattern): void {
    if (!this.errorPatterns.has(context)) {
      this.errorPatterns.set(context, []);
    }
    this.errorPatterns.get(context)!.push(pattern);
  }

  /**
   * Get error patterns for context
   */
  private getErrorPatternsForContext(context: string): ErrorPattern[] {
    const patterns: ErrorPattern[] = [];
    
    // Add context-specific patterns
    if (this.errorPatterns.has(context)) {
      patterns.push(...this.errorPatterns.get(context)!);
    }
    
    // Add global patterns
    if (this.errorPatterns.has('*')) {
      patterns.push(...this.errorPatterns.get('*')!);
    }
    
    // Add default patterns
    if (this.errorPatterns.has('network')) {
      patterns.push(...this.errorPatterns.get('network')!);
    }
    if (this.errorPatterns.has('rate-limit')) {
      patterns.push(...this.errorPatterns.get('rate-limit')!);
    }
    if (this.errorPatterns.has('database-lock')) {
      patterns.push(...this.errorPatterns.get('database-lock')!);
    }
    if (this.errorPatterns.has('auth-failure')) {
      patterns.push(...this.errorPatterns.get('auth-failure')!);
    }
    if (this.errorPatterns.has('service-unavailable')) {
      patterns.push(...this.errorPatterns.get('service-unavailable')!);
    }
    
    return patterns;
  }

  /**
   * Check if error matches pattern
   */
  private matchesPattern(errorMessage: string, pattern: RegExp | string): boolean {
    if (pattern instanceof RegExp) {
      return pattern.test(errorMessage);
    }
    return errorMessage.toLowerCase().includes(pattern.toLowerCase());
  }

  /**
   * Extract error message
   */
  private extractErrorMessage(error: any): string {
    if (error instanceof Error) {
      return error.message;
    }
    if (typeof error === 'string') {
      return error;
    }
    if (error && typeof error === 'object' && 'message' in error) {
      return String(error.message);
    }
    return JSON.stringify(error);
  }

  /**
   * Record recovery attempt for monitoring
   */
  private recordRecoveryAttempt(context: RecoveryContext): void {
    this.recoveryHistory.push(context);
    
    // Maintain history size limit
    if (this.recoveryHistory.length > this.MAX_HISTORY) {
      this.recoveryHistory.shift();
    }
    
    this.emit('recovery-attempt', context);
  }

  /**
   * Register health check
   */
  registerHealthCheck(check: HealthCheck): void {
    this.healthChecks.set(check.name, check);
    this.healthStatus.set(check.name, { healthy: true, failures: 0 });
    
    // Start health check timer
    const timer = setInterval(async () => {
      await this.performHealthCheck(check);
    }, check.interval);
    
    this.healthCheckTimers.set(check.name, timer);
  }

  /**
   * Perform health check
   */
  private async performHealthCheck(check: HealthCheck): Promise<void> {
    try {
      const isHealthy = await check.check();
      const status = this.healthStatus.get(check.name)!;
      
      if (isHealthy) {
        if (!status.healthy) {
          logger.info('Service recovered', { service: check.name });
          this.emit('service-recovered', { service: check.name });
        }
        status.healthy = true;
        status.failures = 0;
      } else {
        status.failures++;
        
        if (status.failures >= check.failureThreshold) {
          if (status.healthy) {
            logger.warn('Service unhealthy', { service: check.name, failures: status.failures });
            this.emit('service-unhealthy', { service: check.name });
          }
          status.healthy = false;
          
          // Execute recovery action if defined
          if (check.recoveryAction) {
            try {
              await check.recoveryAction();
              logger.info('Recovery action executed', { service: check.name });
            } catch (error) {
              logger.error('Recovery action failed', { service: check.name, error });
            }
          }
        }
      }
    } catch (error) {
      logger.error('Health check failed', { service: check.name, error });
      const status = this.healthStatus.get(check.name)!;
      status.failures++;
      
      if (status.failures >= check.failureThreshold) {
        status.healthy = false;
      }
    }
  }

  /**
   * Get health status
   */
  getHealthStatus(): Map<string, { healthy: boolean; failures: number }> {
    return new Map(this.healthStatus);
  }

  /**
   * Get recovery history
   */
  getRecoveryHistory(): RecoveryContext[] {
    return [...this.recoveryHistory];
  }

  /**
   * Clear recovery history
   */
  clearRecoveryHistory(): void {
    this.recoveryHistory = [];
  }

  /**
   * Stop all health checks
   */
  stopHealthChecks(): void {
    for (const timer of this.healthCheckTimers.values()) {
      clearInterval(timer);
    }
    this.healthCheckTimers.clear();
  }

  /**
   * Create wrapped function with automatic recovery
   */
  wrapWithRecovery<T extends (...args: any[]) => Promise<any>>(
    fn: T,
    context: string,
    strategy?: RecoveryStrategy
  ): T {
    return (async (...args: Parameters<T>) => {
      const result = await this.executeWithRecovery(
        () => fn(...args),
        context,
        strategy
      );
      
      if (!result.success) {
        throw result.error;
      }
      
      return result.data;
    }) as T;
  }

  /**
   * Batch execute with recovery
   */
  async batchExecuteWithRecovery<T>(
    operations: Array<() => Promise<T>>,
    context: string,
    strategy?: RecoveryStrategy
  ): Promise<RecoveryResult<T>[]> {
    return Promise.all(
      operations.map(op => this.executeWithRecovery(op, context, strategy))
    );
  }
}

// Export singleton instance
export const errorRecovery = ErrorRecoveryService.getInstance();

// Export convenience functions
export function withRecovery<T>(
  operation: () => Promise<T>,
  context: string,
  strategy?: RecoveryStrategy
): Promise<RecoveryResult<T>> {
  return errorRecovery.executeWithRecovery(operation, context, strategy);
}

export function wrapWithRecovery<T extends (...args: any[]) => Promise<any>>(
  fn: T,
  context: string,
  strategy?: RecoveryStrategy
): T {
  return errorRecovery.wrapWithRecovery(fn, context, strategy);
}