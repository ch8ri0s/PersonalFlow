/**
 * ConnectorAnalyticsService Tests
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { ConnectorAnalyticsService } from '../../../src/services/kg/integrations/connectors/ConnectorAnalyticsService';
import type { DatabaseService as DatabaseServiceType } from '../../../src/types/services';

describe('ConnectorAnalyticsService', () => {
  let db: Database.Database;
  let dbService: DatabaseServiceType;
  let analyticsService: ConnectorAnalyticsService;

  beforeEach(() => {
    // Create in-memory database
    db = new Database(':memory:');

    // Mock database service
    dbService = {
      prepare: (sql: string) => db.prepare(sql),
      isConnected: () => true,
      initialize: vi.fn(),
    } as any;

    analyticsService = new ConnectorAnalyticsService(dbService);
  });

  afterEach(() => {
    db.close();
  });

  describe('Initialization', () => {
    it('should create analytics table', async () => {
      await analyticsService.initialize();

      const tableExists = db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='table' AND name='connector_analytics'`
        )
        .get();

      expect(tableExists).toBeDefined();
    });

    it('should create indexes', async () => {
      await analyticsService.initialize();

      const indexes = db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_analytics_%'`
        )
        .all();

      expect(indexes.length).toBeGreaterThan(0);
    });

    it('should only initialize once', async () => {
      await analyticsService.initialize();
      await analyticsService.initialize(); // Should not throw
    });
  });

  describe('Sync Event Recording', () => {
    beforeEach(async () => {
      await analyticsService.initialize();
    });

    it('should record successful sync event', async () => {
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'int-123',
        syncType: 'full',
        startTime: new Date('2025-01-01T10:00:00Z'),
        endTime: new Date('2025-01-01T10:01:00Z'),
        success: true,
        itemCount: 100,
        dataVolume: 1024000,
        responseTime: 60000,
      });

      const events = db
        .prepare('SELECT * FROM connector_analytics WHERE connector_name = ?')
        .all('gmail');

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        connector_name: 'gmail',
        success: 1,
        item_count: 100,
        data_volume: 1024000,
        response_time: 60000,
      });
    });

    it('should record failed sync event with error', async () => {
      await analyticsService.recordSync({
        connectorName: 'linkedin',
        integrationId: 'int-456',
        syncType: 'incremental',
        startTime: new Date('2025-01-01T11:00:00Z'),
        endTime: new Date('2025-01-01T11:00:30Z'),
        success: false,
        itemCount: 0,
        dataVolume: 0,
        responseTime: 30000,
        error: 'Rate limit exceeded',
      });

      const events = db
        .prepare('SELECT * FROM connector_analytics WHERE connector_name = ?')
        .all('linkedin');

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        connector_name: 'linkedin',
        success: 0,
        error: 'Rate limit exceeded',
      });
    });
  });

  describe('Analytics Retrieval', () => {
    beforeEach(async () => {
      await analyticsService.initialize();

      // Record some test events
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'int-1',
        syncType: 'full',
        startTime: new Date('2025-01-01T10:00:00Z'),
        endTime: new Date('2025-01-01T10:01:00Z'),
        success: true,
        itemCount: 100,
        dataVolume: 1024000,
        responseTime: 60000,
      });

      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'int-1',
        syncType: 'incremental',
        startTime: new Date('2025-01-01T11:00:00Z'),
        endTime: new Date('2025-01-01T11:00:30Z'),
        success: true,
        itemCount: 50,
        dataVolume: 512000,
        responseTime: 30000,
      });

      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'int-1',
        syncType: 'manual',
        startTime: new Date('2025-01-01T12:00:00Z'),
        endTime: new Date('2025-01-01T12:01:00Z'),
        success: false,
        itemCount: 0,
        dataVolume: 0,
        responseTime: 60000,
        error: 'Network error',
      });
    });

    it('should get analytics for connector', async () => {
      const analytics = await analyticsService.getAnalytics('gmail');

      expect(analytics).toMatchObject({
        connectorName: 'gmail',
        totalSyncs: 3,
        successfulSyncs: 2,
        failedSyncs: 1,
        errorRate: 1 / 3,
        avgResponseTime: 50000, // (60000 + 30000 + 60000) / 3
        totalDataVolume: 1536000, // 1024000 + 512000 + 0
        totalItemsProcessed: 150, // 100 + 50 + 0
      });

      expect(analytics.lastSync).toBeDefined();
      expect(analytics.lastError).toBe('Network error');
    });

    it('should return empty analytics for unknown connector', async () => {
      const analytics = await analyticsService.getAnalytics('unknown');

      expect(analytics).toMatchObject({
        connectorName: 'unknown',
        totalSyncs: 0,
        successfulSyncs: 0,
        failedSyncs: 0,
        errorRate: 0,
      });
    });

    it('should get all analytics', async () => {
      // Add events for another connector
      await analyticsService.recordSync({
        connectorName: 'linkedin',
        integrationId: 'int-2',
        syncType: 'full',
        startTime: new Date(),
        endTime: new Date(),
        success: true,
        itemCount: 75,
        dataVolume: 768000,
        responseTime: 45000,
      });

      const analyticsMap = await analyticsService.getAllAnalytics();

      expect(analyticsMap.size).toBe(2);
      expect(analyticsMap.has('gmail')).toBe(true);
      expect(analyticsMap.has('linkedin')).toBe(true);
    });
  });

  describe('Health Status', () => {
    beforeEach(async () => {
      await analyticsService.initialize();
    });

    it('should return healthy status for connector with no errors', async () => {
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'int-1',
        syncType: 'full',
        startTime: new Date(),
        endTime: new Date(),
        success: true,
        itemCount: 100,
        dataVolume: 1024000,
        responseTime: 60000,
      });

      const health = await analyticsService.getHealth('gmail');

      expect(health.status).toBe('healthy');
      expect(health.uptime).toBe(100);
      expect(health.errorRate).toBe(0);
    });

    it('should return degraded status for connector with some errors', async () => {
      // 7 successful, 3 failed = 30% error rate
      for (let i = 0; i < 7; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'int-1',
          syncType: 'full',
          startTime: new Date(),
          endTime: new Date(),
          success: true,
          itemCount: 100,
          dataVolume: 1024000,
          responseTime: 60000,
        });
      }

      for (let i = 0; i < 3; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'int-1',
          syncType: 'full',
          startTime: new Date(),
          endTime: new Date(),
          success: false,
          itemCount: 0,
          dataVolume: 0,
          responseTime: 60000,
          error: 'Error',
        });
      }

      const health = await analyticsService.getHealth('gmail');

      expect(health.status).toBe('degraded');
      expect(health.uptime).toBe(70);
      expect(health.errorRate).toBe(0.3);
    });

    it('should return unhealthy status for connector with many errors', async () => {
      // 3 successful, 7 failed = 70% error rate
      for (let i = 0; i < 3; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'int-1',
          syncType: 'full',
          startTime: new Date(),
          endTime: new Date(),
          success: true,
          itemCount: 100,
          dataVolume: 1024000,
          responseTime: 60000,
        });
      }

      for (let i = 0; i < 7; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'int-1',
          syncType: 'full',
          startTime: new Date(),
          endTime: new Date(),
          success: false,
          itemCount: 0,
          dataVolume: 0,
          responseTime: 60000,
          error: 'Error',
        });
      }

      const health = await analyticsService.getHealth('gmail');

      expect(health.status).toBe('unhealthy');
      expect(health.uptime).toBe(30);
      expect(health.errorRate).toBe(0.7);
    });
  });

  describe('Recent Syncs', () => {
    beforeEach(async () => {
      await analyticsService.initialize();

      // Record 15 events
      for (let i = 0; i < 15; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'int-1',
          syncType: 'incremental',
          startTime: new Date(Date.now() - (15 - i) * 60000),
          endTime: new Date(Date.now() - (15 - i) * 60000 + 10000),
          success: i % 3 !== 0, // Every 3rd one fails
          itemCount: i * 10,
          dataVolume: i * 10000,
          responseTime: 10000,
          error: i % 3 === 0 ? 'Test error' : undefined,
        });
      }
    });

    it('should get recent syncs with default limit', async () => {
      const syncs = await analyticsService.getRecentSyncs('gmail');

      expect(syncs).toHaveLength(10); // Default limit
      expect(syncs[0].connectorName).toBe('gmail');
    });

    it('should get recent syncs with custom limit', async () => {
      const syncs = await analyticsService.getRecentSyncs('gmail', 5);

      expect(syncs).toHaveLength(5);
    });

    it('should return syncs in descending order', async () => {
      const syncs = await analyticsService.getRecentSyncs('gmail', 3);

      expect(syncs[0].endTime.getTime()).toBeGreaterThan(syncs[1].endTime.getTime());
      expect(syncs[1].endTime.getTime()).toBeGreaterThan(syncs[2].endTime.getTime());
    });
  });

  describe('Performance Trends', () => {
    beforeEach(async () => {
      await analyticsService.initialize();

      // Record events over multiple days
      const baseDate = new Date('2025-01-01T00:00:00Z');

      for (let day = 0; day < 10; day++) {
        for (let hour = 0; hour < 3; hour++) {
          const date = new Date(baseDate);
          date.setDate(date.getDate() + day);
          date.setHours(hour);

          await analyticsService.recordSync({
            connectorName: 'gmail',
            integrationId: 'int-1',
            syncType: 'incremental',
            startTime: date,
            endTime: new Date(date.getTime() + (1000 + day * 100)), // Increasing response time
            success: true,
            itemCount: 100,
            dataVolume: 1024000,
            responseTime: 1000 + day * 100,
          });
        }
      }
    });

    it('should get performance trends', async () => {
      const trends = await analyticsService.getPerformanceTrends('gmail', 7);

      expect(trends.length).toBeGreaterThan(0);
      expect(trends[0]).toHaveProperty('date');
      expect(trends[0]).toHaveProperty('avgResponseTime');
      expect(trends[0]).toHaveProperty('syncCount');
    });

    it('should show performance degradation over time', async () => {
      const trends = await analyticsService.getPerformanceTrends('gmail', 10);

      if (trends.length >= 2) {
        const firstDay = trends[0];
        const lastDay = trends[trends.length - 1];

        expect(lastDay.avgResponseTime).toBeGreaterThan(firstDay.avgResponseTime);
      }
    });
  });

  describe('Data Cleanup', () => {
    beforeEach(async () => {
      await analyticsService.initialize();
    });

    it('should cleanup old analytics data', async () => {
      // Record old events
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100); // 100 days ago

      for (let i = 0; i < 5; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'int-1',
          syncType: 'full',
          startTime: oldDate,
          endTime: new Date(oldDate.getTime() + 10000),
          success: true,
          itemCount: 100,
          dataVolume: 1024000,
          responseTime: 10000,
        });
      }

      // Record recent events
      for (let i = 0; i < 3; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'int-1',
          syncType: 'full',
          startTime: new Date(),
          endTime: new Date(),
          success: true,
          itemCount: 100,
          dataVolume: 1024000,
          responseTime: 10000,
        });
      }

      const deleted = await analyticsService.cleanupOldData(90); // Keep 90 days

      expect(deleted).toBe(5); // Should delete 5 old events

      const remaining = db
        .prepare('SELECT COUNT(*) as count FROM connector_analytics')
        .get() as any;

      expect(remaining.count).toBe(3); // Only recent events remain
    });
  });
});
