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

/**
 * ConnectorAnalyticsService tracks and aggregates connector metrics
 */
export class ConnectorAnalyticsService {
  private initialized = false;

  constructor(private readonly db: DatabaseServiceType) {}

  /**
   * Initialize analytics service.
   * Table creation moved to migration 20260403000000-create-connector-analytics-table.
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    logger.info('Connector analytics service initialized');
    this.initialized = true;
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
