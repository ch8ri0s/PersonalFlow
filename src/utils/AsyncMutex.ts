// SPDX-License-Identifier: EUPL-1.2
/**
 * AsyncMutex - Asynchronous Mutual Exclusion Lock
 * Prevents concurrent execution of critical sections identified by keys
 *
 * SECURITY: Prevents race conditions in Apple Contacts sync (Bug 8 fix)
 * PATTERN: Per-key locking allows different operations to run concurrently
 */

export class AsyncMutex {
  private locks: Map<string, Promise<void>> = new Map();
  private waiters: Map<string, Array<() => void>> = new Map();

  /**
   * Acquire a lock for the given key
   * Waits if the key is already locked
   *
   * @param key - Unique identifier for the critical section
   * @returns Release function to unlock when done
   */
  async acquire(key: string): Promise<() => void> {
    // Wait for any existing lock on this key
    while (this.locks.has(key)) {
      await new Promise<void>((resolve) => {
        const waiters = this.waiters.get(key) || [];
        waiters.push(resolve);
        this.waiters.set(key, waiters);
      });
    }

    // Create new lock
    let releaseFn: (() => void) | null = null;
    const lockPromise = new Promise<void>((resolve) => {
      releaseFn = resolve;
    });

    this.locks.set(key, lockPromise);

    // Return release function
    return () => {
      if (releaseFn) {
        releaseFn();
      }

      // Remove lock
      this.locks.delete(key);

      // Wake up next waiter
      const waiters = this.waiters.get(key) || [];
      const nextWaiter = waiters.shift();
      if (nextWaiter) {
        this.waiters.set(key, waiters);
        nextWaiter();
      } else {
        this.waiters.delete(key);
      }
    };
  }

  /**
   * Check if a key is currently locked
   *
   * @param key - The key to check
   * @returns True if locked, false otherwise
   */
  isLocked(key: string): boolean {
    return this.locks.has(key);
  }

  /**
   * Get the number of waiters for a key
   *
   * @param key - The key to check
   * @returns Number of operations waiting for this key
   */
  getWaiters(key: string): number {
    return this.waiters.get(key)?.length || 0;
  }

  /**
   * Get all currently locked keys
   *
   * @returns Array of locked keys
   */
  getLockedKeys(): string[] {
    return Array.from(this.locks.keys());
  }

  /**
   * Clear all locks (use with caution - for cleanup/testing only)
   * WARNING: This may leave operations in inconsistent state
   */
  clear(): void {
    // Reject all waiters
    this.waiters.forEach((waiters) => {
      waiters.forEach((waiter) => waiter());
    });

    this.locks.clear();
    this.waiters.clear();
  }
}
