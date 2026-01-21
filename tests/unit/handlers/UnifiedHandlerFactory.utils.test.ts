import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  validateCustomHandlerArguments,
  executeHandlerWithMiddleware,
  formatHandlerResult,
  handleCustomHandlerError,
  executeWithMiddleware,
  getCacheKey,
  recordMetrics,
} from '../../../src/electron/handlers/UnifiedHandlerFactory.utils';
import { IpcErrorCode } from '../../../src/utils/ipcErrorHandler';
import { logger } from '../../../src/utils/logger';
import { MetricsUtils } from '../../../src/utils/MetricsUtils';

// Mock dependencies
vi.mock('../../../src/utils/logger');
vi.mock('../../../src/utils/MetricsUtils', () => ({
  MetricsUtils: {
    recordMetric: vi.fn(),
  },
}));
vi.mock('../../../src/utils/ipcErrorHandler', () => ({
  createSuccessResult: vi.fn((data) => ({ success: true, data })),
  createErrorResult: vi.fn((error, code, context) => ({
    success: false,
    error,
    code,
    context,
  })),
  IpcErrorCode: {
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
  },
}));

describe('UnifiedHandlerFactory.utils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('validateCustomHandlerArguments', () => {
    it('should return null when validation passes', async () => {
      const args = ['test', 123];
      const options = {
        validateParams: vi.fn(() => true),
        requiredParams: ['param1', 'param2'],
        context: 'TestContext',
        operation: 'TestOperation',
      };

      const result = await validateCustomHandlerArguments(args, options);

      expect(result).toBeNull();
      expect(options.validateParams).toHaveBeenCalledWith(args);
    });

    it('should return error when custom validation fails', async () => {
      const args = ['invalid'];
      const options = {
        validateParams: vi.fn(() => false),
        context: 'TestContext',
        operation: 'TestOperation',
      };

      const result = await validateCustomHandlerArguments(args, options);

      expect(result).toEqual({
        success: false,
        error: 'Invalid parameters for TestOperation',
        code: 'VALIDATION_ERROR',
        context: 'TestContext',
      });
    });

    it('should return error when required parameters are missing', async () => {
      const args = ['value1']; // Missing second param
      const options = {
        requiredParams: ['param1', 'param2'],
        context: 'TestContext',
        operation: 'TestOperation',
      };

      const result = await validateCustomHandlerArguments(args, options);

      expect(result).toEqual({
        success: false,
        error: 'Missing required parameters: 1',
        code: 'VALIDATION_ERROR',
        context: 'TestContext',
      });
    });

    it('should handle undefined arguments correctly', async () => {
      const args = [undefined, 'defined'];
      const options = {
        requiredParams: ['param1', 'param2'],
        context: 'TestContext',
        operation: 'TestOperation',
      };

      const result = await validateCustomHandlerArguments(args, options);

      expect(result).toEqual({
        success: false,
        error: 'Missing required parameters: 0',
        code: 'VALIDATION_ERROR',
        context: 'TestContext',
      });
    });
  });

  describe('executeHandlerWithMiddleware', () => {
    it('should execute handler when no middleware provided', async () => {
      const handler = vi.fn(async () => 'result');
      const args = ['arg1', 'arg2'];
      const context = { eventName: 'test', args, startTime: Date.now() };

      const result = await executeHandlerWithMiddleware(handler, args, context, []);

      expect(result).toBe('result');
      expect(handler).toHaveBeenCalledWith('arg1', 'arg2');
    });

    it('should execute middleware chain in correct order', async () => {
      const executionOrder: string[] = [];
      const handler = vi.fn(async () => {
        executionOrder.push('handler');
        return 'result';
      });

      const middleware1 = vi.fn(async (ctx, next) => {
        executionOrder.push('middleware1-before');
        const result = await next();
        executionOrder.push('middleware1-after');
        return result;
      });

      const middleware2 = vi.fn(async (ctx, next) => {
        executionOrder.push('middleware2-before');
        const result = await next();
        executionOrder.push('middleware2-after');
        return result;
      });

      const args = ['arg'];
      const context = { eventName: 'test', args, startTime: Date.now() };

      const result = await executeHandlerWithMiddleware(
        handler,
        args,
        context,
        [middleware1, middleware2]
      );

      expect(result).toBe('result');
      expect(executionOrder).toEqual([
        'middleware1-before',
        'middleware2-before',
        'handler',
        'middleware2-after',
        'middleware1-after',
      ]);
    });

    it('should handle middleware errors', async () => {
      const handler = vi.fn(async () => 'result');
      const errorMiddleware = vi.fn(async () => {
        throw new Error('Middleware error');
      });

      const args = ['arg'];
      const context = { eventName: 'test', args, startTime: Date.now() };

      await expect(
        executeHandlerWithMiddleware(handler, args, context, [errorMiddleware])
      ).rejects.toThrow('Middleware error');

      expect(handler).not.toHaveBeenCalled();
    });

    it('should pass context through middleware chain', async () => {
      const handler = vi.fn(async () => 'result');
      const middleware = vi.fn(async (ctx, next) => {
        expect(ctx).toEqual(expect.objectContaining({
          eventName: 'test',
          args: ['arg'],
        }));
        return next();
      });

      const args = ['arg'];
      const context = { eventName: 'test', args, startTime: Date.now() };

      await executeHandlerWithMiddleware(handler, args, context, [middleware]);

      expect(middleware).toHaveBeenCalled();
    });
  });

  describe('formatHandlerResult', () => {
    it('should return ServiceResult as-is if already formatted', () => {
      const serviceResult = { success: true, data: 'test' };

      const result = formatHandlerResult(serviceResult);

      expect(result).toBe(serviceResult);
    });

    it('should convert raw result to ServiceResult', () => {
      const rawResult = { value: 'test' };

      const result = formatHandlerResult(rawResult);

      expect(result).toEqual({ success: true, data: rawResult });
    });

    it('should handle null result', () => {
      const result = formatHandlerResult(null);

      expect(result).toEqual({ success: true, data: null });
    });

    it('should handle undefined result', () => {
      const result = formatHandlerResult(undefined);

      expect(result).toEqual({ success: true, data: undefined });
    });

    it('should handle string result', () => {
      const result = formatHandlerResult('test string');

      expect(result).toEqual({ success: true, data: 'test string' });
    });

    it('should handle array result', () => {
      const arrayResult = [1, 2, 3];

      const result = formatHandlerResult(arrayResult);

      expect(result).toEqual({ success: true, data: arrayResult });
    });
  });

  describe('handleCustomHandlerError', () => {
    it('should handle Error instance correctly', () => {
      const error = new Error('Test error');
      const result = handleCustomHandlerError(error, 'TestContext', 'TestOp', false);

      expect(result).toEqual({
        success: false,
        error: 'Test error',
        code: 'INTERNAL_ERROR',
        context: 'TestContext',
      });
      expect(logger.error).toHaveBeenCalledWith(
        'TestContext - TestOp failed:',
        { error }
      );
    });

    it('should handle string error', () => {
      const error = 'String error';
      const result = handleCustomHandlerError(error, 'TestContext', 'TestOp', false);

      expect(result).toEqual({
        success: false,
        error: 'String error',
        code: 'INTERNAL_ERROR',
        context: 'TestContext',
      });
    });

    it('should handle unknown error type', () => {
      const error = { weird: 'object' };
      const result = handleCustomHandlerError(error, 'TestContext', 'TestOp', false);

      expect(result).toEqual({
        success: false,
        error: 'Unknown error occurred',
        code: 'INTERNAL_ERROR',
        context: 'TestContext',
      });
    });

    it('should record metrics when enabled', () => {
      const error = new Error('Test error');

      handleCustomHandlerError(error, 'TestContext', 'TestOp', true);

      expect(MetricsUtils.recordMetric).toHaveBeenCalledWith(
        'TestContext.TestOp',
        {
          success: false,
          error: 'Error: Test error',
        }
      );
    });

    it('should not record metrics when disabled', () => {
      const error = new Error('Test error');

      handleCustomHandlerError(error, 'TestContext', 'TestOp', false);

      expect(MetricsUtils.recordMetric).not.toHaveBeenCalled();
    });
  });

  describe('executeWithMiddleware', () => {
    it('should execute handler directly when no middleware', async () => {
      const handler = vi.fn(async (a, b) => a + b);
      const context = { eventName: 'test', args: [], startTime: Date.now() };

      const result = await executeWithMiddleware(handler, [], context, 2, 3);

      expect(result).toBe(5);
      expect(handler).toHaveBeenCalledWith(2, 3);
    });

    it('should execute middleware chain with args', async () => {
      const handler = vi.fn(async (a, b) => a + b);
      const middleware = vi.fn(async (ctx, next) => {
        const result = await next();
        return result * 2;
      });
      const context = { eventName: 'test', args: [2, 3], startTime: Date.now() };

      const result = await executeWithMiddleware(handler, [middleware], context, 2, 3);

      expect(result).toBe(10); // (2 + 3) * 2
      expect(handler).toHaveBeenCalledWith(2, 3);
    });
  });

  describe('getCacheKey', () => {
    it('should generate consistent cache key for same inputs', () => {
      const eventName = 'test:event';
      const args = ['arg1', { nested: 'value' }, 123];

      const key1 = getCacheKey(eventName, args);
      const key2 = getCacheKey(eventName, args);

      expect(key1).toBe(key2);
      expect(key1).toContain('test:event');
    });

    it('should generate different keys for different args', () => {
      const eventName = 'test:event';
      const args1 = ['arg1'];
      const args2 = ['arg2'];

      const key1 = getCacheKey(eventName, args1);
      const key2 = getCacheKey(eventName, args2);

      expect(key1).not.toBe(key2);
    });

    it('should handle empty args', () => {
      const key = getCacheKey('test:event', []);

      expect(key).toBe('test:event:[]');
    });

    it('should handle complex nested objects', () => {
      const args = [{ a: { b: { c: 'deep' } } }];

      const key = getCacheKey('test:event', args);

      expect(key).toContain('deep');
    });
  });

  describe('recordMetrics', () => {
    it('should record successful operation metrics', () => {
      const context = {
        eventName: 'test:operation',
        args: [],
        startTime: Date.now() - 100,
      };
      const result = { success: true, data: 'test' };

      recordMetrics(context, result);

      expect(MetricsUtils.recordMetric).toHaveBeenCalledWith(
        'test:operation',
        expect.objectContaining({
          success: true,
          duration: expect.any(Number),
        })
      );
    });

    it('should record failed operation metrics', () => {
      const context = {
        eventName: 'test:operation',
        args: [],
        startTime: Date.now() - 50,
      };
      const result = { success: false, error: 'Failed' };

      recordMetrics(context, result);

      expect(MetricsUtils.recordMetric).toHaveBeenCalledWith(
        'test:operation',
        expect.objectContaining({
          success: false,
          duration: expect.any(Number),
        })
      );
    });

    it('should handle missing success field', () => {
      const context = {
        eventName: 'test:operation',
        args: [],
        startTime: Date.now() - 25,
      };
      const result = { data: 'test' };

      recordMetrics(context, result);

      expect(MetricsUtils.recordMetric).toHaveBeenCalledWith(
        'test:operation',
        expect.objectContaining({
          success: true,
          duration: expect.any(Number),
        })
      );
    });

    it('should calculate correct duration', () => {
      const startTime = Date.now() - 150;
      const context = {
        eventName: 'test:operation',
        args: [],
        startTime,
      };
      const result = { success: true };

      recordMetrics(context, result);

      const callArgs = (MetricsUtils.recordMetric as any).mock.calls[0][1];
      expect(callArgs.duration).toBeGreaterThanOrEqual(150);
      expect(callArgs.duration).toBeLessThan(200);
    });
  });
});