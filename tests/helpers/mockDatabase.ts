/**
 * Shared mock database helper for unit tests
 * Provides consistent mocking of MainDatabaseService with Phase 2 transaction support
 */

import { vi } from 'vitest';
import type { DatabaseService } from '../../src/types/services';

/**
 * Create a mock DatabaseService with all Phase 2 transaction methods
 *
 * This mock includes:
 * - Basic query methods (query, get, run, all)
 * - Phase 2 transaction methods (beginTransaction, commit, rollback, withTransaction)
 * - LRU cache methods (getCacheStats, clearStatementCache)
 * - Legacy compatibility (transaction, prepare)
 */
export function createMockDatabase(): DatabaseService {
  const prepareStmt = {
    run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: vi.fn(),
    all: vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
  };

  const mockDb = {
    // Core database instance
    db: {
      prepare: vi.fn().mockReturnValue(prepareStmt),
      // Better-sqlite3 transaction wrapper - returns a function that executes the callback
      transaction: vi.fn((fn) => {
        // Return a function that calls fn when invoked (better-sqlite3 pattern)
        return () => fn();
      }),
      pragma: vi.fn().mockReturnValue([]),
      exec: vi.fn(),
      close: vi.fn(),
    },

    // Connection methods
    isConnected: vi.fn().mockReturnValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    shutdown: vi.fn().mockResolvedValue(undefined),
    isInitialized: vi.fn().mockReturnValue(true),

    // Query methods
    query: vi.fn().mockResolvedValue([]),
    get: vi.fn().mockResolvedValue(null),
    run: vi.fn().mockResolvedValue({ changes: 1, lastInsertRowid: 1 }),
    all: vi.fn().mockResolvedValue([]),

    // Phase 2 transaction methods (CRITICAL FOR TESTS)
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    rollback: vi.fn(),
    withTransaction: vi.fn((fn) => {
      // Execute synchronous callback immediately
      try {
        return fn();
      } catch (error) {
        throw error;
      }
    }),
    // Legacy transaction method - matches better-sqlite3 pattern
    transaction: vi.fn((fn) => {
      // Return a function that calls fn when invoked (better-sqlite3 pattern)
      return () => fn();
    }),
    isInTransaction: vi.fn().mockReturnValue(false),
    getTransactionDepth: vi.fn().mockReturnValue(0),

    // LRU cache methods
    getCacheStats: vi.fn().mockReturnValue({
      size: 0,
      maxSize: 500,
      hits: 0,
      misses: 0,
      hitRate: 0,
    }),
    clearStatementCache: vi.fn(),
    setSlowQueryThreshold: vi.fn(),

    // Legacy prepare method
    prepare: vi.fn().mockReturnValue(prepareStmt),
  };

  return mockDb as any as DatabaseService;
}

/**
 * Create a mock database with custom prepare behavior
 */
export function createMockDatabaseWithPrepare(
  prepareFn: () => any
): DatabaseService {
  const mockDb = createMockDatabase();
  mockDb.db.prepare = vi.fn(prepareFn);
  mockDb.prepare = vi.fn(prepareFn);
  return mockDb;
}

/**
 * Reset all mocks on a database instance
 */
export function resetMockDatabase(mockDb: any): void {
  vi.clearAllMocks();
}
