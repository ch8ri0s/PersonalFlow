import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PrivacyCompliantAnalyticsService } from '../../../src/services/PrivacyCompliantAnalyticsService';
import SettingsService from '../../../src/services/SettingsService';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('Consent Date Persistence', () => {
  let analyticsService: PrivacyCompliantAnalyticsService;
  let mockSettingsService: jest.Mocked<SettingsService>;
  let mockStoredSettings: any;

  beforeEach(() => {
    // Create a mock settings storage
    mockStoredSettings = {};
    
    // Create mock settings service
    mockSettingsService = {
      get: vi.fn().mockImplementation((key: string, defaultValue: any) => {
        return mockStoredSettings[key] || defaultValue;
      }),
      set: vi.fn().mockImplementation((key: string, value: any) => {
        mockStoredSettings[key] = value;
        return Promise.resolve();
      }),
    } as any;

    // Clear all mocks
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Consent Date Lifecycle', () => {
    it('should save and load consent date when consent is given', async () => {
      // Create service and initialize it
      analyticsService = new PrivacyCompliantAnalyticsService(mockSettingsService);
      await (analyticsService as any).initializeService(); // Call protected method for testing
      
      // Simulate giving consent
      const consentTime = '2025-08-23T20:30:45.000Z';
      vi.spyOn(Date.prototype, 'toISOString').mockReturnValue(consentTime);
      
      const result = await analyticsService.requestConsent({
        analyticsEnabled: true,
        allowErrorReporting: true,
        allowUsageMetrics: false
      });

      expect(result).toBe(true);

      // Verify settings were saved with consent date (note: uses shareUsageData not shareUsageMetrics)
      expect(mockSettingsService.set).toHaveBeenCalledWith('analyticsSettings', {
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
        consentDate: consentTime
      });

      // Verify the stored settings
      expect(mockStoredSettings.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
        consentDate: consentTime
      });

      // Verify the analytics status returns the correct consent date
      const status = analyticsService.getAnalyticsStatus();
      expect(status.consentGiven).toBe(true);
      expect(status.consentDate).toBe(consentTime);
      expect(status.analyticsEnabled).toBe(true);
    });

    it('should preserve consent date when loading from storage', async () => {
      const originalConsentTime = '2025-08-23T20:30:45.000Z';
      
      // Pre-populate storage with existing consent
      mockStoredSettings.analyticsSettings = {
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
        consentDate: originalConsentTime
      };

      // Create a new service instance (simulates app restart)
      analyticsService = new PrivacyCompliantAnalyticsService(mockSettingsService);
      await (analyticsService as any).initializeService(); // Initialize to load settings

      // Check that the service loaded the correct consent date
      const status = analyticsService.getAnalyticsStatus();
      expect(status.consentGiven).toBe(true);
      expect(status.consentDate).toBe(originalConsentTime);
      expect(status.analyticsEnabled).toBe(true);
    });

    it('should update consent date when consent is re-given', async () => {
      const originalConsentTime = '2025-08-23T20:30:45.000Z';
      const newConsentTime = '2025-08-23T21:45:30.000Z';
      
      // Start with existing consent
      mockStoredSettings.analyticsSettings = {
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
        consentDate: originalConsentTime
      };

      analyticsService = new PrivacyCompliantAnalyticsService(mockSettingsService);
      await (analyticsService as any).initializeService();
      
      // Verify original consent date
      let status = analyticsService.getAnalyticsStatus();
      expect(status.consentDate).toBe(originalConsentTime);

      // Revoke consent
      await analyticsService.requestConsent({
        analyticsEnabled: false,
        allowErrorReporting: false,
        allowUsageMetrics: false
      });

      // Verify consent date is cleared
      status = analyticsService.getAnalyticsStatus();
      expect(status.consentGiven).toBe(false);
      expect(status.consentDate).toBe(null);

      // Give consent again with new timestamp
      vi.spyOn(Date.prototype, 'toISOString').mockReturnValue(newConsentTime);
      
      await analyticsService.requestConsent({
        analyticsEnabled: true,
        allowErrorReporting: true,
        allowUsageMetrics: false
      });

      // Verify new consent date is saved
      status = analyticsService.getAnalyticsStatus();
      expect(status.consentGiven).toBe(true);
      expect(status.consentDate).toBe(newConsentTime);

      // Verify it was persisted to storage
      expect(mockStoredSettings.analyticsSettings.consentDate).toBe(newConsentTime);
    });

    it('should clear consent date when consent is revoked', async () => {
      const originalConsentTime = '2025-08-23T20:30:45.000Z';
      
      // Start with consent given
      mockStoredSettings.analyticsSettings = {
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
        consentDate: originalConsentTime
      };

      analyticsService = new PrivacyCompliantAnalyticsService(mockSettingsService);
      await (analyticsService as any).initializeService();
      
      // Revoke consent
      const result = await analyticsService.revokeConsent();
      expect(result).toBe(true);

      // Verify consent date is cleared
      const status = analyticsService.getAnalyticsStatus();
      expect(status.consentGiven).toBe(false);
      expect(status.consentDate).toBe(null);
      expect(status.analyticsEnabled).toBe(false);

      // Verify it was persisted to storage
      expect(mockStoredSettings.analyticsSettings.consentDate).toBe(null);
    });

    it('should handle missing consent date in legacy settings', async () => {
      // Simulate legacy settings without consentDate
      mockStoredSettings.analyticsSettings = {
        enabled: true,
        shareErrorData: true,
        shareUsageData: false
        // No consentDate field
      };

      analyticsService = new PrivacyCompliantAnalyticsService(mockSettingsService);
      await (analyticsService as any).initializeService();
      
      // Should handle missing consent date gracefully
      const status = analyticsService.getAnalyticsStatus();
      expect(status.consentGiven).toBe(true);
      expect(status.consentDate).toBe(null); // Should be null for legacy settings
      expect(status.analyticsEnabled).toBe(true);
    });
  });

  describe('Settings Storage Format', () => {
    it('should store settings in the correct format', async () => {
      analyticsService = new PrivacyCompliantAnalyticsService(mockSettingsService);
      await (analyticsService as any).initializeService();
      
      const testConsentTime = '2025-08-23T20:30:45.000Z';
      vi.spyOn(Date.prototype, 'toISOString').mockReturnValue(testConsentTime);
      
      await analyticsService.requestConsent({
        analyticsEnabled: true,
        allowErrorReporting: true,
        allowUsageMetrics: false
      });

      // Verify the exact format stored in settings
      expect(mockStoredSettings.analyticsSettings).toEqual({
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
        consentDate: testConsentTime
      });

      // Verify the get call would return the correct format
      expect(mockSettingsService.get).toHaveBeenCalledWith('analyticsSettings', {});
      expect(mockSettingsService.set).toHaveBeenCalledWith('analyticsSettings', {
        enabled: true,
        shareErrorData: true,
        shareUsageData: false,
        consentDate: testConsentTime
      });
    });
  });
});