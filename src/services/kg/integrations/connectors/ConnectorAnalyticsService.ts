// SPDX-License-Identifier: EUPL-1.2
/**
 * Connector Analytics Service
 * Tracks connector usage, performance, and errors for monitoring dashboard
 */

import { logger } from '../../../../utils/logger';
import type { DatabaseService as DatabaseServiceType } from '../../../../types/services';

export interface ConnectorAnalytics {
  connectorName: string;
  totalSyncs: number;
  successfulSyncs: number;
  failedSyncs: number;
  lastSync?: Date;
  lastSuccessfulSync?: Date;
  lastError?: string;
  lastErrorAt?: Date;
  errorRate: number;
  avgResponseTime: number;
  totalDataVolume: number;
  totalItemsProcessed: number;
}

export interface SyncEvent {
  connectorName: string;
  integrationId: string;
  syncType: 'full' | 'incremental' | 'manual';
  startTime: Date;
  endTime: Date;
  success: boolean;
  itemCount: number;
  dataVolume: number; // bytes
  responseTime: number; // milliseconds
  error?: string;
}

export interface ConnectorHealth {
  connectorName: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  uptime: number; // percentage
  errorRate: number;
  avgResponseTime: number;
  lastCheck: Date;
}

/**
 * ConnectorAnalyticsService tracks and aggregates connector metrics
 */
export class ConnectorAnalyticsService {
  private initialized = false;

  constructor(private db: DatabaseServiceType) {}

  /**
   * Initialize analytics tables
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Create analytics table
      this.db
        .prepare(
          `
        CREATE TABLE IF NOT EXISTS connector_analytics (
          id TEXT PRIMARY KEY,
          connector_name TEXT NOT NULL,
          integration_id TEXT NOT NULL,
          sync_type TEXT NOT NULL CHECK(sync_type IN ('full', 'incremental', 'manual')),
          start_time DATETIME NOT NULL,
          end_time DATETIME NOT NULL,
          success BOOLEAN NOT NULL,
          item_count INTEGER DEFAULT 0,
          data_volume INTEGER DEFAULT 0,
          response_time INTEGER NOT NULL,
          error TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `
        )
        .run();

      // Create indexes
      this.db
        .prepare(
          `
        CREATE INDEX IF NOT EXISTS idx_analytics_connector
        ON connector_analytics(connector_name, created_at DESC)
      `
        )
        .run();

      this.db
        .prepare(
          `
        CREATE INDEX IF NOT EXISTS idx_analytics_integration
        ON connector_analytics(integration_id, created_at DESC)
      `
        )
        .run();

      this.db
        .prepare(
          `
        CREATE INDEX IF NOT EXISTS idx_analytics_success
        ON connector_analytics(success, created_at DESC)
      `
        )
        .run();

      logger.info('Connector analytics service initialized');
      this.initialized = true;
    } catch (error) {
      logger.error('Failed to initialize analytics service:', error as Error);
      throw error;
    }
  }

  /**
   * Record a sync event
   */
  async recordSync(event: SyncEvent): Promise<void> {
    try {
      const id = this.generateId();

      this.db
        .prepare(
          `
        INSERT INTO connector_analytics (
          id, connector_name, integration_id, sync_type,
          start_time, end_time, success, item_count,
          data_volume, response_time, error
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
        )
        .run(
          id,
          event.connectorName,
          event.integrationId,
          event.syncType,
          event.startTime.toISOString(),
          event.endTime.toISOString(),
          event.success ? 1 : 0,
          event.itemCount,
          event.dataVolume,
          event.responseTime,
          event.error || null
        );

      logger.debug(`Recorded sync event for ${event.connectorName}`, {
        success: event.success,
        itemCount: event.itemCount,
        responseTime: event.responseTime,
      });
    } catch (error) {
      logger.error('Failed to record sync event:', error as Error);
    }
  }

  /**
   * Get analytics for a specific connector
   */
  async getAnalytics(connectorName: string): Promise<ConnectorAnalytics> {
    try {
      const stats = this.fetchAggregateStats(connectorName);
      const lastSync = this.fetchLastSync(connectorName);
      const lastError = this.fetchLastError(connectorName);

      return this.buildAnalyticsResult(
        connectorName,
        stats,
        lastSync,
        lastError
      );
    } catch (error) {
      logger.error(
        `Failed to get analytics for ${connectorName}:`,
        error as Error
      );
      return this.getEmptyAnalytics(connectorName);
    }
  }

  /**
   * Fetch aggregate statistics
   */
  private fetchAggregateStats(connectorName: string): any {
    return this.db
      .prepare(
        `
      SELECT
        COUNT(*) as total_syncs,
        SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successful_syncs,
        SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failed_syncs,
        AVG(response_time) as avg_response_time,
        SUM(data_volume) as total_data_volume,
        SUM(item_count) as total_items_processed,
        MAX(CASE WHEN success = 1 THEN end_time END) as last_successful_sync
      FROM connector_analytics
      WHERE connector_name = ?
    `
      )
      .get(connectorName) as any;
  }

  /**
   * Fetch last sync record
   */
  private fetchLastSync(connectorName: string): any {
    return this.db
      .prepare(
        `
      SELECT end_time, success, error
      FROM connector_analytics
      WHERE connector_name = ?
      ORDER BY end_time DESC
      LIMIT 1
    `
      )
      .get(connectorName) as any;
  }

  /**
   * Fetch last error record
   */
  private fetchLastError(connectorName: string): any {
    return this.db
      .prepare(
        `
      SELECT error, end_time
      FROM connector_analytics
      WHERE connector_name = ? AND success = 0
      ORDER BY end_time DESC
      LIMIT 1
    `
      )
      .get(connectorName) as any;
  }

  /**
   * Build analytics result from query results
   */
  private buildAnalyticsResult(
    connectorName: string,
    stats: any,
    lastSync: any,
    lastError: any
  ): ConnectorAnalytics {
    const syncCounts = this.extractSyncCounts(stats);
    const timestamps = this.extractTimestamps(stats, lastSync, lastError);
    const metrics = this.extractMetrics(stats, syncCounts);

    return {
      connectorName,
      ...syncCounts,
      ...timestamps,
      lastError: lastError?.error,
      ...metrics,
    };
  }

  /**
   * Extract sync counts from stats
   */
  private extractSyncCounts(stats: any): {
    totalSyncs: number;
    successfulSyncs: number;
    failedSyncs: number;
  } {
    return {
      totalSyncs: stats.total_syncs || 0,
      successfulSyncs: stats.successful_syncs || 0,
      failedSyncs: stats.failed_syncs || 0,
    };
  }

  /**
   * Extract timestamps from stats
   */
  private extractTimestamps(
    stats: any,
    lastSync: any,
    lastError: any
  ): {
    lastSync?: Date;
    lastSuccessfulSync?: Date;
    lastErrorAt?: Date;
  } {
    return {
      lastSync: lastSync?.end_time ? new Date(lastSync.end_time) : undefined,
      lastSuccessfulSync: stats.last_successful_sync
        ? new Date(stats.last_successful_sync)
        : undefined,
      lastErrorAt: lastError?.end_time
        ? new Date(lastError.end_time)
        : undefined,
    };
  }

  /**
   * Extract metrics from stats
   */
  private extractMetrics(
    stats: any,
    syncCounts: { totalSyncs: number; failedSyncs: number }
  ): {
    errorRate: number;
    avgResponseTime: number;
    totalDataVolume: number;
    totalItemsProcessed: number;
  } {
    return {
      errorRate:
        syncCounts.totalSyncs > 0
          ? syncCounts.failedSyncs / syncCounts.totalSyncs
          : 0,
      avgResponseTime: stats.avg_response_time || 0,
      totalDataVolume: stats.total_data_volume || 0,
      totalItemsProcessed: stats.total_items_processed || 0,
    };
  }

  /**
   * Get analytics for all connectors
   */
  async getAllAnalytics(): Promise<Map<string, ConnectorAnalytics>> {
    try {
      // Get distinct connector names
      const connectors = this.db
        .prepare(
          `
        SELECT DISTINCT connector_name
        FROM connector_analytics
      `
        )
        .all() as Array<{ connector_name: string }>;

      const analyticsMap = new Map<string, ConnectorAnalytics>();

      for (const { connector_name } of connectors) {
        const analytics = await this.getAnalytics(connector_name);
        analyticsMap.set(connector_name, analytics);
      }

      return analyticsMap;
    } catch (error) {
      logger.error('Failed to get all analytics:', error as Error);
      return new Map();
    }
  }

  /**
   * Get connector health status
   */
  async getHealth(connectorName: string): Promise<ConnectorHealth> {
    try {
      const analytics = await this.getAnalytics(connectorName);

      // Calculate uptime (percentage of successful syncs)
      const uptime =
        analytics.totalSyncs > 0
          ? (analytics.successfulSyncs / analytics.totalSyncs) * 100
          : 100;

      // Determine health status
      let status: ConnectorHealth['status'] = 'healthy';
      if (analytics.errorRate > 0.5 || uptime < 50) {
        status = 'unhealthy';
      } else if (analytics.errorRate > 0.2 || uptime < 80) {
        status = 'degraded';
      }

      return {
        connectorName,
        status,
        uptime,
        errorRate: analytics.errorRate,
        avgResponseTime: analytics.avgResponseTime,
        lastCheck: new Date(),
      };
    } catch (error) {
      logger.error(
        `Failed to get health for ${connectorName}:`,
        error as Error
      );
      return {
        connectorName,
        status: 'unhealthy',
        uptime: 0,
        errorRate: 1,
        avgResponseTime: 0,
        lastCheck: new Date(),
      };
    }
  }

  /**
   * Get recent sync history
   */
  async getRecentSyncs(
    connectorName: string,
    limit = 10
  ): Promise<SyncEvent[]> {
    try {
      const rows = this.db
        .prepare(
          `
        SELECT *
        FROM connector_analytics
        WHERE connector_name = ?
        ORDER BY end_time DESC
        LIMIT ?
      `
        )
        .all(connectorName, limit) as any[];

      return rows.map((row) => ({
        connectorName: row.connector_name,
        integrationId: row.integration_id,
        syncType: row.sync_type,
        startTime: new Date(row.start_time),
        endTime: new Date(row.end_time),
        success: row.success === 1,
        itemCount: row.item_count,
        dataVolume: row.data_volume,
        responseTime: row.response_time,
        error: row.error || undefined,
      }));
    } catch (error) {
      logger.error(
        `Failed to get recent syncs for ${connectorName}:`,
        error as Error
      );
      return [];
    }
  }

  /**
   * Get performance trends over time
   */
  async getPerformanceTrends(
    connectorName: string,
    days = 7
  ): Promise<
    Array<{ date: string; avgResponseTime: number; syncCount: number }>
  > {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - days);

      const rows = this.db
        .prepare(
          `
        SELECT
          DATE(end_time) as date,
          AVG(response_time) as avg_response_time,
          COUNT(*) as sync_count
        FROM connector_analytics
        WHERE connector_name = ? AND end_time >= ?
        GROUP BY DATE(end_time)
        ORDER BY date ASC
      `
        )
        .all(connectorName, cutoffDate.toISOString()) as any[];

      return rows.map((row) => ({
        date: row.date,
        avgResponseTime: row.avg_response_time,
        syncCount: row.sync_count,
      }));
    } catch (error) {
      logger.error(
        `Failed to get performance trends for ${connectorName}:`,
        error as Error
      );
      return [];
    }
  }

  /**
   * Clear old analytics data
   */
  async cleanupOldData(daysToKeep = 90): Promise<number> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

      const result = this.db
        .prepare(
          `
        DELETE FROM connector_analytics
        WHERE created_at < ?
      `
        )
        .run(cutoffDate.toISOString());

      logger.info(`Cleaned up ${result.changes} old analytics records`);
      return result.changes;
    } catch (error) {
      logger.error('Failed to cleanup old analytics data:', error as Error);
      return 0;
    }
  }

  /**
   * Helper: Generate unique ID
   */
  private generateId(): string {
    return `analytics_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  /**
   * Helper: Get empty analytics object
   */
  private getEmptyAnalytics(connectorName: string): ConnectorAnalytics {
    return {
      connectorName,
      totalSyncs: 0,
      successfulSyncs: 0,
      failedSyncs: 0,
      errorRate: 0,
      avgResponseTime: 0,
      totalDataVolume: 0,
      totalItemsProcessed: 0,
    };
  }
}
