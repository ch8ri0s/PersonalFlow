/**
 * Opik Circuit Breaker
 *
 * Implements the circuit breaker pattern to handle failures gracefully
 * and prevent cascading failures in the Opik service.
 */

import { logger } from '../../../utils/logger';
import {
  CircuitBreakerState,
  OpikConfiguration,
  OpikCircuitBreakerError,
  DEFAULT_OPIK_CONFIG
} from './types';

export interface CircuitBreakerStatus {
  state: CircuitBreakerState;
  isCallAllowed: boolean;
  failureCount: number;
  lastFailureTime: number;
  config: {
    failureThreshold: number;
    recoveryTimeoutMs: number;
    monitorWindowMs: number;
  };
}

/**
 * Circuit breaker implementation for Opik operations
 *
 * Prevents cascading failures by temporarily blocking calls when
 * failure rate exceeds threshold.
 */
export class OpikCircuitBreaker {
  private state: CircuitBreakerState = CircuitBreakerState.CLOSED;
  private failureCount = 0;
  private lastFailureTime = 0;
  private readonly failureThreshold: number;
  private readonly recoveryTimeoutMs: number;
  private readonly monitorWindowMs: number;

  constructor(config?: OpikConfiguration['circuitBreaker']) {
    const defaultConfig = DEFAULT_OPIK_CONFIG.circuitBreaker!;
    this.failureThreshold = config?.failureThreshold ?? defaultConfig.failureThreshold;
    this.recoveryTimeoutMs = config?.recoveryTimeoutMs ?? defaultConfig.recoveryTimeoutMs;
    this.monitorWindowMs = config?.monitorWindowMs ?? defaultConfig.monitorWindowMs;

    logger.debug('OpikCircuitBreaker initialized', {
      failureThreshold: this.failureThreshold,
      recoveryTimeoutMs: this.recoveryTimeoutMs,
      monitorWindowMs: this.monitorWindowMs
    });
  }

  /**
   * Execute an operation with circuit breaker protection
   */
  async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (!this.isCallAllowed()) {
      throw new OpikCircuitBreakerError(
        `Circuit breaker is ${this.state}. Calls are currently blocked.`
      );
    }

    // Check if we should attempt recovery in HALF_OPEN state
    if (this.state === CircuitBreakerState.OPEN) {
      if (this.shouldAttemptRecovery()) {
        this.state = CircuitBreakerState.HALF_OPEN;
        logger.info('OpikCircuitBreaker: Attempting recovery (HALF_OPEN)', {
          failureCount: this.failureCount,
          lastFailureTime: this.lastFailureTime
        });
      } else {
        throw new OpikCircuitBreakerError();
      }
    }

    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure(error);
      throw error;
    }
  }

  /**
   * Record a successful operation
   */
  private onSuccess(): void {
    if (this.state === CircuitBreakerState.HALF_OPEN) {
      logger.info('OpikCircuitBreaker: Recovery successful, closing circuit');
    }

    this.failureCount = 0;
    this.state = CircuitBreakerState.CLOSED;
  }

  /**
   * Record a failed operation
   */
  private onFailure(error: any): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    logger.warn('OpikCircuitBreaker: Operation failed', {
      failureCount: this.failureCount,
      threshold: this.failureThreshold,
      error: error instanceof Error ? error.message : String(error)
    });

    if (this.failureCount >= this.failureThreshold) {
      this.state = CircuitBreakerState.OPEN;
      logger.error(`OpikCircuitBreaker: Circuit opened after ${this.failureCount} failures`, {
        recoveryTimeoutMs: this.recoveryTimeoutMs
      });
    }
  }

  /**
   * Check if recovery should be attempted
   */
  private shouldAttemptRecovery(): boolean {
    return Date.now() - this.lastFailureTime > this.recoveryTimeoutMs;
  }

  /**
   * Get current circuit breaker state
   */
  getState(): CircuitBreakerState {
    return this.state;
  }

  /**
   * Check if calls are allowed through the circuit breaker
   */
  isCallAllowed(): boolean {
    // In OPEN state, check if recovery should be attempted
    if (this.state === CircuitBreakerState.OPEN) {
      return this.shouldAttemptRecovery();
    }

    // CLOSED and HALF_OPEN states allow calls
    return true;
  }

  /**
   * Get current failure count
   */
  getFailureCount(): number {
    return this.failureCount;
  }

  /**
   * Get last failure timestamp
   */
  getLastFailureTime(): number {
    return this.lastFailureTime;
  }

  /**
   * Get comprehensive status information
   */
  getStatus(): CircuitBreakerStatus {
    return {
      state: this.state,
      isCallAllowed: this.isCallAllowed(),
      failureCount: this.failureCount,
      lastFailureTime: this.lastFailureTime,
      config: {
        failureThreshold: this.failureThreshold,
        recoveryTimeoutMs: this.recoveryTimeoutMs,
        monitorWindowMs: this.monitorWindowMs
      }
    };
  }

  /**
   * Reset the circuit breaker to initial state
   */
  reset(): void {
    logger.info('OpikCircuitBreaker: Manual reset triggered');
    this.state = CircuitBreakerState.CLOSED;
    this.failureCount = 0;
    this.lastFailureTime = 0;
  }

  /**
   * Force the circuit breaker to OPEN state
   */
  forceOpen(): void {
    logger.warn('OpikCircuitBreaker: Forced to OPEN state');
    this.state = CircuitBreakerState.OPEN;
    this.lastFailureTime = Date.now();
  }

  /**
   * Force the circuit breaker to CLOSED state
   */
  forceClose(): void {
    logger.info('OpikCircuitBreaker: Forced to CLOSED state');
    this.state = CircuitBreakerState.CLOSED;
    this.failureCount = 0;
    this.lastFailureTime = 0;
  }
}