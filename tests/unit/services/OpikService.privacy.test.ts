import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OpikService } from '../../../src/services/observability/OpikService';
import { SettingsService } from '../../../src/types/services';
import { PrivacyCompliantAnalyticsService } from '../../../src/services/analytics/PrivacyCompliantAnalyticsService';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('OpikService Privacy Compliance', () => {
  let opikService: OpikService;
  let mockSettingsService: jest.Mocked<SettingsService>;
  let mockAnalyticsService: jest.Mocked<PrivacyCompliantAnalyticsService>;

  beforeEach(async () => {
    // Create mock settings service
    mockSettingsService = {
      getAll: vi.fn().mockResolvedValue({
        opikEnabled: true,
      }),
      get: vi.fn(),
      set: vi.fn(),
      saveSettings: vi.fn().mockResolvedValue({ success: true }),
    } as any;

    // Create mock analytics service
    mockAnalyticsService = {
      hasConsent: vi.fn(),
    } as any;

    // Clear all mock calls
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Consent Checking', () => {
    it('should not create traces when analytics consent is not given', async () => {
      // Setup: No consent given
      mockAnalyticsService.hasConsent.mockReturnValue(false);
      
      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      // Act: Try to create a trace
      const result = await opikService.createTrace(
        'test-trace',
        { prompt: 'test prompt' },
        { feature: 'testing' },
        ['test']
      );

      // Assert: Should succeed but return null (no trace created)
      expect(result.success).toBe(true);
      expect(result.data).toBe(null);
      expect(mockAnalyticsService.hasConsent).toHaveBeenCalled();
    });

    it('should not log LLM calls when analytics consent is not given', async () => {
      // Setup: No consent given
      mockAnalyticsService.hasConsent.mockReturnValue(false);
      
      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      // Act: Try to log an LLM call
      const result = await opikService.logLLMCall(
        'gpt-4',
        'openai',
        'test prompt',
        'test response',
        {
          temperature: 0.7,
          maxTokens: 100,
          inputTokens: 10,
          outputTokens: 20,
          totalTokens: 30,
          feature: 'contact-intelligence'
        }
      );

      // Assert: Should succeed but not perform any logging
      expect(result.success).toBe(true);
      expect(mockAnalyticsService.hasConsent).toHaveBeenCalled();
    });

    it('should check consent when creating traces with consent given', async () => {
      // Setup: Consent given
      mockAnalyticsService.hasConsent.mockReturnValue(true);
      
      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      // Act: Try to create a trace
      const result = await opikService.createTrace(
        'test-trace',
        { prompt: 'test prompt' },
        { feature: 'testing' },
        ['test']
      );

      // Assert: Should check consent (will return null since no real client)
      expect(result.success).toBe(true);
      expect(mockAnalyticsService.hasConsent).toHaveBeenCalled();
    });

    it('should check consent when logging LLM calls with consent given', async () => {
      // Setup: Consent given
      mockAnalyticsService.hasConsent.mockReturnValue(true);
      
      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      // Act: Try to log an LLM call
      const result = await opikService.logLLMCall(
        'gpt-4',
        'openai',
        'test prompt',
        'test response',
        {
          temperature: 0.7,
          maxTokens: 100,
          inputTokens: 10,
          outputTokens: 20,
          totalTokens: 30,
          feature: 'contact-intelligence'
        }
      );

      // Assert: Should check consent
      expect(result.success).toBe(true);
      expect(mockAnalyticsService.hasConsent).toHaveBeenCalled();
    });
  });

  describe('Service Disabled State', () => {
    it('should not create traces when service is disabled', async () => {
      // Setup: Service disabled
      mockSettingsService.getAll.mockResolvedValue({ opikEnabled: false });
      mockAnalyticsService.hasConsent.mockReturnValue(true);
      
      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      const result = await opikService.createTrace('test-trace', { prompt: 'test' });

      expect(result.success).toBe(true);
      expect(result.data).toBe(null);
    });

    it('should not log LLM calls when service is disabled', async () => {
      // Setup: Service disabled  
      mockSettingsService.getAll.mockResolvedValue({ opikEnabled: false });
      mockAnalyticsService.hasConsent.mockReturnValue(true);
      
      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      const result = await opikService.logLLMCall(
        'gpt-4', 
        'openai',
        'test prompt',
        'test response',
        { feature: 'testing' }
      );

      expect(result.success).toBe(true);
    });
  });

  describe('Missing Analytics Service', () => {
    it('should work when analytics service is not provided', async () => {
      // Setup: No analytics service provided
      opikService = new OpikService(mockSettingsService); // No analytics service
      
      await opikService.initialize();

      // Act: Should still work without consent checking (fallback behavior)
      const result = await opikService.createTrace('test-trace', { prompt: 'test' });

      // Assert: Should succeed (returns null since no client configured)
      expect(result.success).toBe(true);
      expect(result.data).toBe(null);
    });
  });

  describe('Configuration and Issuance Methods', () => {
    beforeEach(async () => {
      mockAnalyticsService.hasConsent.mockReturnValue(false);
      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();
    });

    it('should properly report enabled state', () => {
      // Service will be disabled since no Opik package is available
      expect(opikService.isEnabled()).toBe(false);
    });

    it('should return configuration', () => {
      const config = opikService.getConfiguration();
      expect(config).toHaveProperty('enabled');
      expect(config).toHaveProperty('projectName');
      expect(config).toHaveProperty('workspace');
    });

    it('should handle setEnabled calls', async () => {
      const result = await opikService.setEnabled(true);
      expect(result.success).toBe(true);
    });
  });
});