/**
 * Apple Contacts Performance Monitor
 *
 * Provides performance analysis and benchmarking for Apple Contacts sync operations.
 * This module should only be used in development/debugging contexts.
 *
 * SECURITY: Never expose these methods via IPC in production
 */

import type { DatabaseService } from '../../../../types/services';
import { logger } from '../../../../utils/logger';
import type { ServiceResult } from '../../../../types/services';

export class AppleContactsPerformanceMonitor {
  constructor(private db: DatabaseService) {}

  /**
   * Analyze query performance using EXPLAIN QUERY PLAN
   * Returns detailed information about how SQLite will execute the query
   */
  async analyzeQueryPlan(
    query: string,
    params: any[] = []
  ): Promise<
    ServiceResult<
      any[]
    >
  > {
    try {
      const explainQuery = `EXPLAIN QUERY PLAN ${query}`;
      const plan = this.db.prepare(explainQuery).all(...params);

      // Check for performance issues
      const hasTableScan = plan.some(
        (row: any) => row.detail && row.detail.includes('SCAN TABLE')
      );

      const hasUnindexedJoin = plan.some(
        (row: any) => row.detail && row.detail.includes('AUTOMATIC COVERING INDEX')
      );

      if (hasTableScan || hasUnindexedJoin) {
        logger.warn('Query performance issue detected', {
          query: query.substring(0, 100), // Log first 100 chars
          hasTableScan,
          hasUnindexedJoin,
          plan
        });
      } else {
        logger.debug('Query plan analysis', {
          query: query.substring(0, 100),
          plan
        });
      }

      return {
        success: true,
        data: plan
      };
    } catch (error) {
      logger.error('Query plan analysis failed', {
        error: error as Error,
        query: query.substring(0, 100)
      });

      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Get database statistics for performance monitoring
   */
  async getDatabaseStats(): Promise<
    ServiceResult<{
      tableStats: Array<{ table: string; rowCount: number; indexCount: number }>;
      indexUsage: Array<{ index: string; tableName: string; isUsed: boolean }>;
      cacheStats: { hitRate: number; missRate: number };
      totalSize: number;
    }>
  > {
    try {
      // Get table statistics
      const tableStatsQuery = `
        SELECT
          name as table_name,
          (SELECT COUNT(*) FROM pragma_table_info(name)) as column_count
        FROM sqlite_master
        WHERE type = 'table'
          AND name IN ('entities', 'relations', 'observations', 'apple_sync_state')
      `;

      const tables = this.db.prepare(tableStatsQuery).all();

      const tableStats = await Promise.all(
        tables.map(async (table: any) => {
          const countQuery = `SELECT COUNT(*) as count FROM ${table.table_name}`;
          const countResult = this.db.prepare(countQuery).get() as any;

          const indexQuery = `
            SELECT COUNT(*) as index_count
            FROM sqlite_master
            WHERE type = 'index' AND tbl_name = ?
          `;
          const indexResult = this.db.prepare(indexQuery).get(table.table_name) as any;

          return {
            table: table.table_name,
            rowCount: countResult?.count || 0,
            indexCount: indexResult?.index_count || 0
          };
        })
      );

      // Get index usage statistics
      const indexUsageQuery = `
        SELECT
          name as index_name,
          tbl_name as table_name,
          sql
        FROM sqlite_master
        WHERE type = 'index'
          AND tbl_name IN ('entities', 'relations', 'observations', 'apple_sync_state')
        ORDER BY tbl_name, name
      `;

      const indexes = this.db.prepare(indexUsageQuery).all();

      const indexUsage = indexes.map((idx: any) => ({
        index: idx.index_name,
        tableName: idx.table_name,
        isUsed: true // Would need to analyze actual query plans to determine real usage
      }));

      // Get cache statistics (if available)
      const cacheStats = {
        hitRate: 0,
        missRate: 0
      };

      try {
        const pragmaStats = this.db.prepare('PRAGMA cache_stats').all();
        if (pragmaStats && pragmaStats.length > 0) {
          const stats = pragmaStats[0] as any;
          const hits = stats.cache_hits || 0;
          const misses = stats.cache_misses || 0;
          const total = hits + misses;

          if (total > 0) {
            cacheStats.hitRate = (hits / total) * 100;
            cacheStats.missRate = (misses / total) * 100;
          }
        }
      } catch (e) {
        // Cache stats not available in all SQLite versions
        logger.debug('Cache stats not available');
      }

      // Get database size
      const pageSizeResult = this.db.prepare('PRAGMA page_size').get() as any;
      const pageCountResult = this.db.prepare('PRAGMA page_count').get() as any;
      const totalSize =
        (pageSizeResult?.page_size || 4096) * (pageCountResult?.page_count || 0);

      return {
        success: true,
        data: {
          tableStats,
          indexUsage,
          cacheStats,
          totalSize
        }
      };
    } catch (error) {
      logger.error('Failed to get database stats', { error: error as Error });
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Benchmark a query and return performance metrics
   */
  async benchmarkQuery(
    queryName: string,
    query: string,
    params: any[] = [],
    iterations: number = 10
  ): Promise<
    ServiceResult<{
      queryName: string;
      avgTime: number;
      minTime: number;
      maxTime: number;
      stdDev: number;
      resultCount: number;
    }>
  > {
    try {
      const times: number[] = [];
      let resultCount = 0;

      // Warm up cache with one execution
      this.db.prepare(query).all(...params);

      // Run benchmark iterations
      for (let i = 0; i < iterations; i++) {
        const startTime = performance.now();
        const results = this.db.prepare(query).all(...params);
        const duration = performance.now() - startTime;

        times.push(duration);
        if (i === 0) {
          resultCount = results.length;
        }
      }

      // Calculate statistics
      const avgTime = times.reduce((a, b) => a + b, 0) / times.length;
      const minTime = Math.min(...times);
      const maxTime = Math.max(...times);

      // Calculate standard deviation
      const squaredDiffs = times.map((time) => Math.pow(time - avgTime, 2));
      const avgSquaredDiff = squaredDiffs.reduce((a, b) => a + b, 0) / times.length;
      const stdDev = Math.sqrt(avgSquaredDiff);

      const result = {
        queryName,
        avgTime: parseFloat(avgTime.toFixed(2)),
        minTime: parseFloat(minTime.toFixed(2)),
        maxTime: parseFloat(maxTime.toFixed(2)),
        stdDev: parseFloat(stdDev.toFixed(2)),
        resultCount
      };

      logger.info('Query benchmark completed', result);

      return {
        success: true,
        data: result
      };
    } catch (error) {
      logger.error('Query benchmark failed', {
        error: error as Error,
        queryName
      });

      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Run performance analysis on common Apple sync queries
   */
  async runPerformanceAnalysis(): Promise<
    ServiceResult<{
      benchmarks: any[];
      recommendations: string[];
    }>
  > {
    try {
      logger.info('Starting Apple sync performance analysis...');

      const benchmarks: Array<{
        queryName: string;
        avgTime: number;
        minTime: number;
        maxTime: number;
        stdDev: number;
        resultCount: number;
      }> = [];

      // Benchmark 1: Find sync state by Apple ID
      const appleIdBenchmark = await this.benchmarkQuery(
        'Find sync state by Apple ID',
        'SELECT * FROM apple_sync_state WHERE apple_identifier = ?',
        ['test-apple-id'],
        5
      );
      if (appleIdBenchmark.success && appleIdBenchmark.data) {
        benchmarks.push(appleIdBenchmark.data);
      }

      // Benchmark 2: Get contact with methods
      const contactMethodsBenchmark = await this.benchmarkQuery(
        'Get contact with methods',
        `SELECT e.* FROM entities e
         INNER JOIN relations r ON r.to_entity_id = e.id
         WHERE r.from_entity_id = ?
           AND r.relation_type IN ('has_email', 'has_phone')`,
        ['test-contact-id'],
        5
      );
      if (contactMethodsBenchmark.success && contactMethodsBenchmark.data) {
        benchmarks.push(contactMethodsBenchmark.data);
      }

      // Benchmark 3: Find email by address
      const emailLookupBenchmark = await this.benchmarkQuery(
        'Find email by address',
        `SELECT * FROM entities
         WHERE type = 'Email'
           AND LOWER(json_extract(properties, '$.address')) = ?`,
        ['test@example.com'],
        5
      );
      if (emailLookupBenchmark.success && emailLookupBenchmark.data) {
        benchmarks.push(emailLookupBenchmark.data);
      }

      // Generate recommendations based on benchmarks
      const recommendations: string[] = [];

      for (const benchmark of benchmarks) {
        if (benchmark.avgTime > 100) {
          recommendations.push(
            `Query "${benchmark.queryName}" is slow (avg ${benchmark.avgTime}ms). Consider adding or optimizing indexes.`
          );
        }

        if (benchmark.stdDev > benchmark.avgTime * 0.5) {
          recommendations.push(
            `Query "${benchmark.queryName}" has high variance (stdDev ${benchmark.stdDev}ms). Consider analyzing cache behavior.`
          );
        }
      }

      // Get database stats
      const statsResult = await this.getDatabaseStats();
      if (statsResult.success && statsResult.data) {
        const { tableStats, totalSize } = statsResult.data;

        // Check for large tables without sufficient indexes
        for (const table of tableStats) {
          if (table.rowCount > 10000 && table.indexCount < 3) {
            recommendations.push(
              `Table "${table.table}" has ${table.rowCount} rows but only ${table.indexCount} indexes. Consider adding more indexes for better performance.`
            );
          }
        }

        // Check database size
        const sizeMB = totalSize / (1024 * 1024);
        if (sizeMB > 100) {
          recommendations.push(
            `Database size is ${sizeMB.toFixed(2)}MB. Consider running VACUUM to optimize storage.`
          );
        }
      }

      if (recommendations.length === 0) {
        recommendations.push('Database performance is optimal. No issues detected.');
      }

      logger.info('Performance analysis completed', {
        benchmarkCount: benchmarks.length,
        recommendationCount: recommendations.length
      });

      return {
        success: true,
        data: {
          benchmarks,
          recommendations
        }
      };
    } catch (error) {
      logger.error('Performance analysis failed', { error: error as Error });
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }
}
