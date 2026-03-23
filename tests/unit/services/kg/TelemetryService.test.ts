/**
 * TelemetryService Unit Tests
 * Story 6-10: No Telemetry by Default
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TelemetryService } from '../../../../src/services/kg/privacy/TelemetryService';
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

describe('TelemetryService', () => {
  let telemetryService: TelemetryService;
  let mockDb: DatabaseService;
  let mockEntityService: any;
  let mockAuditLogService: any;

  beforeEach(() => {
    mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'setting_1',
          type: 'Setting',
          properties: {
            key: 'telemetry_enabled',
            value: false,
          },
        },
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'setting_1',
          type: 'Setting',
          properties: {
            key: 'telemetry_enabled',
            value: true,
          },
        },
      }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0, limit: 50, offset: 0 },
      }),
    };

    mockAuditLogService = {
      logEvent: vi.fn().mockResolvedValue({ success: true }),
    };

    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
    } as any;

    telemetryService = new TelemetryService(
      mockDb,
      mockEntityService,
      mockAuditLogService
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('isTelemetryEnabled', () => {
    it('should return false by default when no setting exists', async () => {
      // No setting entity exists (default mock returns empty)
      const result = await telemetryService.isTelemetryEnabled();

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should return false when setting exists with value false', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'setting_1',
              type: 'Setting',
              properties: {
                key: 'telemetry_enabled',
                value: false,
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await telemetryService.isTelemetryEnabled();

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should return true when setting exists with value true', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'setting_1',
              type: 'Setting',
              properties: {
                key: 'telemetry_enabled',
                value: true,
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await telemetryService.isTelemetryEnabled();

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    it('should query for the telemetry_enabled setting key', async () => {
      await telemetryService.isTelemetryEnabled();

      expect(mockEntityService.queryEntities).toHaveBeenCalledWith(
        { type: 'Setting', properties: { key: 'telemetry_enabled' } },
        { limit: 1 }
      );
    });
  });

  describe('setTelemetryEnabled', () => {
    it('should create a new setting entity when enabling for the first time', async () => {
      const result = await telemetryService.setTelemetryEnabled(true);

      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(true);
      expect(result.data?.opted_in_at).toBeTruthy();
      expect(result.data?.opted_out_at).toBeNull();
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Setting',
        expect.objectContaining({
          key: 'telemetry_enabled',
          value: true,
          category: 'privacy',
        })
      );
    });

    it('should update existing setting when toggling', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'setting_1',
              type: 'Setting',
              properties: {
                key: 'telemetry_enabled',
                value: true,
                opted_in_at: '2026-01-01T00:00:00.000Z',
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await telemetryService.setTelemetryEnabled(false);

      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(false);
      expect(result.data?.opted_out_at).toBeTruthy();
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'setting_1',
        expect.objectContaining({
          properties: expect.objectContaining({
            key: 'telemetry_enabled',
            value: false,
          }),
        })
      );
    });

    it('should log consent change to AuditLogService when enabling', async () => {
      await telemetryService.setTelemetryEnabled(true);

      expect(mockAuditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        'Telemetry enabled by user',
        expect.objectContaining({
          integration: 'telemetry',
          processed_locally: true,
        })
      );
    });

    it('should log consent change to AuditLogService when disabling', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'setting_1',
              type: 'Setting',
              properties: {
                key: 'telemetry_enabled',
                value: true,
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      await telemetryService.setTelemetryEnabled(false);

      expect(mockAuditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        'Telemetry disabled by user',
        expect.objectContaining({
          integration: 'telemetry',
          processed_locally: true,
        })
      );
    });

    it('should not fail if AuditLogService is not provided', async () => {
      const serviceWithoutAudit = new TelemetryService(
        mockDb,
        mockEntityService
      );

      const result = await serviceWithoutAudit.setTelemetryEnabled(true);

      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(true);
    });

    it('should not fail if AuditLogService throws', async () => {
      mockAuditLogService.logEvent.mockRejectedValue(
        new Error('Audit log failure')
      );

      const result = await telemetryService.setTelemetryEnabled(true);

      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(true);
    });
  });

  describe('getTelemetryStatus', () => {
    it('should return disabled status with null dates when no setting exists', async () => {
      const result = await telemetryService.getTelemetryStatus();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        enabled: false,
        opted_in_at: null,
        opted_out_at: null,
        provider_configured: false,
      });
    });

    it('should return enabled status with opt-in date when enabled', async () => {
      const optedInAt = '2026-02-15T10:00:00.000Z';
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'setting_1',
              type: 'Setting',
              properties: {
                key: 'telemetry_enabled',
                value: true,
                opted_in_at: optedInAt,
                opted_out_at: null,
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await telemetryService.getTelemetryStatus();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        enabled: true,
        opted_in_at: optedInAt,
        opted_out_at: null,
        provider_configured: false,
      });
    });
  });

  describe('getTelemetryDataDescription', () => {
    it('should return data description with categories', () => {
      const description = telemetryService.getTelemetryDataDescription();

      expect(description.categories).toBeInstanceOf(Array);
      expect(description.categories.length).toBeGreaterThan(0);
      expect(description.notice).toBeTruthy();
    });

    it('should include feature_usage category', () => {
      const description = telemetryService.getTelemetryDataDescription();
      const featureUsage = description.categories.find(
        (c) => c.name === 'feature_usage'
      );

      expect(featureUsage).toBeDefined();
      expect(featureUsage?.description).toBeTruthy();
      expect(featureUsage?.examples.length).toBeGreaterThan(0);
    });

    it('should include app_info category', () => {
      const description = telemetryService.getTelemetryDataDescription();
      const appInfo = description.categories.find((c) => c.name === 'app_info');

      expect(appInfo).toBeDefined();
      expect(appInfo?.examples).toContain('App version number');
    });

    it('should include a privacy notice about no personal data', () => {
      const description = telemetryService.getTelemetryDataDescription();

      expect(description.notice).toContain('No personal contact data');
      expect(description.notice).toContain('anonymous');
    });
  });

  describe('guard behavior', () => {
    it('should default to disabled when entity query fails', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: false,
        error: 'Database error',
        data: null,
      });

      const result = await telemetryService.isTelemetryEnabled();

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });
  });
});
