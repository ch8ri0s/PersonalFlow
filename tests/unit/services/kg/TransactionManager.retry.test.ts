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
    // Fake timers so the real exponential backoff sleeps
    // (Math.pow(2, attempts) * 100 ms) never elapse in wall-clock time.
    // Each retrying call drains them via vi.runAllTimersAsync().
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('Test Group 1: Successful Retry Scenarios', () => {
    it('serializes overlapping async transactions on the shared connection', async () => {
      const events: string[] = [];
      let finishFirst!: () => void;
      const firstGate = new Promise<void>((resolve) => {
        finishFirst = resolve;
      });
      mockDb.beginTransaction.mockImplementation(() => events.push('begin'));
      mockDb.commit.mockImplementation(() => events.push('commit'));
      mockDb.rollback.mockImplementation(() => events.push('rollback'));

      const first = transactionManager.withTransaction(async () => {
        events.push('first-start');
        await firstGate;
        events.push('first-end');
      });
      const second = transactionManager.withTransaction(async () => {
        events.push('second-start');
      });

      // Let the first transaction enter and yield before checking the queue.
      await Promise.resolve();
      await Promise.resolve();
      expect(events).toEqual(['begin', 'first-start']);

      finishFirst();
      await Promise.all([first, second]);
      expect(events).toEqual([
        'begin',
        'first-start',
        'first-end',
        'commit',
        'begin',
        'second-start',
        'commit',
      ]);
    });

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

      const resultPromise = transactionManager.withTransaction(mockOperation);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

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

      const resultPromise = transactionManager.withTransaction(mockOperation);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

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

        const resultPromise = transactionManager.withTransaction(mockOperation);
        await vi.runAllTimersAsync();
        const result = await resultPromise;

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

      // Attach the rejection expectation BEFORE draining timers so the
      // promise never rejects without a handler (avoids unhandled-rejection
      // noise while vi.runAllTimersAsync fires the backoff timers).
      const p1 = transactionManager.withTransaction(mockOperation);
      const a1 = expect(p1).rejects.toThrow(DatabaseError);
      await vi.runAllTimersAsync();
      await a1;

      const p2 = transactionManager.withTransaction(mockOperation);
      const a2 = expect(p2).rejects.toThrow(
        /Transaction failed after 3 attempts/
      );
      await vi.runAllTimersAsync();
      await a2;
    });

    it('should include attempts, code, and originalError in DatabaseError.details', async () => {
      const mockOperation = vi.fn(async () => {
        throw RETRYABLE_ERRORS.SQLITE_LOCKED;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      // Capture the rejection synchronously so it has a handler while the
      // backoff timers drain (no unhandled-rejection noise).
      const caught = transactionManager
        .withTransaction(mockOperation)
        .then(() => undefined)
        .catch((e: unknown) => e);
      await vi.runAllTimersAsync();
      const settled = await caught;
      try {
        if (settled === undefined) {
          expect.fail('Should have thrown DatabaseError');
        }
        throw settled;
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

      const resultPromise = transactionManager.withTransaction(mockOperation, {
        maxRetries: 5,
      });
      await vi.runAllTimersAsync();
      const result = await resultPromise;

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

    it('keeps a BUSY COMMIT retryable when the rollback after it throws', async () => {
      const mockOperation = vi.fn(async () => ({ success: true }));

      mockDb.beginTransaction.mockImplementation(() => {});
      // First COMMIT fails with BUSY; the second attempt commits.
      mockDb.commit
        .mockImplementationOnce(() => {
          throw RETRYABLE_ERRORS.SQLITE_BUSY;
        })
        .mockImplementation(() => {});
      // The rollback after the failed COMMIT throws too. Its error must not
      // replace the BUSY error, or the retry decision loses the SQLite code.
      mockDb.rollback.mockImplementationOnce(() => {
        throw new Error('No active transaction to rollback');
      });

      const resultPromise = transactionManager.withTransaction(mockOperation);
      await vi.runAllTimersAsync();
      const result = await resultPromise;

      expect(result).toEqual({ success: true });
      expect(mockOperation).toHaveBeenCalledTimes(2);
      expect(mockDb.rollback).toHaveBeenCalledTimes(1);
    });

    it('surfaces the original error, not the rollback error, when both fail', async () => {
      const mockOperation = vi.fn(async () => {
        throw NON_RETRYABLE_ERRORS.GENERIC;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {
        throw new Error('No active transaction to rollback');
      });

      await expect(
        transactionManager.withTransaction(mockOperation)
      ).rejects.toThrow('Generic database error');
    });
  });

  describe('Test Group 5: Exponential Backoff Timing', () => {
    it('schedules exponential backoff delays (Math.pow(2, attempts) * 100 ms)', async () => {
      // Assert the SCHEDULED backoff delays under fake timers rather than
      // measuring wall-clock deltas (flaky under load). This stays
      // mutant-killable: changing the base (100) or multiplier (2) in
      // TransactionManager changes these exact values.
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

      const mockOperation = vi.fn(async () => {
        throw RETRYABLE_ERRORS.SQLITE_BUSY;
      });

      mockDb.beginTransaction.mockImplementation(() => {});
      mockDb.rollback.mockImplementation(() => {});

      const failingPromise = transactionManager.withTransaction(mockOperation);
      const assertion = expect(failingPromise).rejects.toThrow(DatabaseError);
      await vi.runAllTimersAsync();
      await assertion;

      // Backoff scheduled between the 3 attempts:
      //   after failure 1 (attempts=1): 2^1 * 100 = 200 ms
      //   after failure 2 (attempts=2): 2^2 * 100 = 400 ms
      // (No backoff after failure 3 — max retries reached.)
      const backoffDelays = setTimeoutSpy.mock.calls
        .map((call) => call[1])
        .filter(
          (delay): delay is number => typeof delay === 'number' && delay > 0
        );

      expect(backoffDelays).toEqual([200, 400]);
    });
  });
});
