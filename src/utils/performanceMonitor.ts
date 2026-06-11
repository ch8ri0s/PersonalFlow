// SPDX-License-Identifier: EUPL-1.2
import { logger } from './logger';

/**
 * Redact a single query parameter for logging.
 *
 * PersonalFLOW is privacy-first: slow-query diagnostics must never
 * persist user PII (emails, phone numbers, names) to the log file. Query
 * parameters frequently carry exactly those values inside WHERE clauses,
 * so we keep only the *shape* — type and (for strings/blobs/arrays)
 * length — which is what's actually useful when diagnosing a slow query.
 * The value itself is dropped. Booleans are safe to surface verbatim
 * (e.g. `is_current`), numbers are reduced to their type since a bare
 * number could be a phone number or other identifier.
 */
function redactParam(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') return 'number';
  if (typeof value === 'bigint') return 'bigint';
  if (typeof value === 'string') return `string(${value.length})`;
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value === 'object') return 'object';
  return typeof value;
}

/**
 * Map a parameter array to redacted shape descriptors. Returns
 * `undefined` when no params were supplied so the log key is omitted
 * rather than logged as an empty array.
 */
function redactParams(params?: unknown[]): string[] | undefined {
  if (!params || params.length === 0) return undefined;
  return params.map(redactParam);
}

export interface QueryMetrics {
  sql: string;
  count: number;
  totalDuration: number;
  minDuration: number;
  maxDuration: number;
  avgDuration: number;
  lastExecuted?: Date;
}

export interface QueryMetricsWithSql extends QueryMetrics {
  normalizedSql: string;
}

/**
 * Performance Monitor for Database Queries
 * Provides transparent monitoring of all database operations with minimal overhead
 */
export class PerformanceMonitor {
  private metrics: Map<string, QueryMetrics> = new Map();
  private slowQueryThreshold: number = 50; // 50ms default threshold

  constructor(slowQueryThreshold?: number) {
    if (slowQueryThreshold) {
      this.slowQueryThreshold = slowQueryThreshold;
    }
  }

  /**
   * Record a query execution
   */
  recordQuery(
    sql: string,
    durationMs: number,
    resultCount: number = 0,
    params?: any[]
  ): void {
    const normalizedSql = this.normalizeSQL(sql);
    const existing = this.metrics.get(normalizedSql) || {
      sql: normalizedSql,
      count: 0,
      totalDuration: 0,
      minDuration: Infinity,
      maxDuration: 0,
      avgDuration: 0,
    };

    existing.count++;
    existing.totalDuration += durationMs;
    existing.minDuration = Math.min(existing.minDuration, durationMs);
    existing.maxDuration = Math.max(existing.maxDuration, durationMs);
    existing.avgDuration = existing.totalDuration / existing.count;
    existing.lastExecuted = new Date();

    this.metrics.set(normalizedSql, existing);

    // Log slow queries. Params are redacted to type/length descriptors —
    // never raw values — so PII in WHERE clauses can't leak to logs.
    if (durationMs > this.slowQueryThreshold) {
      logger.warn(`Slow query detected (${durationMs.toFixed(2)}ms):`, {
        sql: sql.substring(0, 100) + (sql.length > 100 ? '...' : ''),
        duration: durationMs,
        resultCount,
        params: redactParams(params)?.slice(0, 5), // Limit param logging
      });
    }

    // Log very slow queries with more detail. Params stay redacted here
    // too — extra detail must not become an extra PII exposure surface.
    if (durationMs > this.slowQueryThreshold * 4) {
      logger.error(`Very slow query detected (${durationMs.toFixed(2)}ms):`, {
        sql,
        duration: durationMs,
        resultCount,
        params: redactParams(params),
        metrics: existing,
      });
    }
  }

  /**
   * Get all metrics
   */
  getMetrics(): QueryMetricsWithSql[] {
    return Array.from(this.metrics.entries()).map(
      ([normalizedSql, metrics]) => ({
        normalizedSql,
        ...metrics,
      })
    );
  }

  /**
   * Get slowest queries by average duration
   */
  getSlowestQueries(limit: number = 10): QueryMetricsWithSql[] {
    return this.getMetrics()
      .sort((a, b) => b.avgDuration - a.avgDuration)
      .slice(0, limit);
  }

  /**
   * Get most frequent queries
   */
  getMostFrequentQueries(limit: number = 10): QueryMetricsWithSql[] {
    return this.getMetrics()
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  /**
   * Get queries with highest total time impact
   */
  getHighestImpactQueries(limit: number = 10): QueryMetricsWithSql[] {
    return this.getMetrics()
      .sort((a, b) => b.totalDuration - a.totalDuration)
      .slice(0, limit);
  }

  /**
   * Get performance summary
   */
  getPerformanceSummary() {
    const metrics = this.getMetrics();
    const totalQueries = metrics.reduce((sum, m) => sum + m.count, 0);
    const totalTime = metrics.reduce((sum, m) => sum + m.totalDuration, 0);
    const avgQueryTime = totalQueries > 0 ? totalTime / totalQueries : 0;

    const slowQueries = metrics.filter(
      (m) => m.avgDuration > this.slowQueryThreshold
    );
    const slowQueryPercentage =
      totalQueries > 0 ? (slowQueries.length / metrics.length) * 100 : 0;

    return {
      totalQueries,
      uniqueQueries: metrics.length,
      totalTime: parseFloat(totalTime.toFixed(2)),
      avgQueryTime: parseFloat(avgQueryTime.toFixed(2)),
      slowQueryThreshold: this.slowQueryThreshold,
      slowQueries: slowQueries.length,
      slowQueryPercentage: parseFloat(slowQueryPercentage.toFixed(2)),
      fastestQuery: metrics.reduce(
        (min, m) => (m.minDuration < min ? m.minDuration : min),
        Infinity
      ),
      slowestQuery: metrics.reduce(
        (max, m) => (m.maxDuration > max ? m.maxDuration : max),
        0
      ),
    };
  }

  /**
   * Reset all metrics
   */
  reset(): void {
    this.metrics.clear();
  }

  /**
   * Set slow query threshold
   */
  setSlowQueryThreshold(thresholdMs: number): void {
    this.slowQueryThreshold = thresholdMs;
  }

  /**
   * Normalize SQL query for grouping similar queries
   */
  private normalizeSQL(sql: string): string {
    return sql
      .replace(/\s+/g, ' ') // Replace multiple whitespace with single space
      .replace(/IN\s*\([^)]+\)/gi, 'IN (?)') // Normalize IN clauses
      .replace(/VALUES\s*\([^)]+\)/gi, 'VALUES (?)') // Normalize VALUES clauses
      .replace(/=\s*'[^']*'/gi, '= ?') // Replace single-quoted string literals
      .replace(/=\s*"[^"]*"/gi, '= ?') // Replace double-quoted string literals
      .replace(/=\s*\d+(\.\d+)?/gi, '= ?') // Replace number literals (int and decimal)
      .replace(/=\s*\?/gi, '= ?') // Keep existing parameters
      .trim();
  }

  /**
   * Export metrics for analysis
   */
  exportMetrics(): {
    summary: ReturnType<PerformanceMonitor['getPerformanceSummary']>;
    slowestQueries: QueryMetricsWithSql[];
    mostFrequent: QueryMetricsWithSql[];
    highestImpact: QueryMetricsWithSql[];
    allMetrics: QueryMetricsWithSql[];
  } {
    return {
      summary: this.getPerformanceSummary(),
      slowestQueries: this.getSlowestQueries(20),
      mostFrequent: this.getMostFrequentQueries(20),
      highestImpact: this.getHighestImpactQueries(20),
      allMetrics: this.getMetrics(),
    };
  }
}

/**
 * Global performance monitor instance
 */
export const globalPerformanceMonitor = new PerformanceMonitor();

/**
 * Performance monitoring decorator for database operations
 */
export function monitorQuery<T extends any[], R>(
  operation: string,
  sql: string
) {
  return function (
    target: any,
    propertyName: string,
    descriptor: TypedPropertyDescriptor<(...args: T) => R>
  ) {
    const method = descriptor.value!;

    descriptor.value = function (this: any, ...args: T): R {
      const start = Date.now();

      try {
        const result = method.apply(this, args);

        // Handle both sync and async results
        if (result && typeof (result as any).then === 'function') {
          return (result as any)
            .then((res: any) => {
              const duration = Date.now() - start;
              globalPerformanceMonitor.recordQuery(
                sql,
                duration,
                Array.isArray(res) ? res.length : 1,
                args
              );
              return res;
            })
            .catch((error: any) => {
              const duration = Date.now() - start;
              globalPerformanceMonitor.recordQuery(sql, duration, 0, args);
              throw error;
            }) as R;
        } else {
          const duration = Date.now() - start;
          const resultCount = Array.isArray(result) ? result.length : 1;
          globalPerformanceMonitor.recordQuery(
            sql,
            duration,
            resultCount,
            args
          );
          return result;
        }
      } catch (error) {
        const duration = Date.now() - start;
        globalPerformanceMonitor.recordQuery(sql, duration, 0, args);
        throw error;
      }
    } as any;

    return descriptor;
  };
}

/**
 * Utility function to wrap statement execution with monitoring
 */
export function monitoredExecute<T>(
  sql: string,
  executeFunction: () => T,
  params?: any[]
): T {
  const start = Date.now();

  try {
    const result = executeFunction();
    const duration = Date.now() - start;
    const resultCount = Array.isArray(result) ? result.length : 1;

    globalPerformanceMonitor.recordQuery(sql, duration, resultCount, params);

    return result;
  } catch (error) {
    const duration = Date.now() - start;
    globalPerformanceMonitor.recordQuery(sql, duration, 0, params);
    throw error;
  }
}
