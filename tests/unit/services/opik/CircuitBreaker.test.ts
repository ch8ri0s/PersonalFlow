/**
 * @vitest-environment node
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { OpikCircuitBreaker } from '../../../../src/services/opik/CircuitBreaker';
import {
  CircuitBreakerState,
  OpikCircuitBreakerError,
  DEFAULT_OPIK_CONFIG
} from '../../../../src/services/opik/types';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('OpikCircuitBreaker', () => {
  let circuitBreaker: OpikCircuitBreaker;

  beforeEach(() => {
    vi.clearAllMocks();
    circuitBreaker = new OpikCircuitBreaker();
  });

  afterEach(() => {
    vi.clearAllTimers();
  });

  describe('initialization', () => {
    it('should initialize with default configuration', () => {
      const status = circuitBreaker.getStatus();

      expect(status.state).toBe(CircuitBreakerState.CLOSED);
      expect(status.failureCount).toBe(0);
      expect(status.isCallAllowed).toBe(true);
      expect(status.config.failureThreshold).toBe(DEFAULT_OPIK_CONFIG.circuitBreaker!.failureThreshold);
    });

    it('should initialize with custom configuration', () => {
      const customConfig = {
        enabled: true,
        failureThreshold: 3,
        recoveryTimeoutMs: 30000,
        monitorWindowMs: 120000,
      };

      const customCircuitBreaker = new OpikCircuitBreaker(customConfig);
      const status = customCircuitBreaker.getStatus();

      expect(status.config.failureThreshold).toBe(3);
      expect(status.config.recoveryTimeoutMs).toBe(30000);
      expect(status.config.monitorWindowMs).toBe(120000);
    });

    it('should use default values for undefined config properties', () => {
      const partialConfig = {
        enabled: true,
        failureThreshold: 2,
        // recoveryTimeoutMs and monitorWindowMs not provided
      };

      const circuitBreaker = new OpikCircuitBreaker(partialConfig);
      const status = circuitBreaker.getStatus();

      expect(status.config.failureThreshold).toBe(2);
      expect(status.config.recoveryTimeoutMs).toBe(DEFAULT_OPIK_CONFIG.circuitBreaker!.recoveryTimeoutMs);
      expect(status.config.monitorWindowMs).toBe(DEFAULT_OPIK_CONFIG.circuitBreaker!.monitorWindowMs);
    });
  });

  describe('successful operations', () => {
    it('should execute successful operation and remain closed', async () => {
      const mockOperation = vi.fn().mockResolvedValue('success');

      const result = await circuitBreaker.execute(mockOperation);

      expect(result).toBe('success');
      expect(mockOperation).toHaveBeenCalledOnce();
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
      expect(circuitBreaker.getFailureCount()).toBe(0);
    });

    it('should reset failure count after successful operation', async () => {
      const failingOperation = vi.fn().mockRejectedValue(new Error('test error'));
      const successfulOperation = vi.fn().mockResolvedValue('success');

      // Cause some failures (but not enough to open circuit)
      try {
        await circuitBreaker.execute(failingOperation);
      } catch {
        // Expected
      }

      expect(circuitBreaker.getFailureCount()).toBe(1);

      // Execute successful operation
      await circuitBreaker.execute(successfulOperation);

      expect(circuitBreaker.getFailureCount()).toBe(0);
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  describe('failing operations', () => {
    it('should increment failure count on operation failure', async () => {
      const mockOperation = vi.fn().mockRejectedValue(new Error('test error'));

      try {
        await circuitBreaker.execute(mockOperation);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe('test error');
      }

      expect(circuitBreaker.getFailureCount()).toBe(1);
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should open circuit after reaching failure threshold', async () => {
      const mockOperation = vi.fn().mockRejectedValue(new Error('test error'));
      const failureThreshold = DEFAULT_OPIK_CONFIG.circuitBreaker!.failureThreshold;

      // Execute failures up to threshold
      for (let i = 0; i < failureThreshold; i++) {
        try {
          await circuitBreaker.execute(mockOperation);
        } catch {
          // Expected
        }
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);
      expect(circuitBreaker.getFailureCount()).toBe(failureThreshold);
      expect(circuitBreaker.isCallAllowed()).toBe(false);
    });

    it('should throw circuit breaker error when circuit is open', async () => {
      const mockOperation = vi.fn().mockRejectedValue(new Error('test error'));
      const failureThreshold = DEFAULT_OPIK_CONFIG.circuitBreaker!.failureThreshold;

      // Open the circuit
      for (let i = 0; i < failureThreshold; i++) {
        try {
          await circuitBreaker.execute(mockOperation);
        } catch {
          // Expected
        }
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      // Next call should throw circuit breaker error
      await expect(circuitBreaker.execute(mockOperation)).rejects.toThrow(OpikCircuitBreakerError);
    });
  });

  describe('recovery mechanism', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should transition to HALF_OPEN after recovery timeout', async () => {
      const mockOperation = vi.fn().mockRejectedValue(new Error('test error'));
      const failureThreshold = DEFAULT_OPIK_CONFIG.circuitBreaker!.failureThreshold;
      const recoveryTimeoutMs = DEFAULT_OPIK_CONFIG.circuitBreaker!.recoveryTimeoutMs;

      // Open the circuit
      for (let i = 0; i < failureThreshold; i++) {
        try {
          await circuitBreaker.execute(mockOperation);
        } catch {
          // Expected
        }
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      // Fast-forward time past recovery timeout
      vi.advanceTimersByTime(recoveryTimeoutMs + 1000);

      // Should now allow calls (transition to HALF_OPEN on next call)
      expect(circuitBreaker.isCallAllowed()).toBe(true);

      // Next successful call should close the circuit
      const successfulOperation = vi.fn().mockResolvedValue('success');
      await circuitBreaker.execute(successfulOperation);

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
      expect(circuitBreaker.getFailureCount()).toBe(0);
    });

    it('should stay open if recovery timeout has not passed', async () => {
      const mockOperation = vi.fn().mockRejectedValue(new Error('test error'));
      const failureThreshold = DEFAULT_OPIK_CONFIG.circuitBreaker!.failureThreshold;
      const recoveryTimeoutMs = DEFAULT_OPIK_CONFIG.circuitBreaker!.recoveryTimeoutMs;

      // Open the circuit
      for (let i = 0; i < failureThreshold; i++) {
        try {
          await circuitBreaker.execute(mockOperation);
        } catch {
          // Expected
        }
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      // Advance time but not past recovery timeout
      vi.advanceTimersByTime(recoveryTimeoutMs - 1000);

      expect(circuitBreaker.isCallAllowed()).toBe(false);

      // Should still throw circuit breaker error
      await expect(circuitBreaker.execute(mockOperation)).rejects.toThrow(OpikCircuitBreakerError);
    });

    it('should reopen circuit if failure occurs in HALF_OPEN state', async () => {
      const failingOperation = vi.fn().mockRejectedValue(new Error('test error'));
      const successfulOperation = vi.fn().mockResolvedValue('success');
      const failureThreshold = DEFAULT_OPIK_CONFIG.circuitBreaker!.failureThreshold;
      const recoveryTimeoutMs = DEFAULT_OPIK_CONFIG.circuitBreaker!.recoveryTimeoutMs;

      // Open the circuit
      for (let i = 0; i < failureThreshold; i++) {
        try {
          await circuitBreaker.execute(failingOperation);
        } catch {
          // Expected
        }
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      // Wait for recovery timeout
      vi.advanceTimersByTime(recoveryTimeoutMs + 1000);

      // First call should transition to HALF_OPEN, then fail and reopen
      try {
        await circuitBreaker.execute(failingOperation);
      } catch {
        // Expected
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);
    });
  });

  describe('manual controls', () => {
    it('should reset circuit breaker state', async () => {
      const mockOperation = vi.fn().mockRejectedValue(new Error('test error'));

      // Cause some failures
      for (let i = 0; i < 3; i++) {
        try {
          await circuitBreaker.execute(mockOperation);
        } catch {
          // Expected
        }
      }

      expect(circuitBreaker.getFailureCount()).toBeGreaterThan(0);

      circuitBreaker.reset();

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
      expect(circuitBreaker.getFailureCount()).toBe(0);
      expect(circuitBreaker.getLastFailureTime()).toBe(0);
      expect(circuitBreaker.isCallAllowed()).toBe(true);
    });

    it('should force circuit to OPEN state', () => {
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);

      circuitBreaker.forceOpen();

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);
      expect(circuitBreaker.getLastFailureTime()).toBeGreaterThan(0);
    });

    it('should force circuit to CLOSED state', async () => {
      const mockOperation = vi.fn().mockRejectedValue(new Error('test error'));
      const failureThreshold = DEFAULT_OPIK_CONFIG.circuitBreaker!.failureThreshold;

      // Open the circuit
      for (let i = 0; i < failureThreshold; i++) {
        try {
          await circuitBreaker.execute(mockOperation);
        } catch {
          // Expected
        }
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      circuitBreaker.forceClose();

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
      expect(circuitBreaker.getFailureCount()).toBe(0);
      expect(circuitBreaker.getLastFailureTime()).toBe(0);
      expect(circuitBreaker.isCallAllowed()).toBe(true);
    });
  });

  describe('status reporting', () => {
    it('should return complete status information', () => {
      const status = circuitBreaker.getStatus();

      expect(status).toHaveProperty('state');
      expect(status).toHaveProperty('isCallAllowed');
      expect(status).toHaveProperty('failureCount');
      expect(status).toHaveProperty('lastFailureTime');
      expect(status).toHaveProperty('config');

      expect(status.config).toHaveProperty('failureThreshold');
      expect(status.config).toHaveProperty('recoveryTimeoutMs');
      expect(status.config).toHaveProperty('monitorWindowMs');
    });

    it('should reflect current state correctly', async () => {
      const mockOperation = vi.fn().mockRejectedValue(new Error('test error'));

      // Initial state
      let status = circuitBreaker.getStatus();
      expect(status.state).toBe(CircuitBreakerState.CLOSED);
      expect(status.isCallAllowed).toBe(true);
      expect(status.failureCount).toBe(0);

      // After failure
      try {
        await circuitBreaker.execute(mockOperation);
      } catch {
        // Expected
      }

      status = circuitBreaker.getStatus();
      expect(status.failureCount).toBe(1);
      expect(status.lastFailureTime).toBeGreaterThan(0);

      // After reset
      circuitBreaker.reset();
      status = circuitBreaker.getStatus();
      expect(status.state).toBe(CircuitBreakerState.CLOSED);
      expect(status.failureCount).toBe(0);
      expect(status.lastFailureTime).toBe(0);
    });
  });

  describe('edge cases', () => {
    it('should handle operation that throws non-Error objects', async () => {
      const mockOperation = vi.fn().mockRejectedValue('string error');

      try {
        await circuitBreaker.execute(mockOperation);
      } catch (error) {
        expect(error).toBe('string error');
      }

      expect(circuitBreaker.getFailureCount()).toBe(1);
    });

    it('should handle operation that returns undefined', async () => {
      const mockOperation = vi.fn().mockResolvedValue(undefined);

      const result = await circuitBreaker.execute(mockOperation);

      expect(result).toBeUndefined();
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should handle operation that returns null', async () => {
      const mockOperation = vi.fn().mockResolvedValue(null);

      const result = await circuitBreaker.execute(mockOperation);

      expect(result).toBeNull();
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });
});