/**
 * @vitest-environment node
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { OpikTraceManager, CreateTraceParams, UpdateTraceParams, LogFeedbackParams } from '../../../../src/services/opik/TraceManager';
import { OpikClientManager } from '../../../../src/services/opik/OpikClientManager';
import {
  OpikConfiguration,
  DEFAULT_OPIK_CONFIG,
  TraceStatus,
  OpikClientError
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

describe('OpikTraceManager', () => {
  let traceManager: OpikTraceManager;
  let mockClientManager: OpikClientManager;
  let mockClient: any;
  let config: OpikConfiguration;

  beforeEach(() => {
    vi.clearAllMocks();

    config = {
      ...DEFAULT_OPIK_CONFIG,
      enabled: true,
      apiKey: 'test-api-key',
    };

    mockClient = {
      trace: vi.fn(),
      updateTrace: vi.fn(),
      logFeedbackScore: vi.fn(),
      flush: vi.fn(),
    };

    mockClientManager = {
      isReady: vi.fn().mockReturnValue(true),
      getClient: vi.fn().mockReturnValue(mockClient),
      executeWithProtection: vi.fn(),
      flush: vi.fn(),
    } as any;

    traceManager = new OpikTraceManager(mockClientManager, config);
  });

  describe('trace creation', () => {
    it('should create trace successfully with basic parameters', async () => {
      const traceId = 'test-trace-123';
      mockClient.trace.mockResolvedValue(traceId);
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      const params: CreateTraceParams = {
        name: 'test-trace',
        input: { prompt: 'Hello world' },
        metadata: { userId: '123' },
        tags: ['test']
      };

      const result = await traceManager.createTrace(params);

      expect(result).toEqual({ id: traceId });
      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'test-trace',
          input: { prompt: 'Hello world' },
          metadata: expect.objectContaining({
            userId: '123',
            service: 'PersonalFlow-CRM',
          }),
          tags: ['personalflow-crm', 'test']
        })
      );
    });

    it('should create trace with minimal parameters', async () => {
      const traceId = 'test-trace-456';
      mockClient.trace.mockResolvedValue(traceId);
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      const params: CreateTraceParams = {
        name: 'minimal-trace'
      };

      const result = await traceManager.createTrace(params);

      expect(result).toEqual({ id: traceId });
      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'minimal-trace',
          tags: ['personalflow-crm']
        })
      );
    });

    it('should sanitize sensitive data in input', async () => {
      const traceId = 'test-trace-789';
      mockClient.trace.mockResolvedValue(traceId);
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      const params: CreateTraceParams = {
        name: 'sensitive-trace',
        input: {
          email: 'user@example.com',
          password: 'secret123',
          message: 'Contact john.doe@company.com for more info',
          phone: '555-123-4567'
        },
        metadata: {
          api_key: 'sk-1234567890abcdef',
          credit_card: '1234-5678-9012-3456'
        }
      };

      const result = await traceManager.createTrace(params);

      expect(result).toEqual({ id: traceId });
      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            email: '[REDACTED]',
            password: '[REDACTED]',
            message: 'Contact [EMAIL] for more info',
            phone: '[REDACTED]'
          },
          metadata: expect.objectContaining({
            api_key: '[REDACTED]',
            credit_card: '[REDACTED]'
          })
        })
      );
    });

    it('should handle client not ready', async () => {
      mockClientManager.isReady.mockReturnValue(false);

      const params: CreateTraceParams = {
        name: 'test-trace'
      };

      const result = await traceManager.createTrace(params);

      expect(result).toBeNull();
      expect(mockClient.trace).not.toHaveBeenCalled();
    });

    it('should handle trace creation failure gracefully', async () => {
      const error = new Error('Network error');
      mockClientManager.executeWithProtection.mockRejectedValue(error);

      const params: CreateTraceParams = {
        name: 'failing-trace'
      };

      const result = await traceManager.createTrace(params);

      expect(result).toBeNull();

      const metrics = traceManager.getMetrics();
      expect(metrics.totalTraces).toBe(1);
      expect(metrics.failedTraces).toBe(1);
      expect(metrics.successfulTraces).toBe(0);
    });

    it('should handle circuit breaker errors', async () => {
      const error = new Error('Circuit breaker is open');
      mockClientManager.executeWithProtection.mockRejectedValue(error);

      const params: CreateTraceParams = {
        name: 'circuit-breaker-trace'
      };

      const result = await traceManager.createTrace(params);

      expect(result).toBeNull();

      const metrics = traceManager.getMetrics();
      expect(metrics.circuitBreakerTrips).toBe(1);
    });

    it('should update metrics on successful trace creation', async () => {
      const traceId = 'success-trace';
      mockClient.trace.mockResolvedValue(traceId);
      mockClientManager.executeWithProtection.mockImplementation(async (fn) => {
        // Simulate successful execution and return the trace ID
        return await fn();
      });

      const params: CreateTraceParams = {
        name: 'success-trace'
      };

      await traceManager.createTrace(params);

      const metrics = traceManager.getMetrics();
      expect(metrics.totalTraces).toBe(1);
      expect(metrics.successfulTraces).toBe(1);
      expect(metrics.failedTraces).toBe(0);
      expect(metrics.averageResponseTime).toBeGreaterThan(0);
    });
  });

  describe('trace updating', () => {
    it('should update trace successfully with all parameters', async () => {
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());
      mockClient.updateTrace.mockResolvedValue(undefined);

      const params: UpdateTraceParams = {
        traceId: 'trace-123',
        output: { response: 'Hello there!' },
        endTime: new Date(),
        metadata: { duration: 1500 },
        tags: ['completed'],
        status: TraceStatus.SUCCESS
      };

      const result = await traceManager.updateTrace(params);

      expect(result).toBe(true);
      expect(mockClient.updateTrace).toHaveBeenCalledWith(
        'trace-123',
        expect.objectContaining({
          output: { response: 'Hello there!' },
          endTime: params.endTime,
          metadata: { duration: 1500 },
          tags: ['completed'],
          status: TraceStatus.SUCCESS
        })
      );
    });

    it('should update trace with minimal parameters', async () => {
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());
      mockClient.updateTrace.mockResolvedValue(undefined);

      const params: UpdateTraceParams = {
        traceId: 'trace-456',
        output: { response: 'Done' }
      };

      const result = await traceManager.updateTrace(params);

      expect(result).toBe(true);
      expect(mockClient.updateTrace).toHaveBeenCalledWith(
        'trace-456',
        expect.objectContaining({
          output: { response: 'Done' }
        })
      );
    });

    it('should sanitize sensitive data in output', async () => {
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());
      mockClient.updateTrace.mockResolvedValue(undefined);

      const params: UpdateTraceParams = {
        traceId: 'trace-789',
        output: {
          email: 'response@example.com',
          ssn: '123-45-6789',
          message: 'Call 555-987-6543 for details'
        },
        metadata: {
          private_key: 'rsa-key-data',
          token: 'abc123def456ghi789jkl012'
        }
      };

      const result = await traceManager.updateTrace(params);

      expect(result).toBe(true);
      expect(mockClient.updateTrace).toHaveBeenCalledWith(
        'trace-789',
        expect.objectContaining({
          output: {
            email: '[REDACTED]',
            ssn: '[REDACTED]',
            message: 'Call [PHONE] for details'
          },
          metadata: {
            private_key: '[REDACTED]',
            token: '[REDACTED]'
          }
        })
      );
    });

    it('should handle client not ready', async () => {
      mockClientManager.isReady.mockReturnValue(false);

      const params: UpdateTraceParams = {
        traceId: 'trace-123',
        output: { response: 'test' }
      };

      const result = await traceManager.updateTrace(params);

      expect(result).toBe(false);
      expect(mockClient.updateTrace).not.toHaveBeenCalled();
    });

    it('should handle update failure gracefully', async () => {
      const error = new Error('Update failed');
      mockClientManager.executeWithProtection.mockRejectedValue(error);

      const params: UpdateTraceParams = {
        traceId: 'trace-123',
        output: { response: 'test' }
      };

      const result = await traceManager.updateTrace(params);

      expect(result).toBe(false);
    });

    it('should handle undefined values correctly', async () => {
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());
      mockClient.updateTrace.mockResolvedValue(undefined);

      const params: UpdateTraceParams = {
        traceId: 'trace-123',
        output: undefined,
        metadata: undefined
      };

      const result = await traceManager.updateTrace(params);

      expect(result).toBe(true);
      expect(mockClient.updateTrace).toHaveBeenCalledWith(
        'trace-123',
        expect.not.objectContaining({
          output: expect.anything(),
          metadata: expect.anything()
        })
      );
    });
  });

  describe('feedback logging', () => {
    it('should log feedback successfully with all parameters', async () => {
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());
      mockClient.logFeedbackScore.mockResolvedValue(undefined);

      const params: LogFeedbackParams = {
        traceId: 'trace-123',
        score: 0.85,
        name: 'helpfulness',
        reason: 'Very helpful response'
      };

      const result = await traceManager.logFeedback(params);

      expect(result).toBe(true);
      expect(mockClient.logFeedbackScore).toHaveBeenCalledWith(
        'trace-123',
        {
          name: 'helpfulness',
          value: 0.85,
          reason: 'Very helpful response'
        }
      );
    });

    it('should log feedback with default name', async () => {
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());
      mockClient.logFeedbackScore.mockResolvedValue(undefined);

      const params: LogFeedbackParams = {
        traceId: 'trace-456',
        score: 0.9
      };

      const result = await traceManager.logFeedback(params);

      expect(result).toBe(true);
      expect(mockClient.logFeedbackScore).toHaveBeenCalledWith(
        'trace-456',
        {
          name: 'quality',
          value: 0.9,
          reason: undefined
        }
      );
    });

    it('should sanitize sensitive data in reason', async () => {
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());
      mockClient.logFeedbackScore.mockResolvedValue(undefined);

      const params: LogFeedbackParams = {
        traceId: 'trace-789',
        score: 0.7,
        name: 'accuracy',
        reason: 'Contact john.doe@company.com or call 555-123-4567 for verification'
      };

      const result = await traceManager.logFeedback(params);

      expect(result).toBe(true);
      expect(mockClient.logFeedbackScore).toHaveBeenCalledWith(
        'trace-789',
        expect.objectContaining({
          reason: 'Contact [EMAIL] or call [PHONE] for verification'
        })
      );
    });

    it('should handle client not ready', async () => {
      mockClientManager.isReady.mockReturnValue(false);

      const params: LogFeedbackParams = {
        traceId: 'trace-123',
        score: 0.8
      };

      const result = await traceManager.logFeedback(params);

      expect(result).toBe(false);
      expect(mockClient.logFeedbackScore).not.toHaveBeenCalled();
    });

    it('should handle feedback logging failure gracefully', async () => {
      const error = new Error('Feedback failed');
      mockClientManager.executeWithProtection.mockRejectedValue(error);

      const params: LogFeedbackParams = {
        traceId: 'trace-123',
        score: 0.8
      };

      const result = await traceManager.logFeedback(params);

      expect(result).toBe(false);
    });
  });

  describe('data sanitization', () => {
    it('should sanitize email addresses', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: { text: 'Email me at john.doe@example.com' }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: { text: 'Email me at [EMAIL]' }
        })
      );
    });

    it('should sanitize phone numbers', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: { text: 'Call 555-123-4567 or 555.987.6543' }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: { text: 'Call [PHONE] or [PHONE]' }
        })
      );
    });

    it('should sanitize credit card numbers', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: { text: 'Card: 1234-5678-9012-3456' }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: { text: 'Card: [CARD]' }
        })
      );
    });

    it('should sanitize SSN patterns', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: { text: 'SSN: 123-45-6789' }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: { text: 'SSN: [SSN]' }
        })
      );
    });

    it('should sanitize API keys and tokens', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: { text: 'Token: sk-1234567890abcdef1234567890abcdef' }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: { text: 'Token: sk-[TOKEN]' }
        })
      );
    });

    it('should handle nested objects', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: {
          user: {
            contact: {
              email: 'user@example.com',
              phone: '555-123-4567'
            }
          }
        }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            user: {
              contact: {
                email: '[REDACTED]',
                phone: '[REDACTED]'
              }
            }
          }
        })
      );
    });

    it('should handle arrays', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: {
          contacts: [
            'john@example.com',
            'jane@company.com'
          ]
        }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            contacts: ['[EMAIL]', '[EMAIL]']
          }
        })
      );
    });

    it('should handle sensitive keys in object properties', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: {
          email: 'user@example.com',
          password: 'secret123',
          api_key: 'sk-abcdef123456',
          normal_field: 'safe data'
        }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            email: '[REDACTED]',
            password: '[REDACTED]',
            api_key: '[REDACTED]',
            normal_field: 'safe data'
          }
        })
      );
    });

    it('should handle null and undefined values', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: {
          nullValue: null,
          undefinedValue: undefined,
          emptyString: '',
          normalValue: 'test'
        }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            nullValue: null,
            undefinedValue: undefined,
            emptyString: '',
            normalValue: 'test'
          }
        })
      );
    });
  });

  describe('sensitive key management', () => {
    it('should add new sensitive keys', () => {
      const initialKeys = traceManager.getSensitiveKeys();

      traceManager.addSensitiveKeys(['custom_secret', 'internal_id']);

      const updatedKeys = traceManager.getSensitiveKeys();
      expect(updatedKeys).toContain('custom_secret');
      expect(updatedKeys).toContain('internal_id');
      expect(updatedKeys.length).toBe(initialKeys.length + 2);
    });

    it('should remove sensitive keys', () => {
      traceManager.addSensitiveKeys(['temp_key']);
      expect(traceManager.getSensitiveKeys()).toContain('temp_key');

      traceManager.removeSensitiveKeys(['temp_key']);

      expect(traceManager.getSensitiveKeys()).not.toContain('temp_key');
    });

    it('should apply custom sensitive keys during sanitization', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      traceManager.addSensitiveKeys(['custom_secret']);

      await traceManager.createTrace({
        name: 'test',
        input: {
          custom_secret: 'sensitive_data',
          normal_field: 'safe_data'
        }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            custom_secret: '[REDACTED]',
            normal_field: 'safe_data'
          }
        })
      );
    });
  });

  describe('metrics tracking', () => {
    it('should track metrics correctly', async () => {
      mockClient.trace.mockResolvedValue('test-id');

      // Successful traces
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());
      await traceManager.createTrace({ name: 'success-1' });
      await traceManager.createTrace({ name: 'success-2' });

      // Failed trace
      mockClientManager.executeWithProtection.mockImplementationOnce(() => {
        throw new Error('Test error');
      });
      await traceManager.createTrace({ name: 'failed-1' });

      const metrics = traceManager.getMetrics();
      expect(metrics.totalTraces).toBe(3);
      expect(metrics.successfulTraces).toBe(2);
      expect(metrics.failedTraces).toBe(1);
      expect(metrics.averageResponseTime).toBeGreaterThan(0);
    });

    it('should reset metrics correctly', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({ name: 'test' });

      let metrics = traceManager.getMetrics();
      expect(metrics.totalTraces).toBe(1);

      traceManager.resetMetrics();

      metrics = traceManager.getMetrics();
      expect(metrics.totalTraces).toBe(0);
      expect(metrics.successfulTraces).toBe(0);
      expect(metrics.failedTraces).toBe(0);
      expect(metrics.averageResponseTime).toBe(0);
      expect(metrics.circuitBreakerTrips).toBe(0);
    });

    it('should calculate average response time correctly', async () => {
      mockClient.trace.mockResolvedValue('test-id');

      // Mock different response times
      let callCount = 0;
      mockClientManager.executeWithProtection.mockImplementation(async (fn) => {
        const delay = [100, 200, 300][callCount++];
        await new Promise(resolve => setTimeout(resolve, delay));
        return fn();
      });

      await traceManager.createTrace({ name: 'test-1' });
      await traceManager.createTrace({ name: 'test-2' });
      await traceManager.createTrace({ name: 'test-3' });

      const metrics = traceManager.getMetrics();
      expect(metrics.averageResponseTime).toBeGreaterThan(100);
      expect(metrics.averageResponseTime).toBeLessThan(300);
    });
  });

  describe('flush operations', () => {
    it('should flush successfully', async () => {
      mockClientManager.flush.mockResolvedValue(undefined);

      await expect(traceManager.flush()).resolves.toBeUndefined();
      expect(mockClientManager.flush).toHaveBeenCalledOnce();
    });

    it('should handle flush failure', async () => {
      const error = new Error('Flush failed');
      mockClientManager.flush.mockRejectedValue(error);

      await expect(traceManager.flush()).rejects.toThrow('Flush failed');
    });
  });

  describe('edge cases', () => {
    it('should handle non-string values in sanitization', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: {
          number: 12345,
          boolean: true,
          object: { nested: 'value' },
          array: [1, 2, 3]
        }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            number: 12345,
            boolean: true,
            object: { nested: 'value' },
            array: [1, 2, 3]
          }
        })
      );
    });

    it('should handle client unavailable error', async () => {
      mockClientManager.getClient.mockReturnValue(null);
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      const result = await traceManager.createTrace({ name: 'test' });

      expect(result).toBeNull();
    });

    it('should handle empty and whitespace-only strings', async () => {
      mockClient.trace.mockResolvedValue('test-id');
      mockClientManager.executeWithProtection.mockImplementation(fn => fn());

      await traceManager.createTrace({
        name: 'test',
        input: {
          empty: '',
          whitespace: '   ',
          tabs: '\t\t',
          newlines: '\n\n'
        }
      });

      expect(mockClient.trace).toHaveBeenCalledWith(
        expect.objectContaining({
          input: {
            empty: '',
            whitespace: '   ',
            tabs: '\t\t',
            newlines: '\n\n'
          }
        })
      );
    });
  });
});