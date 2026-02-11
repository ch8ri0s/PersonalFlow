/**
 * ConnectorAnalyticsService Tests
 *
 * Tests analytics tracking for connector sync operations.
 * Uses a fine-grained mock for the DatabaseService since the global
 * better-sqlite3 mock does not support SQL aggregates, GROUP BY,
 * ORDER BY, LIMIT, DELETE, or sqlite_master queries.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConnectorAnalyticsService } from '../../../src/services/kg/integrations/connectors/ConnectorAnalyticsService';
import type { SyncEvent } from '../../../src/services/kg/integrations/connectors/ConnectorAnalyticsService';
import type { DatabaseService as DatabaseServiceType } from '../../../src/types/services';

/**
 * Helper: create a mock DatabaseService with a prepare() spy
 * that returns configurable statement mocks.
 */
function createMockDbService(): {
  dbService: DatabaseServiceType;
  prepareSpy: ReturnType<typeof vi.fn>;
} {
  const prepareSpy = vi.fn();
  const dbService = {
    prepare: prepareSpy,
    isConnected: () => true,
    initialize: vi.fn(),
  } as unknown as DatabaseServiceType;
  return { dbService, prepareSpy };
}

/**
 * Helper: create a mock prepared statement that returns given values.
 */
function mockStatement(overrides: {
  run?: ReturnType<typeof vi.fn>;
  get?: ReturnType<typeof vi.fn>;
  all?: ReturnType<typeof vi.fn>;
} = {}) {
  return {
    run: overrides.run ?? vi.fn().mockReturnValue({ changes: 0, lastInsertRowid: 0 }),
    get: overrides.get ?? vi.fn().mockReturnValue(null),
    all: overrides.all ?? vi.fn().mockReturnValue([]),
    finalize: vi.fn(),
  };
}

/**
 * Helper: create a sample sync event
 */
function createSyncEvent(overrides: Partial<SyncEvent> = {}): SyncEvent {
  return {
    connectorName: 'gmail',
    integrationId: 'int-1',
    syncType: 'full',
    startTime: new Date('2025-01-01T10:00:00Z'),
    endTime: new Date('2025-01-01T10:01:00Z'),
    success: true,
    itemCount: 100,
    dataVolume: 1024000,
    responseTime: 60000,
    ...overrides,
  };
}

describe('ConnectorAnalyticsService', () => {
  let dbService: DatabaseServiceType;
  let prepareSpy: ReturnType<typeof vi.fn>;
  let analyticsService: ConnectorAnalyticsService;

  beforeEach(() => {
    ({ dbService, prepareSpy } = createMockDbService());
    // By default, every prepare() returns a no-op statement
    prepareSpy.mockReturnValue(mockStatement());
    analyticsService = new ConnectorAnalyticsService(dbService);
  });

  describe('Initialization', () => {
    it('should create analytics table and indexes', async () => {
      await analyticsService.initialize();

      // 4 prepare calls: 1 CREATE TABLE + 3 CREATE INDEX
      expect(prepareSpy).toHaveBeenCalledTimes(4);

      // First call is CREATE TABLE
      const firstCall = prepareSpy.mock.calls[0][0] as string;
      expect(firstCall).toContain('CREATE TABLE IF NOT EXISTS connector_analytics');

      // Remaining calls are CREATE INDEX
      const indexCalls = prepareSpy.mock.calls.slice(1).map((c: any[]) => c[0] as string);
      expect(indexCalls).toHaveLength(3);
      for (const sql of indexCalls) {
        expect(sql).toContain('CREATE INDEX IF NOT EXISTS idx_analytics_');
      }
    });

    it('should only initialize once', async () => {
      await analyticsService.initialize();
      const callCountAfterFirst = prepareSpy.mock.calls.length;

      await analyticsService.initialize(); // Second call should be a no-op
      expect(prepareSpy.mock.calls.length).toBe(callCountAfterFirst);
    });
  });

  describe('Sync Event Recording', () => {
    beforeEach(async () => {
      await analyticsService.initialize();
      prepareSpy.mockClear();
    });

    it('should record successful sync event', async () => {
      const insertStmt = mockStatement();
      prepareSpy.mockReturnValue(insertStmt);

      const event = createSyncEvent();
      await analyticsService.recordSync(event);

      expect(prepareSpy).toHaveBeenCalledTimes(1);
      const sql = prepareSpy.mock.calls[0][0] as string;
      expect(sql).toContain('INSERT INTO connector_analytics');

      // Verify the params passed to run()
      const runArgs = insertStmt.run.mock.calls[0];
      expect(runArgs[0]).toMatch(/^analytics_/); // id
      expect(runArgs[1]).toBe('gmail'); // connector_name
      expect(runArgs[2]).toBe('int-1'); // integration_id
      expect(runArgs[3]).toBe('full'); // sync_type
      expect(runArgs[6]).toBe(1); // success (boolean converted to 1)
      expect(runArgs[7]).toBe(100); // item_count
      expect(runArgs[8]).toBe(1024000); // data_volume
      expect(runArgs[9]).toBe(60000); // response_time
      expect(runArgs[10]).toBeNull(); // error (null when no error)
    });

    it('should record failed sync event with error', async () => {
      const insertStmt = mockStatement();
      prepareSpy.mockReturnValue(insertStmt);

      const event = createSyncEvent({
        connectorName: 'linkedin',
        integrationId: 'int-456',
        syncType: 'incremental',
        success: false,
        itemCount: 0,
        dataVolume: 0,
        responseTime: 30000,
        error: 'Rate limit exceeded',
      });

      await analyticsService.recordSync(event);

      const runArgs = insertStmt.run.mock.calls[0];
      expect(runArgs[1]).toBe('linkedin');
      expect(runArgs[6]).toBe(0); // success = false → 0
      expect(runArgs[10]).toBe('Rate limit exceeded');
    });
  });

  describe('Analytics Retrieval', () => {
    beforeEach(async () => {
      await analyticsService.initialize();
      prepareSpy.mockClear();
    });

    it('should get analytics for connector', async () => {
      // Mock the 3 queries: aggregate stats, last sync, last error
      let callIndex = 0;
      prepareSpy.mockImplementation((sql: string) => {
        callIndex++;
        if (sql.includes('COUNT(*)')) {
          // Aggregate stats query
          return mockStatement({
            get: vi.fn().mockReturnValue({
              total_syncs: 3,
              successful_syncs: 2,
              failed_syncs: 1,
              avg_response_time: 50000,
              total_data_volume: 1536000,
              total_items_processed: 150,
              last_successful_sync: '2025-01-01T11:00:30Z',
            }),
          });
        } else if (sql.includes('ORDER BY end_time DESC') && !sql.includes('success = 0')) {
          // Last sync query
          return mockStatement({
            get: vi.fn().mockReturnValue({
              end_time: '2025-01-01T12:01:00Z',
              success: 0,
              error: 'Network error',
            }),
          });
        } else if (sql.includes('success = 0')) {
          // Last error query
          return mockStatement({
            get: vi.fn().mockReturnValue({
              error: 'Network error',
              end_time: '2025-01-01T12:01:00Z',
            }),
          });
        }
        return mockStatement();
      });

      const analytics = await analyticsService.getAnalytics('gmail');

      expect(analytics).toMatchObject({
        connectorName: 'gmail',
        totalSyncs: 3,
        successfulSyncs: 2,
        failedSyncs: 1,
        errorRate: 1 / 3,
        avgResponseTime: 50000,
        totalDataVolume: 1536000,
        totalItemsProcessed: 150,
      });

      expect(analytics.lastSync).toBeDefined();
      expect(analytics.lastError).toBe('Network error');
    });

    it('should return empty analytics for unknown connector', async () => {
      // All queries return null/empty
      prepareSpy.mockReturnValue(
        mockStatement({
          get: vi.fn().mockReturnValue({
            total_syncs: 0,
            successful_syncs: 0,
            failed_syncs: 0,
            avg_response_time: 0,
            total_data_volume: 0,
            total_items_processed: 0,
            last_successful_sync: null,
          }),
        })
      );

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
      // First call: get distinct connector names
      // Subsequent calls: getAnalytics for each connector
      let callCount = 0;
      prepareSpy.mockImplementation((sql: string) => {
        callCount++;
        if (sql.includes('DISTINCT connector_name')) {
          return mockStatement({
            all: vi.fn().mockReturnValue([
              { connector_name: 'gmail' },
              { connector_name: 'linkedin' },
            ]),
          });
        }
        // For getAnalytics queries, return minimal stats
        if (sql.includes('COUNT(*)')) {
          return mockStatement({
            get: vi.fn().mockReturnValue({
              total_syncs: 1,
              successful_syncs: 1,
              failed_syncs: 0,
              avg_response_time: 1000,
              total_data_volume: 100,
              total_items_processed: 10,
              last_successful_sync: null,
            }),
          });
        }
        return mockStatement({
          get: vi.fn().mockReturnValue(null),
        });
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
      prepareSpy.mockClear();
    });

    it('should return healthy status for connector with no errors', async () => {
      prepareSpy.mockImplementation((sql: string) => {
        if (sql.includes('COUNT(*)')) {
          return mockStatement({
            get: vi.fn().mockReturnValue({
              total_syncs: 5,
              successful_syncs: 5,
              failed_syncs: 0,
              avg_response_time: 60000,
              total_data_volume: 5000000,
              total_items_processed: 500,
              last_successful_sync: new Date().toISOString(),
            }),
          });
        }
        return mockStatement({
          get: vi.fn().mockReturnValue(null),
        });
      });

      const health = await analyticsService.getHealth('gmail');

      expect(health.status).toBe('healthy');
      expect(health.uptime).toBe(100);
      expect(health.errorRate).toBe(0);
    });

    it('should return degraded status for connector with some errors', async () => {
      // 7 successful, 3 failed = 30% error rate → degraded
      prepareSpy.mockImplementation((sql: string) => {
        if (sql.includes('COUNT(*)')) {
          return mockStatement({
            get: vi.fn().mockReturnValue({
              total_syncs: 10,
              successful_syncs: 7,
              failed_syncs: 3,
              avg_response_time: 60000,
              total_data_volume: 7000000,
              total_items_processed: 700,
              last_successful_sync: new Date().toISOString(),
            }),
          });
        }
        if (sql.includes('success = 0')) {
          return mockStatement({
            get: vi.fn().mockReturnValue({
              error: 'Error',
              end_time: new Date().toISOString(),
            }),
          });
        }
        return mockStatement({
          get: vi.fn().mockReturnValue({
            end_time: new Date().toISOString(),
            success: 0,
            error: 'Error',
          }),
        });
      });

      const health = await analyticsService.getHealth('gmail');

      expect(health.status).toBe('degraded');
      expect(health.uptime).toBe(70);
      expect(health.errorRate).toBe(0.3);
    });

    it('should return unhealthy status for connector with many errors', async () => {
      // 3 successful, 7 failed = 70% error rate → unhealthy
      prepareSpy.mockImplementation((sql: string) => {
        if (sql.includes('COUNT(*)')) {
          return mockStatement({
            get: vi.fn().mockReturnValue({
              total_syncs: 10,
              successful_syncs: 3,
              failed_syncs: 7,
              avg_response_time: 60000,
              total_data_volume: 3000000,
              total_items_processed: 300,
              last_successful_sync: new Date().toISOString(),
            }),
          });
        }
        if (sql.includes('success = 0')) {
          return mockStatement({
            get: vi.fn().mockReturnValue({
              error: 'Error',
              end_time: new Date().toISOString(),
            }),
          });
        }
        return mockStatement({
          get: vi.fn().mockReturnValue({
            end_time: new Date().toISOString(),
            success: 0,
            error: 'Error',
          }),
        });
      });

      const health = await analyticsService.getHealth('gmail');

      expect(health.status).toBe('unhealthy');
      expect(health.uptime).toBe(30);
      expect(health.errorRate).toBe(0.7);
    });
  });

  describe('Recent Syncs', () => {
    beforeEach(async () => {
      await analyticsService.initialize();
      prepareSpy.mockClear();
    });

    it('should get recent syncs with default limit', async () => {
      const mockRows = Array.from({ length: 10 }, (_, i) => ({
        connector_name: 'gmail',
        integration_id: 'int-1',
        sync_type: 'incremental',
        start_time: new Date(Date.now() - (10 - i) * 60000).toISOString(),
        end_time: new Date(Date.now() - (10 - i) * 60000 + 10000).toISOString(),
        success: i % 3 !== 0 ? 1 : 0,
        item_count: i * 10,
        data_volume: i * 10000,
        response_time: 10000,
        error: i % 3 === 0 ? 'Test error' : null,
      }));

      prepareSpy.mockReturnValue(
        mockStatement({
          all: vi.fn().mockReturnValue(mockRows),
        })
      );

      const syncs = await analyticsService.getRecentSyncs('gmail');

      expect(syncs).toHaveLength(10);
      expect(syncs[0].connectorName).toBe('gmail');
    });

    it('should get recent syncs with custom limit', async () => {
      const mockRows = Array.from({ length: 5 }, (_, i) => ({
        connector_name: 'gmail',
        integration_id: 'int-1',
        sync_type: 'incremental',
        start_time: new Date().toISOString(),
        end_time: new Date().toISOString(),
        success: 1,
        item_count: 100,
        data_volume: 1024000,
        response_time: 10000,
        error: null,
      }));

      prepareSpy.mockReturnValue(
        mockStatement({
          all: vi.fn().mockReturnValue(mockRows),
        })
      );

      const syncs = await analyticsService.getRecentSyncs('gmail', 5);

      expect(syncs).toHaveLength(5);
    });

    it('should return syncs in descending order', async () => {
      const now = Date.now();
      const mockRows = [
        {
          connector_name: 'gmail',
          integration_id: 'int-1',
          sync_type: 'incremental',
          start_time: new Date(now - 1000).toISOString(),
          end_time: new Date(now).toISOString(),
          success: 1,
          item_count: 100,
          data_volume: 100000,
          response_time: 1000,
          error: null,
        },
        {
          connector_name: 'gmail',
          integration_id: 'int-1',
          sync_type: 'incremental',
          start_time: new Date(now - 61000).toISOString(),
          end_time: new Date(now - 60000).toISOString(),
          success: 1,
          item_count: 50,
          data_volume: 50000,
          response_time: 1000,
          error: null,
        },
        {
          connector_name: 'gmail',
          integration_id: 'int-1',
          sync_type: 'incremental',
          start_time: new Date(now - 121000).toISOString(),
          end_time: new Date(now - 120000).toISOString(),
          success: 1,
          item_count: 30,
          data_volume: 30000,
          response_time: 1000,
          error: null,
        },
      ];

      prepareSpy.mockReturnValue(
        mockStatement({
          all: vi.fn().mockReturnValue(mockRows),
        })
      );

      const syncs = await analyticsService.getRecentSyncs('gmail', 3);

      expect(syncs[0].endTime.getTime()).toBeGreaterThan(syncs[1].endTime.getTime());
      expect(syncs[1].endTime.getTime()).toBeGreaterThan(syncs[2].endTime.getTime());
    });
  });

  describe('Performance Trends', () => {
    beforeEach(async () => {
      await analyticsService.initialize();
      prepareSpy.mockClear();
    });

    it('should get performance trends', async () => {
      const mockRows = [
        { date: '2025-01-08', avg_response_time: 1000, sync_count: 3 },
        { date: '2025-01-09', avg_response_time: 1100, sync_count: 3 },
        { date: '2025-01-10', avg_response_time: 1200, sync_count: 3 },
      ];

      prepareSpy.mockReturnValue(
        mockStatement({
          all: vi.fn().mockReturnValue(mockRows),
        })
      );

      const trends = await analyticsService.getPerformanceTrends('gmail', 7);

      expect(trends.length).toBeGreaterThan(0);
      expect(trends[0]).toHaveProperty('date');
      expect(trends[0]).toHaveProperty('avgResponseTime');
      expect(trends[0]).toHaveProperty('syncCount');
    });

    it('should show performance degradation over time', async () => {
      const mockRows = [
        { date: '2025-01-01', avg_response_time: 1000, sync_count: 3 },
        { date: '2025-01-02', avg_response_time: 1100, sync_count: 3 },
        { date: '2025-01-03', avg_response_time: 1200, sync_count: 3 },
        { date: '2025-01-04', avg_response_time: 1300, sync_count: 3 },
        { date: '2025-01-05', avg_response_time: 1400, sync_count: 3 },
      ];

      prepareSpy.mockReturnValue(
        mockStatement({
          all: vi.fn().mockReturnValue(mockRows),
        })
      );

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
      prepareSpy.mockClear();
    });

    it('should cleanup old analytics data', async () => {
      const deleteStmt = mockStatement({
        run: vi.fn().mockReturnValue({ changes: 5, lastInsertRowid: 0 }),
      });
      prepareSpy.mockReturnValue(deleteStmt);

      const deleted = await analyticsService.cleanupOldData(90);

      expect(deleted).toBe(5);

      // Verify DELETE query was executed
      const sql = prepareSpy.mock.calls[0][0] as string;
      expect(sql).toContain('DELETE FROM connector_analytics');
      expect(sql).toContain('created_at');
    });

    it('should return 0 when no old data exists', async () => {
      const deleteStmt = mockStatement({
        run: vi.fn().mockReturnValue({ changes: 0, lastInsertRowid: 0 }),
      });
      prepareSpy.mockReturnValue(deleteStmt);

      const deleted = await analyticsService.cleanupOldData(90);

      expect(deleted).toBe(0);
    });
  });
});
