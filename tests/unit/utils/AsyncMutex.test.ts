/**
 * Unit Tests for AsyncMutex
 * Validates Bug 8 fix: Concurrency control for Apple Contacts sync
 *
 * CRITICAL: These tests verify race conditions are prevented
 * Tests MUST use real async delays to validate actual concurrency behavior
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AsyncMutex } from '../../../src/utils/AsyncMutex';

describe('AsyncMutex - Bug 8 Fix Validation', () => {
  let mutex: AsyncMutex;

  beforeEach(() => {
    mutex = new AsyncMutex();
  });

  afterEach(() => {
    mutex.clear();
  });

  describe('Basic Locking', () => {
    it('should acquire and release lock', async () => {
      const release = await mutex.acquire('test-key');

      expect(mutex.isLocked('test-key')).toBe(true);

      release();

      expect(mutex.isLocked('test-key')).toBe(false);
    });

    it('should allow acquiring released lock', async () => {
      // First acquisition
      const release1 = await mutex.acquire('test-key');
      expect(mutex.isLocked('test-key')).toBe(true);

      release1();
      expect(mutex.isLocked('test-key')).toBe(false);

      // Second acquisition should succeed immediately
      const release2 = await mutex.acquire('test-key');
      expect(mutex.isLocked('test-key')).toBe(true);

      release2();
      expect(mutex.isLocked('test-key')).toBe(false);
    });

    it('should track multiple different keys independently', async () => {
      const release1 = await mutex.acquire('key-1');
      const release2 = await mutex.acquire('key-2');
      const release3 = await mutex.acquire('key-3');

      expect(mutex.isLocked('key-1')).toBe(true);
      expect(mutex.isLocked('key-2')).toBe(true);
      expect(mutex.isLocked('key-3')).toBe(true);

      release1();
      expect(mutex.isLocked('key-1')).toBe(false);
      expect(mutex.isLocked('key-2')).toBe(true);
      expect(mutex.isLocked('key-3')).toBe(true);

      release2();
      release3();
      expect(mutex.isLocked('key-1')).toBe(false);
      expect(mutex.isLocked('key-2')).toBe(false);
      expect(mutex.isLocked('key-3')).toBe(false);
    });

    it('should return release function immediately', async () => {
      const startTime = Date.now();
      const release = await mutex.acquire('test-key');
      const endTime = Date.now();

      expect(typeof release).toBe('function');
      expect(endTime - startTime).toBeLessThan(10); // Should be instant

      release();
    });
  });

  describe('Race Condition Prevention (CRITICAL - Bug 8)', () => {
    it('should prevent concurrent execution on same key', async () => {
      const executionOrder: number[] = [];
      let currentlyExecuting = 0;
      let maxConcurrent = 0;

      const operation = async (id: number) => {
        const release = await mutex.acquire('critical-section');

        try {
          currentlyExecuting++;
          maxConcurrent = Math.max(maxConcurrent, currentlyExecuting);

          executionOrder.push(id);
          await new Promise(resolve => setTimeout(resolve, 50)); // Simulate work
          executionOrder.push(-id); // Mark completion

          currentlyExecuting--;
        } finally {
          release();
        }
      };

      // Start 3 operations concurrently
      await Promise.all([
        operation(1),
        operation(2),
        operation(3)
      ]);

      // Verify sequential execution (no overlap)
      expect(maxConcurrent).toBe(1);
      expect(executionOrder.length).toBe(6);

      // Verify each operation completed before next started
      // Pattern should be: [1, -1, 2, -2, 3, -3] or similar permutation
      for (let i = 0; i < executionOrder.length; i += 2) {
        const start = executionOrder[i];
        const end = executionOrder[i + 1];
        expect(end).toBe(-start); // Completion marker matches start
      }
    });

    it('should detect race condition if mutex is broken', async () => {
      // This test shows what WOULD happen without mutex
      const executionOrder: number[] = [];
      let currentlyExecuting = 0;
      let maxConcurrent = 0;

      const brokenOperation = async (id: number) => {
        // NO MUTEX - race condition possible
        currentlyExecuting++;
        maxConcurrent = Math.max(maxConcurrent, currentlyExecuting);

        executionOrder.push(id);
        await new Promise(resolve => setTimeout(resolve, 20));
        executionOrder.push(-id);

        currentlyExecuting--;
      };

      await Promise.all([
        brokenOperation(1),
        brokenOperation(2),
        brokenOperation(3)
      ]);

      // Without mutex, these WILL run concurrently
      expect(maxConcurrent).toBeGreaterThan(1); // PROVES race condition
    });

    it('should allow different keys to execute concurrently', async () => {
      const results: Array<{ key: string, start: number, end: number }> = [];

      const operation = async (key: string) => {
        const start = Date.now();
        const release = await mutex.acquire(key);

        await new Promise(resolve => setTimeout(resolve, 100)); // Simulate work

        const end = Date.now();
        results.push({ key, start, end });

        release();
      };

      // Different keys should run in parallel
      await Promise.all([
        operation('key-1'),
        operation('key-2'),
        operation('key-3')
      ]);

      // All should have started within similar timeframe
      const startTimes = results.map(r => r.start);
      const maxStartDiff = Math.max(...startTimes) - Math.min(...startTimes);

      // If running concurrently, starts should be close together
      expect(maxStartDiff).toBeLessThan(50); // Started within 50ms of each other
    });

    it('should serialize multiple waiters on same key', async () => {
      const executionOrder: string[] = [];

      const operation = async (id: string, delay: number) => {
        const release = await mutex.acquire('shared-key');

        executionOrder.push(`${id}-start`);
        await new Promise(resolve => setTimeout(resolve, delay));
        executionOrder.push(`${id}-end`);

        release();
      };

      // Start all operations simultaneously
      const promise1 = operation('A', 50);
      const promise2 = operation('B', 30);
      const promise3 = operation('C', 20);

      await Promise.all([promise1, promise2, promise3]);

      // Verify complete serialization (no interleaving)
      // Each operation should fully complete before next starts
      expect(executionOrder.length).toBe(6);

      // Check that for each start, we see corresponding end before next start
      const starts = executionOrder.filter(e => e.endsWith('-start'));
      const ends = executionOrder.filter(e => e.endsWith('-end'));

      expect(starts.length).toBe(3);
      expect(ends.length).toBe(3);

      // Verify no interleaving: between each start and its end, no other start should occur
      for (let i = 0; i < executionOrder.length - 1; i++) {
        if (executionOrder[i].endsWith('-start')) {
          // Next event should be same operation's end (no interleaving)
          const opId = executionOrder[i].split('-')[0];
          const nextOpId = executionOrder[i + 1].split('-')[0];
          expect(nextOpId).toBe(opId);
        }
      }
    });
  });

  describe('Lock Release Edge Cases', () => {
    it('should release lock even if operation throws error', async () => {
      const release = await mutex.acquire('error-key');

      expect(mutex.isLocked('error-key')).toBe(true);

      try {
        throw new Error('Simulated error');
      } catch (error) {
        // Must release in finally block
        release();
      }

      expect(mutex.isLocked('error-key')).toBe(false);
    });

    it('should handle multiple calls to release function', async () => {
      const release = await mutex.acquire('multi-release');

      expect(mutex.isLocked('multi-release')).toBe(true);

      release();
      expect(mutex.isLocked('multi-release')).toBe(false);

      // Calling again should not cause issues
      release();
      expect(mutex.isLocked('multi-release')).toBe(false);
    });

    it('should wake up next waiter when lock released', async () => {
      const executionLog: string[] = [];

      // First operation acquires lock
      const release1 = await mutex.acquire('wake-test');
      executionLog.push('op1-acquired');

      // Second operation will wait
      const op2Promise = (async () => {
        executionLog.push('op2-waiting');
        const release2 = await mutex.acquire('wake-test');
        executionLog.push('op2-acquired');
        release2();
      })();

      // Give op2 time to start waiting
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(executionLog).toContain('op2-waiting');
      expect(executionLog).not.toContain('op2-acquired');

      // Release first lock
      release1();
      executionLog.push('op1-released');

      // Wait for op2 to acquire
      await op2Promise;

      expect(executionLog).toContain('op2-acquired');
      expect(executionLog.indexOf('op1-released')).toBeLessThan(
        executionLog.indexOf('op2-acquired')
      );
    });
  });

  describe('State Inspection', () => {
    it('should report correct locked state', async () => {
      expect(mutex.isLocked('test-key')).toBe(false);

      const release = await mutex.acquire('test-key');
      expect(mutex.isLocked('test-key')).toBe(true);

      release();
      expect(mutex.isLocked('test-key')).toBe(false);
    });

    it('should track all locked keys', async () => {
      const release1 = await mutex.acquire('key-1');
      const release2 = await mutex.acquire('key-2');
      const release3 = await mutex.acquire('key-3');

      const locked = mutex.getLockedKeys();
      expect(locked).toHaveLength(3);
      expect(locked).toContain('key-1');
      expect(locked).toContain('key-2');
      expect(locked).toContain('key-3');

      release1();
      expect(mutex.getLockedKeys()).toHaveLength(2);

      release2();
      release3();
      expect(mutex.getLockedKeys()).toHaveLength(0);
    });

    it('should count waiters correctly', async () => {
      // Acquire lock
      const release = await mutex.acquire('waiter-test');

      // Start multiple waiters
      const waiter1 = mutex.acquire('waiter-test');
      const waiter2 = mutex.acquire('waiter-test');
      const waiter3 = mutex.acquire('waiter-test');

      // Give them time to start waiting
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(mutex.getWaiters('waiter-test')).toBe(3);

      // Release original lock
      release();

      // Wait for first waiter to acquire
      const release1 = await waiter1;
      expect(mutex.getWaiters('waiter-test')).toBe(2);

      release1();
      const release2 = await waiter2;
      expect(mutex.getWaiters('waiter-test')).toBe(1);

      release2();
      const release3 = await waiter3;
      expect(mutex.getWaiters('waiter-test')).toBe(0);

      release3();
    });
  });

  describe('Performance', () => {
    it('should handle rapid lock/release cycles', async () => {
      const iterations = 100;

      for (let i = 0; i < iterations; i++) {
        const release = await mutex.acquire('perf-test');
        release();
      }

      expect(mutex.isLocked('perf-test')).toBe(false);
      expect(mutex.getLockedKeys()).toHaveLength(0);
    });

    it('should handle many concurrent operations', async () => {
      const operations = 50;
      const results: number[] = [];

      const operation = async (id: number) => {
        const release = await mutex.acquire('concurrent-test');

        results.push(id);
        await new Promise(resolve => setTimeout(resolve, 1));

        release();
      };

      const promises = Array.from({ length: operations }, (_, i) =>
        operation(i)
      );

      await Promise.all(promises);

      // All operations should have completed
      expect(results.length).toBe(operations);

      // No lock should remain
      expect(mutex.isLocked('concurrent-test')).toBe(false);
    });

    it('should efficiently handle many different keys', async () => {
      const keyCount = 100;
      const releases: Array<() => void> = [];

      // Acquire locks on many different keys (should be instant)
      const startTime = Date.now();
      for (let i = 0; i < keyCount; i++) {
        const release = await mutex.acquire(`key-${i}`);
        releases.push(release);
      }
      const endTime = Date.now();

      // Should be very fast since all keys are different
      expect(endTime - startTime).toBeLessThan(100);

      // All keys locked
      expect(mutex.getLockedKeys()).toHaveLength(keyCount);

      // Release all
      releases.forEach(release => release());

      // All unlocked
      expect(mutex.getLockedKeys()).toHaveLength(0);
    });
  });

  describe('Clear Functionality', () => {
    it('should clear all locks', async () => {
      const release1 = await mutex.acquire('key-1');
      const release2 = await mutex.acquire('key-2');
      const release3 = await mutex.acquire('key-3');

      expect(mutex.getLockedKeys()).toHaveLength(3);

      mutex.clear();

      expect(mutex.getLockedKeys()).toHaveLength(0);
      expect(mutex.isLocked('key-1')).toBe(false);
      expect(mutex.isLocked('key-2')).toBe(false);
      expect(mutex.isLocked('key-3')).toBe(false);
    });

    it('should wake up all waiters when cleared', async () => {
      const release = await mutex.acquire('clear-test');

      // Start waiters
      const waiter1Promise = mutex.acquire('clear-test');
      const waiter2Promise = mutex.acquire('clear-test');

      await new Promise(resolve => setTimeout(resolve, 10));
      expect(mutex.getWaiters('clear-test')).toBeGreaterThan(0);

      // Clear should wake them up
      mutex.clear();

      // Waiters should now be able to proceed (though lock is gone)
      const release1 = await waiter1Promise;
      const release2 = await waiter2Promise;

      // Should be able to release without error
      release1();
      release2();
    });
  });

  describe('Real-World Apple Contacts Sync Scenario', () => {
    it('should prevent concurrent Apple Contacts syncs', async () => {
      const syncLog: Array<{ sync: number, event: string, time: number }> = [];
      const startTime = Date.now();

      const simulateSync = async (syncId: number) => {
        syncLog.push({ sync: syncId, event: 'started', time: Date.now() - startTime });

        const release = await mutex.acquire('apple-contacts-sync');

        syncLog.push({ sync: syncId, event: 'acquired', time: Date.now() - startTime });

        // Simulate sync work
        await new Promise(resolve => setTimeout(resolve, 100));

        syncLog.push({ sync: syncId, event: 'completed', time: Date.now() - startTime });

        release();

        syncLog.push({ sync: syncId, event: 'released', time: Date.now() - startTime });
      };

      // Two syncs triggered simultaneously (user error or race condition)
      await Promise.all([
        simulateSync(1),
        simulateSync(2)
      ]);

      // Verify they didn't overlap
      const sync1Acquired = syncLog.find(e => e.sync === 1 && e.event === 'acquired')!;
      const sync1Completed = syncLog.find(e => e.sync === 1 && e.event === 'completed')!;
      const sync2Acquired = syncLog.find(e => e.sync === 2 && e.event === 'acquired')!;
      const sync2Completed = syncLog.find(e => e.sync === 2 && e.event === 'completed')!;

      // One should complete before other acquires
      const sync1First = sync1Completed.time < sync2Acquired.time;
      const sync2First = sync2Completed.time < sync1Acquired.time;

      expect(sync1First || sync2First).toBe(true);
    });

    it('should allow syncing different contacts concurrently', async () => {
      const syncLog: Array<{ contact: string, time: number }> = [];
      const startTime = Date.now();

      const syncContact = async (contactId: string) => {
        const release = await mutex.acquire(`sync-contact-${contactId}`);

        syncLog.push({ contact: contactId, time: Date.now() - startTime });
        await new Promise(resolve => setTimeout(resolve, 50));

        release();
      };

      // Sync 3 different contacts (should run in parallel)
      await Promise.all([
        syncContact('contact-1'),
        syncContact('contact-2'),
        syncContact('contact-3')
      ]);

      // All should have started around the same time (parallel execution)
      const times = syncLog.map(e => e.time);
      const maxDiff = Math.max(...times) - Math.min(...times);

      expect(maxDiff).toBeLessThan(100); // All started within 100ms (parallel)
    });
  });
});
