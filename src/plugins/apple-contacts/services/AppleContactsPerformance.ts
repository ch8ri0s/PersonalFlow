// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Performance Monitoring
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 * Provides query plan analysis, database stats, benchmarking, and recommendations.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  QueryExecutor,
  QuerySingleExecutor,
} from '../types/AppleContactsSyncService.types';
import { logger } from '../../../utils/logger';

// ── Query Plan Analysis ─────────────────────────────────────────────────

export async function analyzeQueryPlan(
  executeQuery: QueryExecutor,
  query: string,
  params: unknown[] = []
): Promise<ServiceResult<unknown[]>> {
  try {
    const explainQuery = `EXPLAIN QUERY PLAN ${query}`;
    const plan = executeQuery<any>(explainQuery, params);

    const hasTableScan = plan.some(
      (row) => row.detail && row.detail.includes('SCAN TABLE')
    );
    const hasUnindexedJoin = plan.some(
      (row) => row.detail && row.detail.includes('AUTOMATIC COVERING INDEX')
    );

    if (hasTableScan || hasUnindexedJoin) {
      logger.warn('Query performance issue detected', {
        query: query.substring(0, 100),
        hasTableScan,
        hasUnindexedJoin,
        plan,
      });
    } else {
      logger.debug('Query plan analysis', {
        query: query.substring(0, 100),
        plan,
      });
    }

    return { success: true, data: plan };
  } catch (error) {
    logger.error('Query plan analysis failed', {
      error: error as Error,
      query: query.substring(0, 100),
    });
    return { success: false, error: (error as Error).message };
  }
}

// ── Database Stats ──────────────────────────────────────────────────────

export interface DatabaseStats {
  tableStats: Array<{ table: string; rowCount: number; indexCount: number }>;
  indexUsage: Array<{ index: string; tableName: string; isUsed: boolean }>;
  cacheStats: { hitRate: number; missRate: number };
  totalSize: number;
}

function fetchTableStats(
  executeQuery: QueryExecutor,
  executeQuerySingle: QuerySingleExecutor
): Array<{ table: string; rowCount: number; indexCount: number }> {
  const tables = executeQuery<any>(
    `SELECT name as table_name FROM sqlite_master
     WHERE type = 'table'
       AND name IN ('entities', 'relations', 'observations', 'apple_sync_state')`,
    []
  );

  return tables.map((table: any) => {
    const countResult = executeQuerySingle<any>(
      `SELECT COUNT(*) as count FROM ${table.table_name}`,
      []
    );
    const indexResult = executeQuerySingle<any>(
      `SELECT COUNT(*) as index_count FROM sqlite_master
       WHERE type = 'index' AND tbl_name = ?`,
      [table.table_name]
    );

    return {
      table: table.table_name,
      rowCount: countResult?.count || 0,
      indexCount: indexResult?.index_count || 0,
    };
  });
}

function fetchIndexUsage(
  executeQuery: QueryExecutor
): Array<{ index: string; tableName: string; isUsed: boolean }> {
  const indexes = executeQuery<any>(
    `SELECT name as index_name, tbl_name as table_name
     FROM sqlite_master
     WHERE type = 'index'
       AND tbl_name IN ('entities', 'relations', 'observations', 'apple_sync_state')
     ORDER BY tbl_name, name`,
    []
  );

  return indexes.map((idx: any) => ({
    index: idx.index_name,
    tableName: idx.table_name,
    isUsed: true,
  }));
}

function fetchCacheStats(executeQuery: QueryExecutor): {
  hitRate: number;
  missRate: number;
} {
  try {
    const pragmaStats = executeQuery<any>('PRAGMA cache_stats', []);
    if (pragmaStats && pragmaStats.length > 0) {
      const hits = pragmaStats[0].cache_hits || 0;
      const misses = pragmaStats[0].cache_misses || 0;
      const total = hits + misses;

      if (total > 0) {
        return {
          hitRate: (hits / total) * 100,
          missRate: (misses / total) * 100,
        };
      }
    }
  } catch {
    logger.debug('Cache stats not available');
  }
  return { hitRate: 0, missRate: 0 };
}

function calculateDatabaseSize(
  executeQuerySingle: QuerySingleExecutor
): number {
  const pageSizeResult = executeQuerySingle<any>('PRAGMA page_size', []);
  const pageCountResult = executeQuerySingle<any>('PRAGMA page_count', []);
  return (
    (pageSizeResult?.page_size || 4096) * (pageCountResult?.page_count || 0)
  );
}

export async function getDatabaseStats(
  executeQuery: QueryExecutor,
  executeQuerySingle: QuerySingleExecutor
): Promise<ServiceResult<DatabaseStats>> {
  try {
    const tableStats = fetchTableStats(executeQuery, executeQuerySingle);
    const indexUsage = fetchIndexUsage(executeQuery);
    const cacheStats = fetchCacheStats(executeQuery);
    const totalSize = calculateDatabaseSize(executeQuerySingle);

    return {
      success: true,
      data: { tableStats, indexUsage, cacheStats, totalSize },
    };
  } catch (error) {
    logger.error('Failed to get database stats', { error: error as Error });
    return { success: false, error: (error as Error).message };
  }
}

// ── Benchmarking ────────────────────────────────────────────────────────

export interface BenchmarkResult {
  queryName: string;
  avgTime: number;
  minTime: number;
  maxTime: number;
  stdDev: number;
  resultCount: number;
}

export async function benchmarkQuery(
  executeQuery: QueryExecutor,
  queryName: string,
  query: string,
  params: unknown[] = [],
  iterations: number = 10
): Promise<ServiceResult<BenchmarkResult>> {
  try {
    const times: number[] = [];
    let resultCount = 0;

    // Warm up cache
    executeQuery<any>(query, params);

    for (let i = 0; i < iterations; i++) {
      const startTime = performance.now();
      const results = executeQuery<any>(query, params);
      const duration = performance.now() - startTime;

      times.push(duration);
      if (i === 0) {
        resultCount = results.length;
      }
    }

    const avgTime = times.reduce((a, b) => a + b, 0) / times.length;
    const minTime = Math.min(...times);
    const maxTime = Math.max(...times);

    const squaredDiffs = times.map((time) => Math.pow(time - avgTime, 2));
    const avgSquaredDiff =
      squaredDiffs.reduce((a, b) => a + b, 0) / times.length;
    const stdDev = Math.sqrt(avgSquaredDiff);

    const result: BenchmarkResult = {
      queryName,
      avgTime: parseFloat(avgTime.toFixed(2)),
      minTime: parseFloat(minTime.toFixed(2)),
      maxTime: parseFloat(maxTime.toFixed(2)),
      stdDev: parseFloat(stdDev.toFixed(2)),
      resultCount,
    };

    logger.info('Query benchmark completed', result);
    return { success: true, data: result };
  } catch (error) {
    logger.error('Query benchmark failed', {
      error: error as Error,
      queryName,
    });
    return { success: false, error: (error as Error).message };
  }
}

// ── Performance Analysis ────────────────────────────────────────────────

function addBenchmarkRecommendations(
  benchmarks: BenchmarkResult[],
  recommendations: string[]
): void {
  for (const bm of benchmarks) {
    if (bm.avgTime > 100) {
      recommendations.push(
        `Query "${bm.queryName}" is slow (avg ${bm.avgTime}ms). Consider adding or optimizing indexes.`
      );
    }
    if (bm.stdDev > bm.avgTime * 0.5) {
      recommendations.push(
        `Query "${bm.queryName}" has high variance (stdDev ${bm.stdDev}ms). Consider analyzing cache behavior.`
      );
    }
  }
}

async function addDatabaseRecommendations(
  recommendations: string[],
  executeQuery: QueryExecutor,
  executeQuerySingle: QuerySingleExecutor
): Promise<void> {
  const statsResult = await getDatabaseStats(executeQuery, executeQuerySingle);
  if (statsResult.success && statsResult.data) {
    const { tableStats, totalSize } = statsResult.data;

    for (const table of tableStats) {
      if (table.rowCount > 10000 && table.indexCount < 3) {
        recommendations.push(
          `Table "${table.table}" has ${table.rowCount} rows but only ${table.indexCount} indexes. Consider adding more indexes for better performance.`
        );
      }
    }

    const sizeMB = totalSize / (1024 * 1024);
    if (sizeMB > 100) {
      recommendations.push(
        `Database size is ${sizeMB.toFixed(2)}MB. Consider running VACUUM to optimize storage.`
      );
    }
  }
}

export async function runPerformanceAnalysis(
  executeQuery: QueryExecutor,
  executeQuerySingle: QuerySingleExecutor
): Promise<
  ServiceResult<{ benchmarks: BenchmarkResult[]; recommendations: string[] }>
> {
  try {
    logger.info('Starting Apple sync performance analysis...');

    const benchmarkConfigs = [
      {
        name: 'Find sync state by Apple ID',
        query: 'SELECT * FROM apple_sync_state WHERE apple_identifier = ?',
        params: ['test-apple-id'],
      },
      {
        name: 'Get contact with methods',
        query: `SELECT e.* FROM entities e
                INNER JOIN relations r ON r.to_entity_id = e.id
                WHERE r.from_entity_id = ?
                  AND r.relation_type IN ('has_email', 'has_phone')`,
        params: ['test-contact-id'],
      },
      {
        name: 'Find email by address',
        query: `SELECT * FROM entities
                WHERE type = 'Email'
                  AND LOWER(json_extract(properties, '$.address')) = ?`,
        params: ['test@example.com'],
      },
    ];

    const benchmarks: BenchmarkResult[] = [];
    for (const config of benchmarkConfigs) {
      const result = await benchmarkQuery(
        executeQuery,
        config.name,
        config.query,
        config.params,
        5
      );
      if (result.success && result.data) {
        benchmarks.push(result.data);
      }
    }

    const recommendations: string[] = [];
    addBenchmarkRecommendations(benchmarks, recommendations);
    await addDatabaseRecommendations(
      recommendations,
      executeQuery,
      executeQuerySingle
    );

    if (recommendations.length === 0) {
      recommendations.push(
        'Database performance is optimal. No issues detected.'
      );
    }

    logger.info('Performance analysis completed', {
      benchmarkCount: benchmarks.length,
      recommendationCount: recommendations.length,
    });

    return { success: true, data: { benchmarks, recommendations } };
  } catch (error) {
    logger.error('Performance analysis failed', { error: error as Error });
    return { success: false, error: (error as Error).message };
  }
}
