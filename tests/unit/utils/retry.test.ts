import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  withRetry,
  withRetrySync,
  isRetryableError,
  calculateRetryDelay,
  RETRY_PRESETS,
} from '../../../src/utils/retry';
import { createRequestContext } from '../../../src/utils/requestContext';
import type { RequestContext } from '../../../src/types/RequestContext';

describe('Retry Logic', () => {
  let context: RequestContext;

  beforeEach(() => {
    context = createRequestContext('test:retry', 'test-user');
    vi.clearAllMocks();
  });

  describe('isRetryableError', () => {
    it('should identify SQLITE_BUSY as retryable', () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_BUSY';

      expect(isRetryableError(error, ['SQLITE_BUSY'])).toBe(true);
    });

    it('should identify SQLITE_LOCKED as retryable', () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_LOCKED';

      expect(isRetryableError(error, ['SQLITE_LOCKED'])).toBe(true);
    });

    it('should identify SQLITE_BUSY_SNAPSHOT as retryable', () => {
      const error: any = new Error('database snapshot is busy');
      error.code = 'SQLITE_BUSY_SNAPSHOT';

      expect(isRetryableError(error, ['SQLITE_BUSY_SNAPSHOT'])).toBe(true);
    });

    it('should not identify other errors as retryable', () => {
      const error: any = new Error('constraint violation');
      error.code = 'SQLITE_CONSTRAINT';

      expect(isRetryableError(error, ['SQLITE_BUSY', 'SQLITE_LOCKED'])).toBe(
        false
      );
    });

    it('should handle errors with message patterns', () => {
      const error = new Error('database is locked');

      expect(isRetryableError(error, ['database is locked'])).toBe(true);
    });

    it('should handle errors without code property', () => {
      const error = new Error('some error');

      expect(isRetryableError(error, ['SQLITE_BUSY'])).toBe(false);
    });
  });

  describe('calculateRetryDelay', () => {
    it('should calculate exponential backoff correctly', () => {
      const config = {
        initialDelay: 100,
        backoffMultiplier: 2,
        maxDelay: 1000,
      };

      expect(calculateRetryDelay(0, config)).toBe(100); // 100 * 2^0
      expect(calculateRetryDelay(1, config)).toBe(200); // 100 * 2^1
      expect(calculateRetryDelay(2, config)).toBe(400); // 100 * 2^2
      expect(calculateRetryDelay(3, config)).toBe(800); // 100 * 2^3
    });

    it('should respect maxDelay cap', () => {
      const config = {
        initialDelay: 100,
        backoffMultiplier: 2,
        maxDelay: 500,
      };

      expect(calculateRetryDelay(0, config)).toBe(100);
      expect(calculateRetryDelay(1, config)).toBe(200);
      expect(calculateRetryDelay(2, config)).toBe(400);
      expect(calculateRetryDelay(3, config)).toBe(500); // Capped at maxDelay
      expect(calculateRetryDelay(4, config)).toBe(500); // Capped at maxDelay
    });

    it('should handle different backoff multipliers', () => {
      const config = {
        initialDelay: 50,
        backoffMultiplier: 3,
        maxDelay: 10000,
      };

      expect(calculateRetryDelay(0, config)).toBe(50); // 50 * 3^0
      expect(calculateRetryDelay(1, config)).toBe(150); // 50 * 3^1
      expect(calculateRetryDelay(2, config)).toBe(450); // 50 * 3^2
    });
  });

  describe('RETRY_PRESETS', () => {
    it('should have FAST preset', () => {
      expect(RETRY_PRESETS.FAST).toEqual({
        maxAttempts: 3,
        initialDelay: 50,
        backoffMultiplier: 2,
        maxDelay: 500,
        retryableErrors: [
          'SQLITE_BUSY',
          'SQLITE_LOCKED',
          'SQLITE_BUSY_SNAPSHOT',
          'SQLITE_BUSY_RECOVERY',
        ],
      });
    });

    it('should have STANDARD preset', () => {
      expect(RETRY_PRESETS.STANDARD).toEqual({
        maxAttempts: 3,
        initialDelay: 100,
        backoffMultiplier: 2,
        maxDelay: 5000,
        retryableErrors: [
          'SQLITE_BUSY',
          'SQLITE_LOCKED',
          'SQLITE_BUSY_SNAPSHOT',
          'SQLITE_BUSY_RECOVERY',
        ],
      });
    });

    it('should have AGGRESSIVE preset', () => {
      expect(RETRY_PRESETS.AGGRESSIVE).toEqual({
        maxAttempts: 5,
        initialDelay: 200,
        backoffMultiplier: 2,
        maxDelay: 10000,
        retryableErrors: [
          'SQLITE_BUSY',
          'SQLITE_LOCKED',
          'SQLITE_BUSY_SNAPSHOT',
          'SQLITE_BUSY_RECOVERY',
        ],
      });
    });
  });

  describe('withRetry (async)', () => {
    it('should succeed on first attempt', async () => {
      const operation = vi.fn().mockResolvedValue('success');

      const result = await withRetry(operation, context);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should retry on SQLITE_BUSY error', async () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_BUSY';

      const operation = vi
        .fn()
        .mockRejectedValueOnce(error)
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce('success');

      const result = await withRetry(operation, context, RETRY_PRESETS.FAST);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(3);
    });

    it('should retry on SQLITE_LOCKED error', async () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_LOCKED';

      const operation = vi
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce('success');

      const result = await withRetry(operation, context);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it('should not retry on non-retryable errors', async () => {
      const error: any = new Error('constraint violation');
      error.code = 'SQLITE_CONSTRAINT';

      const operation = vi.fn().mockRejectedValue(error);

      await expect(withRetry(operation, context)).rejects.toThrow(
        'constraint violation'
      );
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should throw after max attempts', async () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_BUSY';

      const operation = vi.fn().mockRejectedValue(error);

      await expect(
        withRetry(operation, context, {
          maxAttempts: 3,
          initialDelay: 10,
          backoffMultiplier: 1,
          maxDelay: 100,
        })
      ).rejects.toThrow('database is locked');

      expect(operation).toHaveBeenCalledTimes(3);
    });

    it('should apply exponential backoff delays', async () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_BUSY';

      const operation = vi.fn().mockRejectedValue(error);
      const startTime = Date.now();

      try {
        await withRetry(operation, context, {
          maxAttempts: 3,
          initialDelay: 50,
          backoffMultiplier: 2,
          maxDelay: 500,
        });
      } catch {
        // Expected to fail
      }

      const elapsedTime = Date.now() - startTime;

      // Should have waited: 50ms + 100ms = 150ms minimum
      // Allow for some variance in timing
      expect(elapsedTime).toBeGreaterThanOrEqual(100);
      expect(operation).toHaveBeenCalledTimes(3);
    });

    it('should use custom retry config', async () => {
      const error: any = new Error('custom error');
      error.code = 'CUSTOM_ERROR';

      const operation = vi
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce('success');

      const result = await withRetry(operation, context, {
        maxAttempts: 5,
        initialDelay: 10,
        backoffMultiplier: 1,
        maxDelay: 100,
        retryableErrors: ['CUSTOM_ERROR'],
      });

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(2);
    });
  });

  describe('withRetrySync (synchronous)', () => {
    it('should succeed on first attempt', () => {
      const operation = vi.fn().mockReturnValue('success');

      const result = withRetrySync(operation, context);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should retry on SQLITE_BUSY error', () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_BUSY';

      const operation = vi
        .fn()
        .mockImplementationOnce(() => {
          throw error;
        })
        .mockImplementationOnce(() => {
          throw error;
        })
        .mockReturnValueOnce('success');

      const result = withRetrySync(operation, context, RETRY_PRESETS.FAST);

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(3);
    });

    it('should not retry on non-retryable errors', () => {
      const error: any = new Error('constraint violation');
      error.code = 'SQLITE_CONSTRAINT';

      const operation = vi.fn().mockImplementation(() => {
        throw error;
      });

      expect(() => withRetrySync(operation, context)).toThrow(
        'constraint violation'
      );
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should throw after max attempts', () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_BUSY';

      const operation = vi.fn().mockImplementation(() => {
        throw error;
      });

      expect(() =>
        withRetrySync(operation, context, {
          maxAttempts: 3,
          initialDelay: 5,
          backoffMultiplier: 1,
          maxDelay: 50,
        })
      ).toThrow('database is locked');

      expect(operation).toHaveBeenCalledTimes(3);
    });

    it('should handle different return types', () => {
      const operation1 = vi.fn().mockReturnValue(42);
      const operation2 = vi.fn().mockReturnValue({ key: 'value' });
      const operation3 = vi.fn().mockReturnValue(true);

      expect(withRetrySync(operation1, context)).toBe(42);
      expect(withRetrySync(operation2, context)).toEqual({ key: 'value' });
      expect(withRetrySync(operation3, context)).toBe(true);
    });
  });

  describe('Real-world SQLite scenarios', () => {
    it('should handle concurrent write contention', async () => {
      let attemptCount = 0;
      const operation = vi.fn().mockImplementation(() => {
        attemptCount++;
        if (attemptCount < 3) {
          const error: any = new Error('database is locked');
          error.code = 'SQLITE_BUSY';
          throw error;
        }
        return { id: '123', data: 'inserted' };
      });

      const result = await withRetry(operation, context);

      expect(result).toEqual({ id: '123', data: 'inserted' });
      expect(attemptCount).toBe(3);
    });

    it('should handle snapshot busy errors during read transactions', async () => {
      const error: any = new Error('database snapshot is busy');
      error.code = 'SQLITE_BUSY_SNAPSHOT';

      const operation = vi
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce([{ id: '1' }, { id: '2' }]);

      const result = await withRetry(operation, context);

      expect(result).toEqual([{ id: '1' }, { id: '2' }]);
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it('should handle recovery mode busy errors', async () => {
      const error: any = new Error('database is busy during recovery');
      error.code = 'SQLITE_BUSY_RECOVERY';

      const operation = vi
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce('recovered');

      const result = await withRetry(operation, context);

      expect(result).toBe('recovered');
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it('should not retry constraint violations', async () => {
      const error: any = new Error('UNIQUE constraint failed');
      error.code = 'SQLITE_CONSTRAINT';

      const operation = vi.fn().mockRejectedValue(error);

      await expect(withRetry(operation, context)).rejects.toThrow(
        'UNIQUE constraint failed'
      );
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should not retry foreign key violations', async () => {
      const error: any = new Error('FOREIGN KEY constraint failed');
      error.code = 'SQLITE_CONSTRAINT_FOREIGNKEY';

      const operation = vi.fn().mockRejectedValue(error);

      await expect(withRetry(operation, context)).rejects.toThrow(
        'FOREIGN KEY constraint failed'
      );
      expect(operation).toHaveBeenCalledTimes(1);
    });
  });

  describe('Edge cases', () => {
    it('should handle operations that throw non-Error objects', async () => {
      const operation = vi.fn().mockRejectedValue('string error');

      await expect(withRetry(operation, context)).rejects.toBe('string error');
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should handle operations that return undefined', async () => {
      const operation = vi.fn().mockResolvedValue(undefined);

      const result = await withRetry(operation, context);

      expect(result).toBeUndefined();
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should handle operations that return null', async () => {
      const operation = vi.fn().mockResolvedValue(null);

      const result = await withRetry(operation, context);

      expect(result).toBeNull();
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it('should handle zero initial delay', async () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_BUSY';

      const operation = vi
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce('success');

      const result = await withRetry(operation, context, {
        maxAttempts: 2,
        initialDelay: 0,
        backoffMultiplier: 1,
        maxDelay: 0,
      });

      expect(result).toBe('success');
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it('should handle maxAttempts of 1 (no retry)', async () => {
      const error: any = new Error('database is locked');
      error.code = 'SQLITE_BUSY';

      const operation = vi.fn().mockRejectedValue(error);

      await expect(
        withRetry(operation, context, {
          maxAttempts: 1,
          initialDelay: 10,
          backoffMultiplier: 1,
          maxDelay: 100,
        })
      ).rejects.toThrow('database is locked');

      expect(operation).toHaveBeenCalledTimes(1);
    });
  });
});
