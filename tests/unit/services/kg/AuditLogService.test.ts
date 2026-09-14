/**
 * AuditLogService Unit Tests
 * Story 6-6: View Audit Log
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AuditLogService } from '../../../../src/services/kg/privacy/AuditLogService';
import type { DatabaseService } from '../../../../src/types/services';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('AuditLogService', () => {
  let auditLogService: AuditLogService;
  let mockDb: DatabaseService;
  let mockEntityService: any;

  beforeEach(() => {
    mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'audit_1',
          type: 'AuditLog',
          name: null,
          properties: {
            event_type: 'import',
            description: 'Imported 50 contacts from CSV',
            integration: null,
            processed_locally: false,
            metadata_json: null,
            timestamp: '2026-02-16T10:00:00.000Z',
          },
          is_current: 1,
          confidence: 1.0,
          created_at: '2026-02-16T10:00:00.000Z',
          updated_at: '2026-02-16T10:00:00.000Z',
          deleted_at: null,
        },
      }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0, limit: 50, offset: 0 },
      }),
      countEntities: vi.fn().mockResolvedValue({
        success: true,
        data: 0,
      }),
      deleteEntity: vi.fn().mockResolvedValue({ success: true }),
    };

    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
    } as any;

    auditLogService = new AuditLogService(mockDb, mockEntityService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('logEvent', () => {
    it('should create an AuditLog entity for import events', async () => {
      const result = await auditLogService.logEvent(
        'import',
        'Imported 50 contacts from CSV'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.event_type).toBe('import');
      expect(result.data!.description).toBe('Imported 50 contacts from CSV');
      expect(result.data!.timestamp).toBeDefined();

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'AuditLog',
        expect.objectContaining({
          event_type: 'import',
          description: 'Imported 50 contacts from CSV',
          integration: null,
          processed_locally: false,
        })
      );
    });

    it('should store integration source in metadata', async () => {
      await auditLogService.logEvent('sync', 'Synced contacts from Gmail', {
        integration: 'gmail',
      });

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'AuditLog',
        expect.objectContaining({
          event_type: 'sync',
          integration: 'gmail',
        })
      );
    });

    it('should mark AI operations with processed_locally flag', async () => {
      await auditLogService.logEvent(
        'ai_processing',
        'Analyzed 50 contacts for duplicates',
        {
          processed_locally: true,
          metadata_json: JSON.stringify({ contacts_analyzed: 50 }),
        }
      );

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'AuditLog',
        expect.objectContaining({
          event_type: 'ai_processing',
          processed_locally: true,
          metadata_json: JSON.stringify({ contacts_analyzed: 50 }),
        })
      );
    });

    it('should support all event types', async () => {
      const eventTypes = [
        'import',
        'export',
        'sync',
        'ai_processing',
        'consent_change',
        'data_access',
      ] as const;

      for (const eventType of eventTypes) {
        vi.clearAllMocks();
        mockEntityService.createEntity.mockResolvedValue({
          success: true,
          data: {
            id: `audit_${eventType}`,
            type: 'AuditLog',
            properties: {
              event_type: eventType,
              description: `Test ${eventType}`,
              timestamp: '2026-02-16T10:00:00.000Z',
            },
            created_at: '2026-02-16T10:00:00.000Z',
          },
        });

        const result = await auditLogService.logEvent(
          eventType,
          `Test ${eventType}`
        );
        expect(result.success).toBe(true);
        expect(result.data!.event_type).toBe(eventType);
      }
    });

    it('should handle entity creation failure', async () => {
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: false,
        error: 'Database error',
      });

      const result = await auditLogService.logEvent('import', 'Failed import');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('getAuditLog', () => {
    const mockEntities = [
      {
        id: 'audit_1',
        type: 'AuditLog',
        properties: {
          event_type: 'import',
          description: 'Imported contacts',
          integration: null,
          processed_locally: false,
          metadata_json: null,
          timestamp: '2026-02-16T10:00:00.000Z',
        },
        created_at: '2026-02-16T10:00:00.000Z',
      },
      {
        id: 'audit_2',
        type: 'AuditLog',
        properties: {
          event_type: 'ai_processing',
          description: 'Analyzed duplicates',
          integration: null,
          processed_locally: true,
          metadata_json: null,
          timestamp: '2026-02-16T11:00:00.000Z',
        },
        created_at: '2026-02-16T11:00:00.000Z',
      },
      {
        id: 'audit_3',
        type: 'AuditLog',
        properties: {
          event_type: 'sync',
          description: 'Gmail sync completed',
          integration: 'gmail',
          processed_locally: false,
          metadata_json: null,
          timestamp: '2026-02-16T09:00:00.000Z',
        },
        created_at: '2026-02-16T09:00:00.000Z',
      },
    ];

    it('should return paginated audit log entries', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: mockEntities, total: 3, limit: 51, offset: 0 },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 3,
      });

      const result = await auditLogService.getAuditLog();

      expect(result.success).toBe(true);
      expect(result.data!.entries).toHaveLength(3);
      expect(result.data!.total).toBe(3);
      expect(result.data!.limit).toBe(50);
      expect(result.data!.offset).toBe(0);
    });

    it('should sort entries by timestamp descending', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: mockEntities, total: 3, limit: 51, offset: 0 },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 3,
      });

      const result = await auditLogService.getAuditLog();

      expect(result.success).toBe(true);
      const timestamps = result.data!.entries.map((e) => e.timestamp);
      // Most recent first
      expect(timestamps[0]).toBe('2026-02-16T11:00:00.000Z');
      expect(timestamps[1]).toBe('2026-02-16T10:00:00.000Z');
      expect(timestamps[2]).toBe('2026-02-16T09:00:00.000Z');
    });

    // Story 62.6 AC7 — these cases assert only the filter object passed into
    // the mock, never the query result. They stay green against a builder that
    // silently drops `event_type` / `integration`. Real filtering + total are
    // proved in tests/integration/privacy/audit-log-filter-allowlist.test.ts.
    it('should filter by event_type', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [mockEntities[0]],
          total: 1,
          limit: 51,
          offset: 0,
        },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 1,
      });

      const result = await auditLogService.getAuditLog({
        event_type: 'import',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.queryEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'AuditLog',
          properties: { event_type: 'import' },
        }),
        expect.any(Object)
      );
    });

    it('should filter by integration', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [mockEntities[2]],
          total: 1,
          limit: 51,
          offset: 0,
        },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 1,
      });

      const result = await auditLogService.getAuditLog({
        integration: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.queryEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: { integration: 'gmail' },
        }),
        expect.any(Object)
      );
    });

    it('should filter by date range', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: mockEntities, total: 3, limit: 51, offset: 0 },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 3,
      });

      const result = await auditLogService.getAuditLog({
        date_from: '2026-02-16T09:30:00.000Z',
        date_to: '2026-02-16T10:30:00.000Z',
      });

      expect(result.success).toBe(true);
      // Only the import entry at 10:00 should match
      expect(result.data!.entries).toHaveLength(1);
      expect(result.data!.entries[0].event_type).toBe('import');
    });

    it('should support pagination with offset and limit', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [mockEntities[1]], total: 3, limit: 11, offset: 1 },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 3,
      });

      const result = await auditLogService.getAuditLog(
        {},
        { limit: 10, offset: 1 }
      );

      expect(result.success).toBe(true);
      expect(result.data!.limit).toBe(10);
      expect(result.data!.offset).toBe(1);
    });

    it('should return empty result when no entries exist', async () => {
      const result = await auditLogService.getAuditLog();

      expect(result.success).toBe(true);
      expect(result.data!.entries).toHaveLength(0);
      expect(result.data!.total).toBe(0);
    });
  });

  describe('exportAuditLog', () => {
    const mockEntities = [
      {
        id: 'audit_1',
        type: 'AuditLog',
        properties: {
          event_type: 'import',
          description: 'Imported 50 contacts',
          integration: 'csv',
          processed_locally: false,
          metadata_json: null,
          timestamp: '2026-02-16T10:00:00.000Z',
        },
        created_at: '2026-02-16T10:00:00.000Z',
      },
    ];

    it('should export as JSON format', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: mockEntities, total: 1, limit: 10001, offset: 0 },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 1,
      });

      const result = await auditLogService.exportAuditLog('json');

      expect(result.success).toBe(true);
      const parsed = JSON.parse(result.data!);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].event_type).toBe('import');
    });

    it('should export as CSV format', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: mockEntities, total: 1, limit: 10001, offset: 0 },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 1,
      });

      const result = await auditLogService.exportAuditLog('csv');

      expect(result.success).toBe(true);
      const lines = result.data!.split('\n');
      expect(lines[0]).toBe(
        'id,event_type,description,integration,processed_locally,timestamp,metadata_json'
      );
      expect(lines).toHaveLength(2); // header + 1 entry
      expect(lines[1]).toContain('import');
      expect(lines[1]).toContain('Imported 50 contacts');
    });

    it('should support date range filtering on export', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: mockEntities, total: 1, limit: 10001, offset: 0 },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 1,
      });

      const result = await auditLogService.exportAuditLog('json', {
        from: '2026-02-16T00:00:00.000Z',
        to: '2026-02-16T23:59:59.999Z',
      });

      expect(result.success).toBe(true);
    });

    it('should escape CSV values with commas', async () => {
      const entitiesWithComma = [
        {
          id: 'audit_2',
          type: 'AuditLog',
          properties: {
            event_type: 'import',
            description: 'Imported contacts, companies',
            integration: null,
            processed_locally: false,
            metadata_json: null,
            timestamp: '2026-02-16T10:00:00.000Z',
          },
          created_at: '2026-02-16T10:00:00.000Z',
        },
      ];

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: entitiesWithComma,
          total: 1,
          limit: 10001,
          offset: 0,
        },
      });
      mockEntityService.countEntities.mockResolvedValueOnce({
        success: true,
        data: 1,
      });

      const result = await auditLogService.exportAuditLog('csv');

      expect(result.success).toBe(true);
      // Description with comma should be quoted
      expect(result.data).toContain('"Imported contacts, companies"');
    });
  });

  describe('cleanupOldEntries', () => {
    it('should delete entries older than 90 days', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 91);
      const oldTimestamp = oldDate.toISOString();

      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 10);
      const recentTimestamp = recentDate.toISOString();

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'old_audit',
              type: 'AuditLog',
              properties: {
                event_type: 'import',
                timestamp: oldTimestamp,
              },
              created_at: oldTimestamp,
            },
            {
              id: 'recent_audit',
              type: 'AuditLog',
              properties: {
                event_type: 'sync',
                timestamp: recentTimestamp,
              },
              created_at: recentTimestamp,
            },
          ],
          total: 2,
          limit: 10000,
          offset: 0,
        },
      });

      const result = await auditLogService.cleanupOldEntries();

      expect(result.success).toBe(true);
      expect(result.data).toBe(1); // Only the old entry should be deleted
      expect(mockEntityService.deleteEntity).toHaveBeenCalledWith('old_audit');
      expect(mockEntityService.deleteEntity).not.toHaveBeenCalledWith(
        'recent_audit'
      );
    });

    it('should return 0 when no old entries exist', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [], total: 0, limit: 10000, offset: 0 },
      });

      const result = await auditLogService.cleanupOldEntries();

      expect(result.success).toBe(true);
      expect(result.data).toBe(0);
    });

    it('should handle deletion failures gracefully', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100);
      const oldTimestamp = oldDate.toISOString();

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'old_audit_1',
              type: 'AuditLog',
              properties: { timestamp: oldTimestamp },
              created_at: oldTimestamp,
            },
            {
              id: 'old_audit_2',
              type: 'AuditLog',
              properties: { timestamp: oldTimestamp },
              created_at: oldTimestamp,
            },
          ],
          total: 2,
          limit: 10000,
          offset: 0,
        },
      });

      mockEntityService.deleteEntity
        .mockResolvedValueOnce({ success: true })
        .mockResolvedValueOnce({ success: false, error: 'Delete failed' });

      const result = await auditLogService.cleanupOldEntries();

      expect(result.success).toBe(true);
      expect(result.data).toBe(1); // Only one successful deletion
    });
  });
});
