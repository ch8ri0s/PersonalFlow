import { AnalyticsService } from '../../../src/services/AnalyticsService';
import { SettingsService } from '../../../src/services/SettingsService';
import { PostHog } from 'posthog-node';
import { logger } from '../../../src/utils/logger';

// Mock dependencies
jest.mock('posthog-node');
jest.mock('../../../src/utils/logger');
jest.mock('keytar');

// Mock SettingsService
const mockSettingsService = {
  get: jest.fn(),
  set: jest.fn(),
  initialize: jest.fn(),
  shutdown: jest.fn()
} as jest.Mocked<SettingsService>;

// Mock PostHog
const mockPostHog = {
  capture: jest.fn(),
  identify: jest.fn(),
  flush: jest.fn(),
  shutdown: jest.fn()
};

(PostHog as jest.MockedClass<typeof PostHog>).mockImplementation(() => mockPostHog as any);

describe('AnalyticsService', () => {
  let analyticsService: AnalyticsService;

  beforeEach(() => {
    jest.clearAllMocks();
    analyticsService = new AnalyticsService(mockSettingsService);
    
    // Mock keytar
    jest.doMock('keytar', () => ({
      getPassword: jest.fn(),
      setPassword: jest.fn(),
      deletePassword: jest.fn()
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('initialize', () => {
    it('should initialize successfully without analytics enabled', async () => {
      mockSettingsService.get.mockResolvedValue(false);

      const result = await analyticsService.initialize();

      expect(result.success).toBe(true);
      expect(mockSettingsService.get).toHaveBeenCalledWith('analyticsEnabled');
      expect(logger.info).toHaveBeenCalledWith('Analytics service initialized (disabled)');
    });

    it('should initialize with analytics enabled if settings allow', async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId

      const result = await analyticsService.initialize();

      expect(result.success).toBe(true);
      expect(PostHog).toHaveBeenCalledWith(
        'test-api-key',
        expect.objectContaining({
          host: 'https://app.posthog.com'
        })
      );
    });

    it('should handle initialization errors gracefully', async () => {
      mockSettingsService.get.mockRejectedValue(new Error('Settings error'));

      const result = await analyticsService.initialize();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Settings error');
    });
  });

  describe('enableAnalytics', () => {
    beforeEach(async () => {
      mockSettingsService.get.mockResolvedValue(false);
      await analyticsService.initialize();
    });

    it('should enable analytics with provided API key', async () => {
      const apiKey = 'test-api-key';
      const host = 'https://app.posthog.com';

      mockSettingsService.set.mockResolvedValue();

      const result = await analyticsService.enableAnalytics(apiKey, host);

      expect(result.success).toBe(true);
      expect(mockSettingsService.set).toHaveBeenCalledWith('analyticsEnabled', true);
      expect(mockSettingsService.set).toHaveBeenCalledWith('posthogApiKey', apiKey);
      expect(mockSettingsService.set).toHaveBeenCalledWith('posthogHost', host);
      expect(PostHog).toHaveBeenCalledWith(
        apiKey,
        expect.objectContaining({
          host: host
        })
      );
    });

    it('should use default host if not provided', async () => {
      const apiKey = 'test-api-key';

      mockSettingsService.set.mockResolvedValue();

      const result = await analyticsService.enableAnalytics(apiKey);

      expect(result.success).toBe(true);
      expect(mockSettingsService.set).toHaveBeenCalledWith('posthogHost', 'https://app.posthog.com');
    });

    it('should handle enable errors', async () => {
      mockSettingsService.set.mockRejectedValue(new Error('Settings save error'));

      const result = await analyticsService.enableAnalytics('test-key');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Settings save error');
    });

    it('should track analytics_enabled event after enabling', async () => {
      mockSettingsService.set.mockResolvedValue();

      await analyticsService.enableAnalytics('test-key');

      expect(mockPostHog.capture).toHaveBeenCalledWith(
        expect.objectContaining({
          distinctId: expect.any(String),
          event: 'analytics_enabled'
        })
      );
    });
  });

  describe('disableAnalytics', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();
    });

    it('should disable analytics and shutdown PostHog', async () => {
      mockSettingsService.set.mockResolvedValue();

      const result = await analyticsService.disableAnalytics();

      expect(result.success).toBe(true);
      expect(mockSettingsService.set).toHaveBeenCalledWith('analyticsEnabled', false);
      expect(mockPostHog.shutdown).toHaveBeenCalled();
    });

    it('should track analytics_disabled event before disabling', async () => {
      mockSettingsService.set.mockResolvedValue();

      await analyticsService.disableAnalytics();

      expect(mockPostHog.capture).toHaveBeenCalledWith(
        expect.objectContaining({
          distinctId: expect.any(String),
          event: 'analytics_disabled'
        })
      );
    });
  });

  describe('track', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();
    });

    it('should track events when analytics is enabled', async () => {
      await analyticsService.track('test_event', { property: 'value' });

      expect(mockPostHog.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'test_event',
        properties: expect.objectContaining({
          property: 'value',
          $lib: 'PersonalFlow',
          $lib_version: expect.any(String)
        })
      });
    });

    it('should not track events when analytics is disabled', async () => {
      await analyticsService.disableAnalytics();
      mockPostHog.capture.mockClear();

      await analyticsService.track('test_event');

      expect(mockPostHog.capture).not.toHaveBeenCalled();
    });

    it('should handle tracking errors gracefully', async () => {
      // Reset previous mocks
      jest.clearAllMocks();
      
      // Setup analytics service with working credentials
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();
      
      // Now mock the error
      mockPostHog.capture.mockRejectedValue(new Error('PostHog error'));

      // Should not throw - wrap in try/catch to ensure error is handled
      try {
        await analyticsService.track('test_event');
      } catch (error) {
        // The service should handle errors gracefully, so this shouldn't happen
        throw new Error(`Service should handle errors gracefully but threw: ${error}`);
      }
      expect(logger.warn).toHaveBeenCalledWith(
        'Failed to track analytics event:',
        expect.objectContaining({
          event: 'test_event'
        })
      );
    });
  });

  describe('page', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();
    });

    it('should track page view events', async () => {
      await analyticsService.page('dashboard', { section: 'overview' });

      expect(mockPostHog.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'dashboard',
          section: 'overview',
          $lib: 'PersonalFlow'
        })
      });
    });

    it('should track page views without additional properties', async () => {
      await analyticsService.page('contacts');

      expect(mockPostHog.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'contacts'
        })
      });
    });
  });

  describe('identify', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();
    });

    it('should identify users with properties', async () => {
      await analyticsService.identify('new-user-id', { role: 'admin' });

      expect(mockPostHog.identify).toHaveBeenCalledWith({
        distinctId: 'new-user-id',
        properties: expect.objectContaining({
          role: 'admin'
        })
      });
    });

    it('should identify with existing user ID if none provided', async () => {
      await analyticsService.identify(undefined, { role: 'user' });

      expect(mockPostHog.identify).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        properties: expect.objectContaining({
          role: 'user'
        })
      });
    });
  });

  describe('trackError', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();
    });

    it('should track error events with proper categorization', async () => {
      const error = new Error('Test error');
      const errorData = {
        error,
        context: { component: 'ContactList' },
        service: 'ContactService',
        action: 'loadContacts'
      };

      await analyticsService.trackError(errorData);

      expect(mockPostHog.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'error_occurred',
        properties: expect.objectContaining({
          error_name: 'Error',
          error_message: 'Test error',
          service: 'ContactService',
          action: 'loadContacts',
          context: { component: 'ContactList' },
          severity: 'low'
        })
      });
    });

    it('should categorize database errors as critical', async () => {
      const error = new Error('Database connection failed');
      await analyticsService.trackError({ error });

      expect(mockPostHog.capture).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({
            severity: 'critical'
          })
        })
      );
    });

    it('should categorize auth errors as high severity', async () => {
      const error = new Error('Authentication failed');
      await analyticsService.trackError({ error });

      expect(mockPostHog.capture).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.objectContaining({
            severity: 'high'
          })
        })
      );
    });
  });

  describe('getStatus', () => {
    it('should return status when analytics is disabled', async () => {
      mockSettingsService.get.mockResolvedValue(false);
      await analyticsService.initialize();

      const status = analyticsService.getStatus();

      expect(status).toEqual({
        enabled: false,
        userId: expect.any(String),
        sessionId: expect.any(String)
      });
    });

    it('should return status when analytics is enabled', async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();

      const status = analyticsService.getStatus();

      expect(status).toEqual({
        enabled: true,
        userId: expect.any(String),
        sessionId: expect.any(String)
      });
    });
  });

  describe('flush', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();
    });

    it('should flush pending events', async () => {
      await analyticsService.flush();

      expect(mockPostHog.flush).toHaveBeenCalled();
    });

    it('should handle flush errors gracefully', async () => {
      mockPostHog.flush.mockRejectedValue(new Error('Flush error'));

      await expect(analyticsService.flush()).resolves.not.toThrow();
      expect(logger.warn).toHaveBeenCalledWith(
        'Failed to flush analytics events:',
        expect.objectContaining({
          error: 'Flush error'
        })
      );
    });
  });

  describe('shutdown', () => {
    it('should shutdown PostHog instance', async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId
      
      await analyticsService.initialize();

      const result = await analyticsService.shutdown();

      expect(result.success).toBe(true);
      expect(mockPostHog.shutdown).toHaveBeenCalled();
    });

    it('should handle shutdown when PostHog is not initialized', async () => {
      const result = await analyticsService.shutdown();

      expect(result.success).toBe(true);
    });
  });
});