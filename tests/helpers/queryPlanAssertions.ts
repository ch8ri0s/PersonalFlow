/**
 * Query Plan Assertion Helpers (T045-T048)
 *
 * Utilities for verifying that SQLite queries use indexes as expected.
 * Uses EXPLAIN QUERY PLAN to verify O(1) lookups vs O(n) table scans.
 *
 * @see specs/009-dedup-improvements/spec.md - FR-013, FR-014, SC-006
 */

import type Database from 'better-sqlite3';

/**
 * Query plan detail from EXPLAIN QUERY PLAN output
 */
export interface QueryPlanDetail {
  id: number;
  parent: number;
  notused: number;
  detail: string;
}

/**
 * Index usage information extracted from query plan
 */
export interface IndexUsageResult {
  usesIndex: boolean;
  indexName?: string;
  isTableScan: boolean;
  detail: string[];
}

/**
 * QueryPlanAssertions helper class
 *
 * Provides assertion methods for verifying SQLite query optimization
 * using EXPLAIN QUERY PLAN analysis.
 */
export class QueryPlanAssertions {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  /**
   * Get the query plan for a SQL statement
   */
  getQueryPlan(sql: string, params: any[] = []): QueryPlanDetail[] {
    const stmt = this.db.prepare(`EXPLAIN QUERY PLAN ${sql}`);
    return stmt.all(...params) as QueryPlanDetail[];
  }

  /**
   * Extract index usage information from query plan
   */
  analyzeIndexUsage(sql: string, params: any[] = []): IndexUsageResult {
    const plan = this.getQueryPlan(sql, params);
    const details = plan.map((p) => p.detail);

    // Check for index usage patterns in query plan
    const usesIndex = details.some(
      (d) =>
        d.includes('USING INDEX') ||
        d.includes('USING COVERING INDEX') ||
        d.includes('USING INTEGER PRIMARY KEY')
    );

    // Check for table scan (bad performance)
    const isTableScan = details.some(
      (d) => d.includes('SCAN') && !d.includes('USING INDEX')
    );

    // Extract index name if used
    let indexName: string | undefined;
    for (const detail of details) {
      const match = detail.match(/USING (?:COVERING )?INDEX (\w+)/);
      if (match) {
        indexName = match[1];
        break;
      }
    }

    return {
      usesIndex,
      indexName,
      isTableScan,
      detail: details,
    };
  }

  /**
   * Assert that a query uses a specific index (T047)
   *
   * @param sql - SQL query to analyze
   * @param expectedIndexName - Expected index name to be used
   * @param params - Query parameters
   * @throws Error if index is not used
   */
  assertIndexUsed(sql: string, expectedIndexName: string, params: any[] = []): void {
    const result = this.analyzeIndexUsage(sql, params);

    if (!result.usesIndex) {
      throw new Error(
        `Expected query to use index '${expectedIndexName}' but no index was used.\n` +
          `Query plan: ${result.detail.join('\n')}`
      );
    }

    if (result.indexName && result.indexName !== expectedIndexName) {
      throw new Error(
        `Expected query to use index '${expectedIndexName}' but used '${result.indexName}' instead.\n` +
          `Query plan: ${result.detail.join('\n')}`
      );
    }
  }

  /**
   * Assert that a query uses any index (doesn't do a table scan) (T048)
   *
   * @param sql - SQL query to analyze
   * @param params - Query parameters
   * @throws Error if a table scan is detected
   */
  assertNoTableScan(sql: string, params: any[] = []): void {
    const result = this.analyzeIndexUsage(sql, params);

    if (result.isTableScan) {
      throw new Error(
        `Query performs a table scan (O(n) complexity). Expected to use an index.\n` +
          `Query plan: ${result.detail.join('\n')}`
      );
    }
  }

  /**
   * Assert that a query has O(1) or O(log n) complexity
   *
   * This checks for index usage which indicates logarithmic or constant time lookups.
   *
   * @param sql - SQL query to analyze
   * @param params - Query parameters
   * @throws Error if query has O(n) complexity
   */
  assertEfficientLookup(sql: string, params: any[] = []): void {
    const result = this.analyzeIndexUsage(sql, params);

    if (!result.usesIndex || result.isTableScan) {
      throw new Error(
        `Query does not use efficient lookup (O(1) or O(log n)).\n` +
          `Uses index: ${result.usesIndex}\n` +
          `Is table scan: ${result.isTableScan}\n` +
          `Query plan: ${result.detail.join('\n')}`
      );
    }
  }

  /**
   * Get human-readable summary of query plan
   */
  summarize(sql: string, params: any[] = []): string {
    const result = this.analyzeIndexUsage(sql, params);
    const lines = [
      `Query: ${sql.substring(0, 100)}${sql.length > 100 ? '...' : ''}`,
      `Uses Index: ${result.usesIndex}`,
      `Index Name: ${result.indexName || 'N/A'}`,
      `Is Table Scan: ${result.isTableScan}`,
      `Plan Details:`,
      ...result.detail.map((d) => `  - ${d}`),
    ];
    return lines.join('\n');
  }
}

/**
 * Create a QueryPlanAssertions instance for the given database
 */
export function createQueryPlanAssertions(db: Database.Database): QueryPlanAssertions {
  return new QueryPlanAssertions(db);
}
