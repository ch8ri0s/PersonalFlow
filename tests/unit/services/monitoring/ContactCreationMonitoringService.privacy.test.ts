/**
 * Privacy-focused unit tests for ContactCreationMonitoringService
 */
import { ContactCreationMonitoringService } from '../../../../src/services/monitoring/ContactCreationMonitoringService';
import { OpikService } from '../../../../src/services/OpikService';
import { AnalyticsService } from '../../../../src/services/AnalyticsService';
import { PerformanceMonitoringService } from '../../../../src/services/PerformanceMonitoringService';

// Mock dependencies
const mockOpikService = {
  isEnabled: jest.fn(),
  createTrace: jest.fn(),
  completeTrace: jest.fn(),
  logLLMCall: jest.fn(),
  setEnabled: jest.fn(),
} as jest.Mocked<Partial<OpikService>>;

const mockAnalyticsService = {
  isEnabled: jest.fn(),
  trackEvent: jest.fn(),
  setEnabled: jest.fn(),
} as jest.Mocked<Partial<AnalyticsService>>;

const mockPerformanceService = {
  addAlert: jest.fn(),
} as jest.Mocked<Partial<PerformanceMonitoringService>>;

const mockSettingsService = {
  get: jest.fn(),
} as any;

describe('ContactCreationMonitoringService - Privacy Features', () => {
  let monitoringService: ContactCreationMonitoringService;

  beforeEach(() => {
    jest.clearAllMocks();

    // Default privacy settings - analytics enabled
    mockSettingsService.get.mockImplementation(
      (key: string, defaultValue: any) => {
        switch (key) {
          case 'analyticsSettings':
            return Promise.resolve({ enabled: true });
          case 'debugTraces':
            return Promise.resolve(true);
          case 'analyticsEnabled':
            return Promise.resolve(true);
          default:
            return Promise.resolve(defaultValue);
        }
      }
    );

    mockOpikService.isEnabled.mockReturnValue(true);
    mockAnalyticsService.isEnabled.mockReturnValue(true);

    monitoringService = new ContactCreationMonitoringService(
      mockOpikService as OpikService,
      mockPerformanceService as PerformanceMonitoringService,
      mockAnalyticsService as AnalyticsService,
      mockSettingsService
    );
  });

  describe('Privacy Settings Loading', () => {
    it('should load privacy settings during initialization', async () => {
      await monitoringService.initialize();

      expect(mockSettingsService.get).toHaveBeenCalledWith(
        'analyticsSettings',
        {}
      );
      expect(mockSettingsService.get).toHaveBeenCalledWith(
        'debugTraces',
        false
      );
      expect(mockSettingsService.get).toHaveBeenCalledWith(
        'analyticsEnabled',
        false
      );
    });

    it('should default to conservative privacy settings on error', async () => {
      mockSettingsService.get.mockRejectedValue(
        new Error('Settings unavailable')
      );

      await monitoringService.initialize();

      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
    });

    it('should respect disabled analytics settings', async () => {
      mockSettingsService.get.mockImplementation(
        (key: string, defaultValue: any) => {
          switch (key) {
            case 'analyticsSettings':
              return Promise.resolve({ enabled: false });
            case 'debugTraces':
              return Promise.resolve(false);
            case 'analyticsEnabled':
              return Promise.resolve(false);
            default:
              return Promise.resolve(defaultValue);
          }
        }
      );

      await monitoringService.initialize();

      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
    });
  });

  describe('Privacy-Aware Operation Tracking', () => {
    beforeEach(async () => {
      await monitoringService.initialize();
    });

    it('should create Opik traces when privacy allows', async () => {
      mockOpikService.createTrace.mockResolvedValue('trace-123');

      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'test-feature',
          userId: 'user-123',
        }
      );

      expect(mockOpikService.createTrace).toHaveBeenCalledWith(
        'contact-creation-duplicate_detection',
        expect.objectContaining({
          operation: 'duplicate_detection',
        }),
        expect.objectContaining({
          operationId,
          service: 'contact-creation-monitoring',
        }),
        expect.arrayContaining([
          'contact-creation',
          'duplicate_detection',
          'test-feature',
        ])
      );
    });

    it('should not create Opik traces when privacy disallowed', async () => {
      await monitoringService.updatePrivacySettings({
        allowOpikTracing: false,
      });

      await monitoringService.startOperation('duplicate_detection', {
        feature: 'test-feature',
        userId: 'user-123',
      });

      expect(mockOpikService.createTrace).not.toHaveBeenCalled();
    });

    it('should complete Opik traces when privacy allows', async () => {
      mockOpikService.createTrace.mockResolvedValue('trace-123');

      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'test-feature',
        }
      );

      await monitoringService.completeOperation(
        operationId,
        true,
        { confidence: 85 },
        undefined,
        { latencyMs: 1200 }
      );

      expect(mockOpikService.completeTrace).toHaveBeenCalledWith(
        'trace-123',
        { confidence: 85 },
        expect.objectContaining({
          latencyMs: 1200,
        }),
        [{ name: 'success', value: 1 }]
      );
    });

    it('should not complete Opik traces when privacy disallowed', async () => {
      // Start with privacy enabled
      mockOpikService.createTrace.mockResolvedValue('trace-123');
      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'test-feature',
        }
      );

      // Disable privacy
      await monitoringService.updatePrivacySettings({
        allowOpikTracing: false,
      });

      await monitoringService.completeOperation(operationId, true, {
        confidence: 85,
      });

      expect(mockOpikService.completeTrace).not.toHaveBeenCalled();
    });

    it('should send analytics events when privacy allows', async () => {
      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'test-feature',
          userId: 'user-123',
        }
      );

      await monitoringService.completeOperation(
        operationId,
        true,
        { confidence: 85 },
        undefined,
        { latencyMs: 1200 }
      );

      expect(mockAnalyticsService.trackEvent).toHaveBeenCalledWith({
        event: 'contact_creation_operation_completed',
        distinctId: 'user-123',
        properties: expect.objectContaining({
          operation: 'duplicate_detection',
          success: true,
          latencyMs: 1200,
        }),
      });
    });

    it('should not send analytics events when privacy disallowed', async () => {
      await monitoringService.updatePrivacySettings({
        allowAnalyticsTracking: false,
      });

      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'test-feature',
          userId: 'user-123',
        }
      );

      await monitoringService.completeOperation(operationId, true, {
        confidence: 85,
      });

      expect(mockAnalyticsService.trackEvent).not.toHaveBeenCalled();
    });
  });

  describe('Data Deletion', () => {
    beforeEach(async () => {
      await monitoringService.initialize();

      // Create some test data
      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'test',
        }
      );
      await monitoringService.completeOperation(operationId, true, {});
    });

    it('should delete all local monitoring data', async () => {
      const result = await monitoringService.deleteAllLocalData();

      expect(result.metricsDeleted).toBeGreaterThan(0);
      expect(result.alertsDeleted).toBeGreaterThanOrEqual(0);
      expect(result.costsDeleted).toBeGreaterThanOrEqual(0);

      // Verify data is actually deleted
      const stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(0);
    });

    it('should attempt to delete external tracking data', async () => {
      const result = await monitoringService.deleteExternalTrackingData();

      expect(result.opikDeletionAttempted).toBe(true);
      expect(result.analyticsDeletionAttempted).toBe(true);
      expect(mockOpikService.setEnabled).toHaveBeenCalledWith(false);
      expect(mockAnalyticsService.setEnabled).toHaveBeenCalledWith(false);
    });

    it('should handle external service errors gracefully', async () => {
      mockOpikService.setEnabled!.mockRejectedValue(new Error('Opik error'));
      mockAnalyticsService.setEnabled!.mockRejectedValue(
        new Error('Analytics error')
      );

      const result = await monitoringService.deleteExternalTrackingData();

      expect(result.warnings).toContain('Failed to disable Opik tracing');
      expect(result.warnings).toContain('Failed to disable analytics tracking');
    });
  });

  describe('Privacy Settings Management', () => {
    beforeEach(async () => {
      await monitoringService.initialize();
    });

    it('should update privacy settings', async () => {
      await monitoringService.updatePrivacySettings({
        allowAnalyticsTracking: false,
        allowOpikTracing: false,
        dataRetentionDays: 3,
      });

      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
      expect(config.dataRetentionDays).toBe(3);
    });

    it('should delete local data when local metrics are disabled', async () => {
      // Create some test data first
      const operationId = await monitoringService.startOperation('test', {
        feature: 'test',
      });
      await monitoringService.completeOperation(operationId, true, {});

      await monitoringService.updatePrivacySettings({
        allowLocalMetrics: false,
      });

      const stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(0);
    });

    it('should provide comprehensive privacy status', () => {
      const status = monitoringService.getPrivacyStatus();

      expect(status).toHaveProperty('config');
      expect(status).toHaveProperty('dataStored');
      expect(status).toHaveProperty('externalServices');

      expect(status.config).toHaveProperty('allowAnalyticsTracking');
      expect(status.config).toHaveProperty('allowOpikTracing');
      expect(status.config).toHaveProperty('allowLocalMetrics');
      expect(status.config).toHaveProperty('dataRetentionDays');

      expect(status.dataStored).toHaveProperty('localMetrics');
      expect(status.dataStored).toHaveProperty('localAlerts');
      expect(status.dataStored).toHaveProperty('dailyCostEntries');

      expect(status.externalServices).toHaveProperty('opikEnabled');
      expect(status.externalServices).toHaveProperty('analyticsEnabled');
    });

    it('should reload privacy settings from storage', async () => {
      mockSettingsService.get.mockImplementation((key: string) => {
        if (key === 'debugTraces') return Promise.resolve(false);
        return Promise.resolve({});
      });

      await monitoringService.reloadPrivacySettings();

      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
    });
  });

  describe('Data Retention Policy', () => {
    beforeEach(async () => {
      await monitoringService.initialize();
    });

    it('should enforce data retention policy', async () => {
      // Create old test data by manipulating internal state
      const service = monitoringService as any;
      const oldTimestamp = Date.now() - 8 * 24 * 60 * 60 * 1000; // 8 days ago

      service.metrics.push({
        operationId: 'old-op',
        operation: 'duplicate_detection',
        startTime: oldTimestamp,
        endTime: oldTimestamp + 1000,
        success: true,
        metadata: { feature: 'test', version: '1.0.0' },
      });

      // Set retention to 7 days and trigger cleanup
      await monitoringService.updatePrivacySettings({
        dataRetentionDays: 7,
      });

      const stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(0);
    });

    it('should not clean up data when local metrics disabled', async () => {
      const service = monitoringService as any;
      const oldTimestamp = Date.now() - 8 * 24 * 60 * 60 * 1000;

      service.metrics.push({
        operationId: 'old-op',
        operation: 'duplicate_detection',
        startTime: oldTimestamp,
        endTime: oldTimestamp + 1000,
        success: true,
        metadata: { feature: 'test', version: '1.0.0' },
      });

      // Disable local metrics
      service.config.allowLocalMetrics = false;

      // Trigger retention cleanup
      service.enforceDataRetention();

      // Should not clean up when local metrics are disabled
      expect(service.metrics.length).toBe(1);
    });
  });

  describe('Privacy Compliance', () => {
    it('should initialize with privacy-first defaults', () => {
      const newService = new ContactCreationMonitoringService();
      const config = newService.getConfig();

      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
      expect(config.allowLocalMetrics).toBe(true);
      expect(config.respectPrivacySettings).toBe(true);
    });

    it('should respect privacy settings without settings service', async () => {
      const newService = new ContactCreationMonitoringService(
        mockOpikService as OpikService,
        mockPerformanceService as PerformanceMonitoringService,
        mockAnalyticsService as AnalyticsService
        // No settings service
      );

      await newService.initialize();

      const operationId = await newService.startOperation('test', {
        feature: 'test',
      });
      await newService.completeOperation(operationId, true, {});

      // Should not call external services without privacy consent
      expect(mockOpikService.createTrace).not.toHaveBeenCalled();
      expect(mockAnalyticsService.trackEvent).not.toHaveBeenCalled();
    });
  });
});
