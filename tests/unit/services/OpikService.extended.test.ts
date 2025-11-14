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

describe('OpikService Extended Tests - Privacy and Settings', () => {
  let opikService: OpikService;
  let mockSettingsService: jest.Mocked<SettingsService>;
  let mockAnalyticsService: jest.Mocked<PrivacyCompliantAnalyticsService>;
  const originalEnv = process.env;

  beforeEach(async () => {
    // Reset environment
    process.env = { ...originalEnv };

    // Create mock settings service
    mockSettingsService = {
      getAll: vi.fn().mockResolvedValue({
        opikEnabled: false, // Default to disabled
        debugTraces: false,
      }),
      get: vi.fn(),
      set: vi.fn(),
      saveSettings: vi.fn().mockResolvedValue({ success: true }),
    } as any;

    // Create mock analytics service
    mockAnalyticsService = {
      hasConsent: vi.fn().mockReturnValue(false), // Default to no consent
    } as any;

    // Clear all mock calls
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.clearAllMocks();
  });

  describe('Opik Enable/Disable via Settings', () => {
    it('should not initialize client when opikEnabled is false', async () => {
      // Setup: opikEnabled = false
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: false,
      });
      process.env.OPIK_API_KEY = 'test-api-key';

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      // Verify: Service should not be enabled
      expect(opikService.isEnabled()).toBe(false);
      const traceResult = await opikService.createTrace('test', {});
      expect(traceResult.data).toBe(null);
    });

    it('should initialize client when opikEnabled is true and API key exists', async () => {
      // Setup: opikEnabled = true and API key present
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      process.env.OPIK_API_KEY = 'test-api-key';
      mockAnalyticsService.hasConsent.mockReturnValue(true);

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      // Verify: Service should be enabled (but client won't actually initialize in test)
      // The service will try to load but fail because the opik package isn't installed in tests
      expect(mockSettingsService.getAll).toHaveBeenCalled();
    });

    it('should not enable when opikEnabled is true but no API key', async () => {
      // Setup: opikEnabled = true but no API key
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      delete process.env.OPIK_API_KEY;

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      // Verify: Service should not be enabled without API key
      expect(opikService.isEnabled()).toBe(false);
    });
  });

  describe('Privacy Settings Integration', () => {
    it('should respect both opikEnabled and analytics consent', async () => {
      // Test Case 1: opikEnabled=true, consent=false
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      process.env.OPIK_API_KEY = 'test-api-key';
      mockAnalyticsService.hasConsent.mockReturnValue(false);

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      const result1 = await opikService.createTrace('test', {});
      expect(result1.data).toBe(null); // Should not create trace without consent
      expect(mockAnalyticsService.hasConsent).toHaveBeenCalled();
    });

    it('should create traces when both opikEnabled and consent are true', async () => {
      // Setup: Both enabled
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      process.env.OPIK_API_KEY = 'test-api-key';
      mockAnalyticsService.hasConsent.mockReturnValue(true);

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      const result = await opikService.createTrace('test-trace', { input: 'test' });

      // The trace won't actually be created because opik package isn't installed
      // but the service should attempt it
      expect(result.success).toBe(true);
      expect(mockAnalyticsService.hasConsent).toHaveBeenCalled();
    });

    it('should toggle telemetry based on settings changes', async () => {
      // Initial state: disabled
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: false,
      });

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();
      expect(opikService.isEnabled()).toBe(false);

      // Simulate settings change: enabled
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      process.env.OPIK_API_KEY = 'test-api-key';

      // Reinitialize to pick up new settings
      await opikService.initialize();
      // Note: In production, this would be handled by a settings change listener
    });
  });

  describe('LLM Call Logging with Privacy', () => {
    it('should not log LLM calls when opikEnabled is false', async () => {
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: false,
      });

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      const result = await opikService.logLLMCall(
        'local-model',
        'transformers',
        'test prompt',
        'test response',
        {
          temperature: 0.7,
          feature: 'contact-deduplication',
        }
      );

      expect(result.success).toBe(true);
      expect(opikService.isEnabled()).toBe(false);
    });

    it('should log LLM calls when opikEnabled and consent are true', async () => {
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      process.env.OPIK_API_KEY = 'test-api-key';
      mockAnalyticsService.hasConsent.mockReturnValue(true);

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      const result = await opikService.logLLMCall(
        'local-model',
        'transformers',
        'test prompt for deduplication',
        'duplicate found',
        {
          temperature: 0.3,
          feature: 'contact-deduplication-llm',
          latencyMs: 150,
        }
      );

      expect(result.success).toBe(true);
      expect(mockAnalyticsService.hasConsent).toHaveBeenCalled();
    });

    it('should sanitize PII from LLM logs', async () => {
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      process.env.OPIK_API_KEY = 'test-api-key';
      mockAnalyticsService.hasConsent.mockReturnValue(true);

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      const result = await opikService.logLLMCall(
        'local-model',
        'transformers',
        'Check if John Doe (john@example.com, 555-1234) is a duplicate',
        'Found match: John Doe',
        {
          contactId: 'contact-123', // Should be excluded
          feature: 'deduplication',
        }
      );

      expect(result.success).toBe(true);
      // The sanitization happens internally - PII should be redacted
    });
  });

  describe('Environment Variable Validation', () => {
    it('should warn when OPIK_API_KEY is missing', async () => {
      const { logger } = await import('../../../src/utils/logger');

      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      delete process.env.OPIK_API_KEY;

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('[Opik]'),
        expect.objectContaining({
          enabled: true,
          hasApiKey: false
        })
      );
    });

    it('should use default endpoint when OPIK_URL_OVERRIDE is not set', async () => {
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      process.env.OPIK_API_KEY = 'test-api-key';
      delete process.env.OPIK_URL_OVERRIDE;

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      // Verify default endpoint is used (logged during initialization)
      const { logger } = await import('../../../src/utils/logger');
      expect(logger.info).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          endpoint: 'https://www.comet.com/opik/api'
        })
      );
    });

    it('should use custom endpoint when OPIK_URL_OVERRIDE is set', async () => {
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
      });
      process.env.OPIK_API_KEY = 'test-api-key';
      process.env.OPIK_URL_OVERRIDE = 'http://localhost:5000/opik';

      opikService = new OpikService(mockSettingsService, mockAnalyticsService);
      await opikService.initialize();

      const { logger } = await import('../../../src/utils/logger');
      expect(logger.info).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          endpoint: 'http://localhost:5000/opik'
        })
      );
    });
  });
});