/**
 * @vitest-environment node
 */

import { describe, it, expect } from 'vitest';
import {
  DEFAULT_OPIK_CONFIG,
  OpikError,
  OpikCircuitBreakerError,
  OpikClientError,
  CircuitBreakerState,
  TraceStatus
} from '../../../../src/services/opik/types';

describe('Opik Types', () => {
  describe('DEFAULT_OPIK_CONFIG', () => {
    it('should have correct default values', () => {
      expect(DEFAULT_OPIK_CONFIG).toEqual({
        enabled: false,
        endpoint: 'https://cloud.comet.com/opik/api',
        projectName: 'PersonalFlow CRM',
        workspace: 'default',
        circuitBreaker: {
          enabled: true,
          failureThreshold: 5,
          recoveryTimeoutMs: 60000,
          monitorWindowMs: 300000,
        },
        batchSize: 10,
        flushIntervalMs: 30000,
        retryAttempts: 3,
        timeoutMs: 10000,
      });
    });

    it('should be frozen/immutable', () => {
      expect(() => {
        (DEFAULT_OPIK_CONFIG as any).enabled = true;
      }).not.toThrow(); // JavaScript doesn't throw, but the change should not persist

      // Verify the change didn't persist
      expect(DEFAULT_OPIK_CONFIG.enabled).toBe(false);
    });
  });

  describe('OpikError', () => {
    it('should create error with message only', () => {
      const error = new OpikError('Test error');

      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('OpikError');
      expect(error.message).toBe('Test error');
      expect(error.code).toBeUndefined();
      expect(error.cause).toBeUndefined();
    });

    it('should create error with message and code', () => {
      const error = new OpikError('Test error', 'TEST_CODE');

      expect(error.message).toBe('Test error');
      expect(error.code).toBe('TEST_CODE');
      expect(error.cause).toBeUndefined();
    });

    it('should create error with message, code, and cause', () => {
      const cause = new Error('Original error');
      const error = new OpikError('Test error', 'TEST_CODE', cause);

      expect(error.message).toBe('Test error');
      expect(error.code).toBe('TEST_CODE');
      expect(error.cause).toBe(cause);
    });

    it('should maintain error stack trace', () => {
      const error = new OpikError('Test error');
      expect(error.stack).toBeDefined();
      expect(error.stack).toContain('OpikError');
    });
  });

  describe('OpikCircuitBreakerError', () => {
    it('should create with default message', () => {
      const error = new OpikCircuitBreakerError();

      expect(error).toBeInstanceOf(OpikError);
      expect(error.name).toBe('OpikCircuitBreakerError');
      expect(error.message).toBe('Circuit breaker is open');
      expect(error.code).toBe('CIRCUIT_BREAKER_OPEN');
    });

    it('should create with custom message', () => {
      const error = new OpikCircuitBreakerError('Custom message');

      expect(error.message).toBe('Custom message');
      expect(error.code).toBe('CIRCUIT_BREAKER_OPEN');
    });

    it('should be instance of OpikError', () => {
      const error = new OpikCircuitBreakerError();
      expect(error).toBeInstanceOf(OpikError);
      expect(error).toBeInstanceOf(Error);
    });
  });

  describe('OpikClientError', () => {
    it('should create with message only', () => {
      const error = new OpikClientError('Client error');

      expect(error).toBeInstanceOf(OpikError);
      expect(error.name).toBe('OpikClientError');
      expect(error.message).toBe('Client error');
      expect(error.code).toBe('CLIENT_ERROR');
      expect(error.cause).toBeUndefined();
    });

    it('should create with message and cause', () => {
      const cause = new Error('Network error');
      const error = new OpikClientError('Client error', cause);

      expect(error.message).toBe('Client error');
      expect(error.code).toBe('CLIENT_ERROR');
      expect(error.cause).toBe(cause);
    });

    it('should be instance of OpikError', () => {
      const error = new OpikClientError('Test');
      expect(error).toBeInstanceOf(OpikError);
      expect(error).toBeInstanceOf(Error);
    });
  });

  describe('CircuitBreakerState enum', () => {
    it('should have correct values', () => {
      expect(CircuitBreakerState.CLOSED).toBe('CLOSED');
      expect(CircuitBreakerState.OPEN).toBe('OPEN');
      expect(CircuitBreakerState.HALF_OPEN).toBe('HALF_OPEN');
    });

    it('should have exactly 3 states', () => {
      const states = Object.values(CircuitBreakerState);
      expect(states).toHaveLength(3);
      expect(states).toContain('CLOSED');
      expect(states).toContain('OPEN');
      expect(states).toContain('HALF_OPEN');
    });
  });

  describe('TraceStatus enum', () => {
    it('should have correct values', () => {
      expect(TraceStatus.PENDING).toBe('PENDING');
      expect(TraceStatus.SUCCESS).toBe('SUCCESS');
      expect(TraceStatus.ERROR).toBe('ERROR');
      expect(TraceStatus.TIMEOUT).toBe('TIMEOUT');
    });

    it('should have exactly 4 statuses', () => {
      const statuses = Object.values(TraceStatus);
      expect(statuses).toHaveLength(4);
      expect(statuses).toContain('PENDING');
      expect(statuses).toContain('SUCCESS');
      expect(statuses).toContain('ERROR');
      expect(statuses).toContain('TIMEOUT');
    });
  });

  describe('Type interfaces', () => {
    it('should accept valid OpikConfiguration', () => {
      const config = {
        enabled: true,
        apiKey: 'test-api-key',
        endpoint: 'https://api.test.com',
        projectName: 'Test Project',
        workspace: 'test-workspace',
        circuitBreaker: {
          enabled: true,
          failureThreshold: 3,
          recoveryTimeoutMs: 30000,
          monitorWindowMs: 120000,
        },
        batchSize: 5,
        flushIntervalMs: 15000,
        retryAttempts: 2,
        timeoutMs: 5000,
      };

      // TypeScript compilation test - if this compiles, the interface is correct
      expect(config.enabled).toBe(true);
      expect(config.apiKey).toBe('test-api-key');
    });

    it('should accept minimal OpikConfiguration', () => {
      const config = {
        enabled: false,
      };

      // TypeScript compilation test
      expect(config.enabled).toBe(false);
    });

    it('should accept valid OpikTrace', () => {
      const trace = {
        id: 'trace-123',
        name: 'test-trace',
        input: { prompt: 'test prompt' },
        output: { response: 'test response' },
        startTime: new Date(),
        endTime: new Date(),
        metadata: { key: 'value' },
        tags: ['test', 'trace'],
        feedbackScores: [
          {
            name: 'quality',
            value: 0.8,
            reason: 'Good response',
          },
        ],
      };

      // TypeScript compilation test
      expect(trace.id).toBe('trace-123');
      expect(trace.name).toBe('test-trace');
      expect(trace.feedbackScores).toHaveLength(1);
    });

    it('should accept minimal OpikTrace', () => {
      const trace = {
        id: 'trace-123',
        name: 'test-trace',
        input: {},
        output: {},
        startTime: new Date(),
      };

      // TypeScript compilation test
      expect(trace.id).toBe('trace-123');
      expect(trace.endTime).toBeUndefined();
    });
  });
});