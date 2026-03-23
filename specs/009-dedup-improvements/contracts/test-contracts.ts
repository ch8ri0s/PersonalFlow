/**
 * Test Contracts
 *
 * Type definitions for test utilities and fixtures used in deduplication tests.
 *
 * @module contracts/test-contracts
 */

/**
 * Fixture for concurrency stress testing.
 */
export interface ConcurrencyTestFixture {
  /** Entity ID to target with concurrent updates */
  targetEntityId: string;
  /** Number of parallel updates to execute */
  parallelUpdates: number;
  /** Jitter between update batches in ms */
  jitterMs: number;
  /** Expected final state after all updates */
  expectedFinalState: Record<string, unknown>;
}

/**
 * Result of concurrency stress test.
 */
export interface ConcurrencyTestResult {
  /** Total updates attempted */
  totalAttempts: number;
  /** Successful updates */
  successCount: number;
  /** Failed updates */
  failureCount: number;
  /** Whether data corruption was detected */
  dataCorruptionDetected: boolean;
  /** Final entity state */
  finalState: Record<string, unknown>;
  /** Test duration in ms */
  durationMs: number;
}

/**
 * Configuration for SC-004 false positive test.
 */
export interface FalsePositiveTestConfig {
  /** Number of unique contacts to generate */
  contactCount: number;
  /** Whether contacts should have similar names */
  useSimilarNames: boolean;
  /** Seed for deterministic generation */
  seed?: number;
}

/**
 * Result of SC-004 false positive validation.
 */
export interface FalsePositiveTestResult {
  /** Total contacts generated */
  totalContacts: number;
  /** Total unique primary keys generated */
  uniquePrimaryKeys: number;
  /** Hash collision count (should be 0) */
  collisionCount: number;
  /** Collision rate (should be 0.0) */
  collisionRate: number;
  /** Colliding pairs (for debugging) */
  collidingPairs: Array<{ contact1: string; contact2: string; sharedKey: string }>;
  /** Test passed (collisionCount === 0) */
  passed: boolean;
}

/**
 * Configuration for SC-005 detection rate test.
 */
export interface DetectionRateTestConfig {
  /** Number of exact duplicate pairs to generate */
  duplicatePairCount: number;
  /** Variation types to test */
  variationTypes: Array<'case' | 'whitespace' | 'formatting'>;
}

/**
 * Result of SC-005 detection rate validation.
 */
export interface DetectionRateTestResult {
  /** Total duplicate pairs tested */
  totalPairs: number;
  /** Successfully detected duplicates */
  detectedCount: number;
  /** Missed duplicates */
  missedCount: number;
  /** Detection rate (should be 1.0 / 100%) */
  detectionRate: number;
  /** Missed pairs (for debugging) */
  missedPairs: Array<{ original: string; duplicate: string }>;
  /** Test passed (detectionRate === 1.0) */
  passed: boolean;
}

/**
 * EXPLAIN QUERY PLAN assertion helper interface.
 */
export interface IQueryPlanAssertions {
  /**
   * Assert that a query uses a specific index.
   *
   * @param query - SQL query to analyze
   * @param expectedIndex - Index name that should appear in plan
   * @throws AssertionError if index not used
   */
  assertIndexUsed(query: string, expectedIndex: string): void;

  /**
   * Assert that a query does NOT perform a table scan.
   *
   * @param query - SQL query to analyze
   * @throws AssertionError if SCAN TABLE appears in plan
   */
  assertNoTableScan(query: string): void;

  /**
   * Get the query plan as a string for debugging.
   *
   * @param query - SQL query to analyze
   * @returns Query plan output
   */
  getQueryPlan(query: string): string;
}

/**
 * Performance benchmark result.
 */
export interface PerformanceBenchmarkResult {
  /** Operation name */
  operation: string;
  /** Number of iterations */
  iterations: number;
  /** Mean execution time in ms */
  meanMs: number;
  /** Median execution time in ms */
  medianMs: number;
  /** P95 execution time in ms */
  p95Ms: number;
  /** P99 execution time in ms */
  p99Ms: number;
  /** Whether performance target was met */
  targetMet: boolean;
  /** Target threshold in ms */
  targetMs: number;
}
