/**
 * Integration tests for Contact Creation Monitoring Privacy Features
 * Tests the full flow from UI settings to service behavior
 */
import { ContactCreationMonitoringService } from '../../../src/services/monitoring/ContactCreationMonitoringService';
import { OpikService } from '../../../src/services/OpikService';
import { AnalyticsService } from '../../../src/services/AnalyticsService';
import SettingsService from '../../../src/services/SettingsService';

describe('Contact Creation Monitoring Privacy Integration', () => {
  let monitoringService: ContactCreationMonitoringService;
  let opikService: OpikService;
  let analyticsService: AnalyticsService;
  let settingsService: SettingsService;

  beforeEach(async () => {
    // Initialize real services with test configuration
    settingsService = new SettingsService();
    await settingsService.initialize();

    // Mock external dependencies to avoid network calls
    opikService = {
      isEnabled: () => true,
      createTrace: jest.fn().mockResolvedValue('test-trace-id'),
      completeTrace: jest.fn().mockResolvedValue(undefined),
      logLLMCall: jest.fn().mockResolvedValue(undefined),
      setEnabled: jest.fn().mockResolvedValue({ success: true, data: false }),
      initialize: jest.fn().mockResolvedValue(undefined),
    } as any;

    analyticsService = {
      isEnabled: () => true,
      trackEvent: jest.fn().mockResolvedValue(undefined),
      setEnabled: jest.fn().mockResolvedValue({ success: true, data: false }),
      initialize: jest.fn().mockResolvedValue(undefined),
    } as any;

    monitoringService = new ContactCreationMonitoringService(
      opikService,
      undefined, // No performance service needed for these tests
      analyticsService,
      settingsService
    );
  });

  afterEach(async () => {
    await settingsService.clearAllSettings();
    jest.clearAllMocks();
  });

  describe('Privacy Settings Integration', () => {
    it('should initialize with privacy settings from storage', async () => {
      // Set privacy settings in storage
      await settingsService.saveSettings({
        analyticsSettings: { enabled: true },
        debugTraces: true,
        analyticsEnabled: true,
      });

      await monitoringService.initialize();

      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(true);
      expect(config.allowOpikTracing).toBe(true);
    });

    it('should respect disabled privacy settings from storage', async () => {
      // Set privacy settings to disabled
      await settingsService.saveSettings({
        analyticsSettings: { enabled: false },
        debugTraces: false,
        analyticsEnabled: false,
      });

      await monitoringService.initialize();

      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
    });

    it('should update privacy settings and propagate to services', async () => {
      await monitoringService.initialize();

      // Update privacy settings through the service
      await monitoringService.updatePrivacySettings({
        allowAnalyticsTracking: false,
        allowOpikTracing: false,
      });

      // Verify settings are applied
      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
    });

    it('should reload settings when privacy settings change externally', async () => {
      await monitoringService.initialize();

      // Change settings externally
      await settingsService.saveSettings({
        analyticsSettings: { enabled: false },
        debugTraces: false,
      });

      // Reload settings
      await monitoringService.reloadPrivacySettings();

      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
    });
  });

  describe('Privacy-Aware Monitoring Behavior', () => {
    beforeEach(async () => {
      await settingsService.saveSettings({
        analyticsSettings: { enabled: true },
        debugTraces: true,
      });
      await monitoringService.initialize();
    });

    it('should track operations with external services when privacy allows', async () => {
      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'integration-test',
          userId: 'test-user',
        }
      );

      await monitoringService.completeOperation(
        operationId,
        true,
        { confidence: 90 },
        undefined,
        {
          latencyMs: 1500,
          llmProvider: 'test-provider',
          llmModel: 'test-model',
          cost: 0.001,
        }
      );

      // Verify external services were called
      expect(opikService.createTrace).toHaveBeenCalled();
      expect(opikService.completeTrace).toHaveBeenCalled();
      expect(analyticsService.trackEvent).toHaveBeenCalledWith({
        event: 'contact_creation_operation_completed',
        distinctId: 'test-user',
        properties: expect.objectContaining({
          operation: 'duplicate_detection',
          success: true,
          latencyMs: 1500,
          feature: 'integration-test',
        }),
      });
    });

    it('should not track with external services when privacy is disabled', async () => {
      // Disable privacy settings
      await monitoringService.updatePrivacySettings({
        allowAnalyticsTracking: false,
        allowOpikTracing: false,
      });

      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'integration-test',
          userId: 'test-user',
        }
      );

      await monitoringService.completeOperation(operationId, true, {
        confidence: 90,
      });

      // Verify external services were NOT called
      expect(opikService.createTrace).not.toHaveBeenCalled();
      expect(opikService.completeTrace).not.toHaveBeenCalled();
      expect(analyticsService.trackEvent).not.toHaveBeenCalled();
    });

    it('should still collect local metrics when external services are disabled', async () => {
      await monitoringService.updatePrivacySettings({
        allowAnalyticsTracking: false,
        allowOpikTracing: false,
        allowLocalMetrics: true,
      });

      const operationId = await monitoringService.startOperation(
        'duplicate_detection',
        {
          feature: 'integration-test',
        }
      );

      await monitoringService.completeOperation(operationId, true, {
        confidence: 90,
      });

      // Verify local metrics are still collected
      const stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(1);
      expect(stats.duplicate_detection?.count).toBe(1);
    });
  });

  describe('Data Deletion Integration', () => {
    beforeEach(async () => {
      await settingsService.saveSettings({
        analyticsSettings: { enabled: true },
        debugTraces: true,
      });
      await monitoringService.initialize();

      // Create test data
      for (let i = 0; i < 5; i++) {
        const operationId = await monitoringService.startOperation(
          'duplicate_detection',
          {
            feature: 'test',
            userId: `user-${i}`,
          }
        );
        await monitoringService.completeOperation(operationId, true, {});
      }
    });

    it('should delete all local monitoring data on request', async () => {
      // Verify we have data
      let stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(5);

      // Delete all local data
      const result = await monitoringService.deleteAllLocalData();

      expect(result.metricsDeleted).toBe(5);
      expect(result.alertsDeleted).toBeGreaterThanOrEqual(0);

      // Verify data is deleted
      stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(0);
    });

    it('should attempt external data deletion', async () => {
      const result = await monitoringService.deleteExternalTrackingData();

      expect(result.opikDeletionAttempted).toBe(true);
      expect(result.analyticsDeletionAttempted).toBe(true);
      expect(opikService.setEnabled).toHaveBeenCalledWith(false);
      expect(analyticsService.setEnabled).toHaveBeenCalledWith(false);
    });

    it('should automatically delete local data when local metrics are disabled', async () => {
      // Verify we have data
      let stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(5);

      // Disable local metrics
      await monitoringService.updatePrivacySettings({
        allowLocalMetrics: false,
      });

      // Verify data is automatically deleted
      stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(0);
    });
  });

  describe('Privacy Status Reporting', () => {
    beforeEach(async () => {
      await monitoringService.initialize();
    });

    it('should provide comprehensive privacy status', () => {
      const status = monitoringService.getPrivacyStatus();

      expect(status.config).toHaveProperty('allowAnalyticsTracking');
      expect(status.config).toHaveProperty('allowOpikTracing');
      expect(status.config).toHaveProperty('allowLocalMetrics');
      expect(status.config).toHaveProperty('dataRetentionDays');

      expect(status.dataStored).toHaveProperty('localMetrics');
      expect(status.dataStored).toHaveProperty('localAlerts');
      expect(status.dataStored).toHaveProperty('dailyCostEntries');
      expect(status.dataStored).toHaveProperty('oldestMetricDate');
      expect(status.dataStored).toHaveProperty('newestMetricDate');

      expect(status.externalServices).toHaveProperty('opikEnabled');
      expect(status.externalServices).toHaveProperty('analyticsEnabled');
    });

    it('should update data storage information in real-time', async () => {
      let status = monitoringService.getPrivacyStatus();
      expect(status.dataStored.localMetrics).toBe(0);

      // Add some data
      const operationId = await monitoringService.startOperation('test', {
        feature: 'test',
      });
      await monitoringService.completeOperation(operationId, true, {});

      status = monitoringService.getPrivacyStatus();
      expect(status.dataStored.localMetrics).toBe(1);
      expect(status.dataStored.oldestMetricDate).toBeTruthy();
      expect(status.dataStored.newestMetricDate).toBeTruthy();
    });
  });

  describe('Data Retention Policy Integration', () => {
    beforeEach(async () => {
      await monitoringService.initialize();
    });

    it('should enforce data retention policy on settings update', async () => {
      // Create some test data and manipulate timestamps
      const service = monitoringService as any;
      const oldTimestamp = Date.now() - 10 * 24 * 60 * 60 * 1000; // 10 days ago
      const recentTimestamp = Date.now() - 2 * 24 * 60 * 60 * 1000; // 2 days ago

      service.metrics.push(
        {
          operationId: 'old-op',
          operation: 'duplicate_detection',
          startTime: oldTimestamp,
          endTime: oldTimestamp + 1000,
          success: true,
          metadata: { feature: 'test', version: '1.0.0' },
        },
        {
          operationId: 'recent-op',
          operation: 'duplicate_detection',
          startTime: recentTimestamp,
          endTime: recentTimestamp + 1000,
          success: true,
          metadata: { feature: 'test', version: '1.0.0' },
        }
      );

      // Set retention to 7 days
      await monitoringService.updatePrivacySettings({
        dataRetentionDays: 7,
      });

      // Only recent data should remain
      const stats = monitoringService.getAggregatedStats();
      expect(stats.overall.totalOperations).toBe(1);
    });

    it('should respect data retention across service restarts', async () => {
      // Set short retention period
      await monitoringService.updatePrivacySettings({
        dataRetentionDays: 1,
      });

      const config = monitoringService.getConfig();
      expect(config.dataRetentionDays).toBe(1);

      // Create new service instance (simulating restart)
      const newService = new ContactCreationMonitoringService(
        opikService,
        undefined,
        analyticsService,
        settingsService
      );

      await newService.initialize();

      const newConfig = newService.getConfig();
      expect(newConfig.dataRetentionDays).toBe(1);
    });
  });

  describe('Privacy Compliance Validation', () => {
    it('should default to privacy-safe settings', () => {
      const newService = new ContactCreationMonitoringService();
      const config = newService.getConfig();

      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
      expect(config.allowLocalMetrics).toBe(true);
      expect(config.respectPrivacySettings).toBe(true);
    });

    it('should never send data externally without explicit consent', async () => {
      // Initialize without privacy consent
      await settingsService.saveSettings({
        analyticsSettings: { enabled: false },
        debugTraces: false,
        analyticsEnabled: false,
      });

      await monitoringService.initialize();

      const operationId = await monitoringService.startOperation('test', {
        feature: 'compliance-test',
        userId: 'test-user',
      });

      await monitoringService.completeOperation(operationId, true, {});

      // Verify no external calls were made
      expect(opikService.createTrace).not.toHaveBeenCalled();
      expect(analyticsService.trackEvent).not.toHaveBeenCalled();
    });

    it('should handle missing privacy settings gracefully', async () => {
      // Initialize with completely empty settings
      await settingsService.clearAllSettings();
      await monitoringService.initialize();

      const config = monitoringService.getConfig();
      expect(config.allowAnalyticsTracking).toBe(false);
      expect(config.allowOpikTracing).toBe(false);
    });
  });
});
