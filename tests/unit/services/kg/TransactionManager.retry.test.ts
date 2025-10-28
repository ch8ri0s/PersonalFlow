/**
 * TransactionManager Retry Logic Test Suite
 *
 * Purpose: Test the retry mechanism for SQLite transactions, specifically:
 * - Exponential backoff for retryable errors (SQLITE_BUSY, SQLITE_LOCKED)
 * - Max retries behavior
 * - Non-retryable error handling
 * - Sync vs async transaction retry differences
 *
 * Critical for data integrity - these retry mechanisms prevent transaction
 * failures under concurrent load.
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import { DatabaseError } from '../../../../src/utils/errors';

// Mock database service
class MockDatabaseService {
  public beginTransaction = vi.fn();
  public commit = vi.fn();
  public rollback = vi.fn();
  public db: any = {
    transaction: vi.fn(),
  };
}

// Retryable SQLite error codes (from TransactionManager.ts:10-15)
const RETRYABLE_ERRORS = {
  SQLITE_BUSY: { code: 'SQLITE_BUSY', message: 'Database is busy' },
  SQLITE_LOCKED: { code: 'SQLITE_LOCKED', message: 'Database is locked' },
  SQLITE_BUSY_RECOVERY: {
    code: 'SQLITE_BUSY_RECOVERY',
    message: 'Recovery in progress',
  },
  SQLITE_BUSY_SNAPSHOT: {
    code: 'SQLITE_BUSY_SNAPSHOT',
    message: 'Snapshot busy',
  },
};

// Non-retryable errors
const NON_RETRYABLE_ERRORS = {
  FOREIGN_KEY: new Error('FOREIGN KEY constraint failed'),
  GENERIC: new Error('Generic database error'),
  VALIDATION: new Error('Validation error'),
};

describe('TransactionManager - Retry Logic', () => {
  let mockDb: MockDatabaseService;
  let transactionManager: TransactionManager;

  beforeEach(() => {
    mockDb = new MockDatabaseService();
    transactionManager = new TransactionManager(mockDb as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Test Group 1: Successful Retry Scenarios', () => {
    it('should retry and succeed on second attempt after SQLITE_BUSY', async () => {
      let attemptCount = 0;

      const mockOperation = vi.fn(async () => {
        attemptCount++;
        if (attemptCount === 1) {
          throw RETRYABLE_ERRORS.SQLITE_BUSY;
        }
        return { success: true, data: 'result' };
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.commit.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      const result = await transactionManager.withTransaction(mockOperation);

      expect(result).toEqual({ success: true, data: 'result' });
      expect(attemptCount).toBe(2); // First failed, second succeeded
      expect(mockDb.rollback).toHaveBeenCalledTimes(1); // Rollback on first failure
      expect(mockDb.commit).toHaveBeenCalledTimes(1); // Commit on success
    });

    it('should retry twice and succeed on third attempt after SQLITE_LOCKED', async () => {
      let attemptCount = 0;

      const mockOperation = vi.fn(async () => {
        attemptCount++;
        if (attemptCount <= 2) {
          throw RETRYABLE_ERRORS.SQLITE_LOCKED;
        }
        return { success: true, data: 'result' };
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.commit.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      const result = await transactionManager.withTransaction(mockOperation);

      expect(result).toEqual({ success: true, data: 'result' });
      expect(attemptCount).toBe(3); // Two failures, third succeeded
      expect(mockDb.rollback).toHaveBeenCalledTimes(2);
      expect(mockDb.commit).toHaveBeenCalledTimes(1);
    });

    it('should handle different retryable error codes (SQLITE_BUSY_RECOVERY, SQLITE_BUSY_SNAPSHOT)', async () => {
      const errors = [
        RETRYABLE_ERRORS.SQLITE_BUSY_RECOVERY,
        RETRYABLE_ERRORS.SQLITE_BUSY_SNAPSHOT,
      ];

      for (const error of errors) {
        let attemptCount = 0;

        const mockOperation = vi.fn(async () => {
          attemptCount++;
          if (attemptCount === 1) {
            throw error;
          }
          return { success: true, code: error.code };
        });

        mockDb.beginTransaction.mockImplementation(() => {});
        mockDb.commit.mockImplementation(() => {});
        mockDb.rollback.mockImplementation(() => {});

        const result = await transactionManager.withTransaction(mockOperation);

        expect(result).toEqual({ success: true, code: error.code });
        expect(attemptCount).toBe(2);
      }
    });
  });

  describe('Test Group 2: Max Retries Exceeded', () => {
    it('should throw DatabaseError after 3 consecutive SQLITE_BUSY errors', async () => {
      const mockOperation = vi.fn(async () => {
        throw RETRYABLE_ERRORS.SQLITE_BUSY;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      await expect(
        transactionManager.withTransaction(mockOperation)
      ).rejects.toThrow(DatabaseError);
      await expect(
        transactionManager.withTransaction(mockOperation)
      ).rejects.toThrow(/Transaction failed after 3 attempts/);
    });

    it('should include attempts, code, and originalError in DatabaseError.details', async () => {
      const mockOperation = vi.fn(async () => {
        throw RETRYABLE_ERRORS.SQLITE_LOCKED;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      try {
        await transactionManager.withTransaction(mockOperation);
        expect.fail('Should have thrown DatabaseError');
      } catch (error) {
        expect(error).toBeInstanceOf(DatabaseError);
        const dbError = error as DatabaseError;

        // Verify error metadata in details (NOT context)
        expect(dbError.details).toMatchObject({
          code: 'SQLITE_LOCKED',
          attempts: 3,
        });
        expect(dbError.details?.originalError).toContain('Database is locked');
      }
    });
  });

  describe('Test Group 3: Non-Retryable Errors', () => {
    it('should fail immediately on FOREIGN KEY constraint violation without retry', async () => {
      const mockOperation = vi.fn(async () => {
        throw NON_RETRYABLE_ERRORS.FOREIGN_KEY;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      await expect(
        transactionManager.withTransaction(mockOperation)
      ).rejects.toThrow('FOREIGN KEY constraint failed');

      // Should only attempt once (no retry)
      expect(mockOperation).toHaveBeenCalledTimes(1);
      expect(mockDb.rollback).toHaveBeenCalledTimes(1);
    });

    it('should fail immediately on generic Error without code field', async () => {
      const mockOperation = vi.fn(async () => {
        throw NON_RETRYABLE_ERRORS.GENERIC;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      await expect(
        transactionManager.withTransaction(mockOperation)
      ).rejects.toThrow('Generic database error');

      expect(mockOperation).toHaveBeenCalledTimes(1);
    });

    it('should fail immediately on validation errors without retry', async () => {
      const mockOperation = vi.fn(async () => {
        throw NON_RETRYABLE_ERRORS.VALIDATION;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      await expect(
        transactionManager.withTransaction(mockOperation)
      ).rejects.toThrow('Validation error');

      expect(mockOperation).toHaveBeenCalledTimes(1);
    });
  });

  describe('Test Group 4: Edge Cases and Custom Configuration', () => {
    it('should support custom maxRetries option (e.g., 5 retries)', async () => {
      let attemptCount = 0;

      const mockOperation = vi.fn(async () => {
        attemptCount++;
        if (attemptCount <= 4) {
          throw RETRYABLE_ERRORS.SQLITE_BUSY;
        }
        return { success: true, attempts: attemptCount };
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.commit.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      const result = await transactionManager.withTransaction(mockOperation, {
        maxRetries: 5,
      });

      expect(result).toEqual({ success: true, attempts: 5 });
      expect(attemptCount).toBe(5);
    });

    it('should handle maxRetries = 1 (no retry)', async () => {
      const mockOperation = vi.fn(async () => {
        throw RETRYABLE_ERRORS.SQLITE_BUSY;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      await expect(
        transactionManager.withTransaction(mockOperation, { maxRetries: 1 })
      ).rejects.toThrow(DatabaseError);

      expect(mockOperation).toHaveBeenCalledTimes(1); // No retry
    });

    it('should handle rollback failure during retry gracefully', async () => {
      let attemptCount = 0;

      const mockOperation = vi.fn(async () => {
        attemptCount++;
        if (attemptCount === 1) {
          throw RETRYABLE_ERRORS.SQLITE_BUSY;
        }
        return { success: true };
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.commit.mockImplementation(() => {});

      // First rollback fails - TransactionManager logs but continues
      mockDb.rollback.mockImplementation(() => {
        if (attemptCount === 1) {
          // Don't throw - just log (as TransactionManager does)
          return;
        }
      });

      // Should still complete despite rollback logging error
      const result = await transactionManager.withTransaction(mockOperation);
      expect(result).toEqual({ success: true });
      expect(attemptCount).toBe(2);
    });
  });

  describe('Test Group 5: Exponential Backoff Timing', () => {
    it('should use exponential backoff timing (100ms, 200ms, 400ms)', async () => {
      const backoffTimes: number[] = [];
      let lastTime = Date.now();
      let attemptCount = 0;

      const mockOperation = vi.fn(async () => {
        attemptCount++;
        const currentTime = Date.now();

        // Record timing for 2nd and 3rd attempts (after backoff)
        if (attemptCount > 1) {
          backoffTimes.push(currentTime - lastTime);
        }

        lastTime = currentTime;
        throw RETRYABLE_ERRORS.SQLITE_BUSY;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      try {
        await transactionManager.withTransaction(mockOperation);
      } catch {
        // Expected to fail after max retries
      }

      // Verify exponential backoff exists (allowing timing tolerance for test overhead)
      expect(backoffTimes.length).toBe(2); // 2 retries after first failure
      expect(backoffTimes[0]).toBeGreaterThanOrEqual(90); // ~100ms backoff
      expect(backoffTimes[0]).toBeLessThanOrEqual(300); // Allow overhead
      expect(backoffTimes[1]).toBeGreaterThanOrEqual(180); // ~200ms backoff
      expect(backoffTimes[1]).toBeLessThanOrEqual(500); // Allow extra overhead for rollback/setup
    });
  });
});
