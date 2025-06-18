import { Analytics, analytics, trackEvent, trackPage, trackError, trackClick, trackFeature } from '../../../../src/renderer/src/utils/analytics';

// Mock window.api
const mockWindowApi = {
  analyticsEnable: jest.fn(),
  analyticsDisable: jest.fn(),
  analyticsTrack: jest.fn(),
  analyticsIdentify: jest.fn(),
  analyticsPage: jest.fn(),
  analyticsTrackError: jest.fn(),
  analyticsGetStatus: jest.fn(),
  analyticsFlush: jest.fn()
};

// Mock document and window
Object.defineProperty(window, 'api', {
  value: mockWindowApi,
  writable: true
});

Object.defineProperty(window, 'location', {
  value: {
    pathname: '/contacts',
    href: 'http://localhost:3003/contacts'
  },
  writable: true
});

Object.defineProperty(document, 'referrer', {
  value: 'http://localhost:3003/dashboard',
  writable: true
});

Object.defineProperty(document, 'title', {
  value: 'Contacts - PersonalFlow',
  writable: true
});

// Mock console methods
const originalConsole = { ...console };
beforeAll(() => {
  console.debug = jest.fn();
  console.error = jest.fn();
});

afterAll(() => {
  Object.assign(console, originalConsole);
});

describe('Analytics class', () => {
  let analyticsInstance: Analytics;

  beforeEach(() => {
    jest.clearAllMocks();
    analyticsInstance = new Analytics();
  });

  describe('enable', () => {
    it('should enable analytics successfully', async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({
        success: true
      });
      mockWindowApi.analyticsTrack.mockResolvedValue();

      const result = await analyticsInstance.enable('test-api-key', 'https://app.posthog.com');

      expect(mockWindowApi.analyticsEnable).toHaveBeenCalledWith(
        'test-api-key',
        'https://app.posthog.com'
      );
      expect(result).toEqual({ success: true });
      expect(analyticsInstance.isEnabled).toBe(true);
      expect(mockWindowApi.analyticsTrack).toHaveBeenCalledWith('analytics_enabled', {});
    });

    it('should enable analytics without host parameter', async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({
        success: true
      });
      mockWindowApi.analyticsTrack.mockResolvedValue();

      const result = await analyticsInstance.enable('test-api-key');

      expect(mockWindowApi.analyticsEnable).toHaveBeenCalledWith(
        'test-api-key',
        undefined
      );
      expect(result).toEqual({ success: true });
    });

    it('should handle enable failures', async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({
        success: false,
        error: 'Invalid API key'
      });

      const result = await analyticsInstance.enable('invalid-key');

      expect(result).toEqual({
        success: false,
        error: 'Invalid API key'
      });
      expect(analyticsInstance.isEnabled).toBe(false);
    });

    it('should handle enable exceptions', async () => {
      const error = new Error('Network error');
      mockWindowApi.analyticsEnable.mockRejectedValue(error);

      const result = await analyticsInstance.enable('test-key');

      expect(result).toEqual({
        success: false,
        error: 'Network error'
      });
      expect(console.error).toHaveBeenCalledWith('Failed to enable analytics:', error);
    });
  });

  describe('disable', () => {
    beforeEach(async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({ success: true });
      mockWindowApi.analyticsTrack.mockResolvedValue();
      await analyticsInstance.enable('test-key');
    });

    it('should disable analytics successfully', async () => {
      mockWindowApi.analyticsDisable.mockResolvedValue({
        success: true
      });

      const result = await analyticsInstance.disable();

      expect(mockWindowApi.analyticsDisable).toHaveBeenCalled();
      expect(result).toEqual({ success: true });
      expect(analyticsInstance.isEnabled).toBe(false);
    });

    it('should handle disable failures', async () => {
      mockWindowApi.analyticsDisable.mockResolvedValue({
        success: false,
        error: 'Disable failed'
      });

      const result = await analyticsInstance.disable();

      expect(result).toEqual({
        success: false,
        error: 'Disable failed'
      });
    });

    it('should handle disable exceptions', async () => {
      const error = new Error('Network error');
      mockWindowApi.analyticsDisable.mockRejectedValue(error);

      const result = await analyticsInstance.disable();

      expect(result).toEqual({
        success: false,
        error: 'Network error'
      });
      expect(console.error).toHaveBeenCalledWith('Failed to disable analytics:', error);
    });
  });

  describe('track', () => {
    beforeEach(async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({ success: true });
      mockWindowApi.analyticsTrack.mockResolvedValue();
      await analyticsInstance.enable('test-key');
    });

    it('should track events with properties', async () => {
      mockWindowApi.analyticsTrack.mockResolvedValue();

      await analyticsInstance.track('button_click', { button: 'save' });

      expect(mockWindowApi.analyticsTrack).toHaveBeenCalledWith(
        'button_click',
        { button: 'save' }
      );
    });

    it('should track events without properties', async () => {
      mockWindowApi.analyticsTrack.mockResolvedValue();

      await analyticsInstance.track('page_load');

      expect(mockWindowApi.analyticsTrack).toHaveBeenCalledWith(
        'page_load',
        {}
      );
    });

    it('should not track when analytics is disabled', async () => {
      analyticsInstance.isEnabled = false;
      mockWindowApi.analyticsTrack.mockClear();

      await analyticsInstance.track('test_event');

      expect(mockWindowApi.analyticsTrack).not.toHaveBeenCalled();
    });

    it('should handle tracking exceptions gracefully', async () => {
      const error = new Error('Tracking failed');
      mockWindowApi.analyticsTrack.mockRejectedValue(error);

      await expect(
        analyticsInstance.track('test_event')
      ).resolves.not.toThrow();

      expect(console.debug).toHaveBeenCalledWith('Analytics track failed:', error);
    });
  });

  describe('page', () => {
    beforeEach(async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({ success: true });
      mockWindowApi.analyticsTrack.mockResolvedValue();
      mockWindowApi.analyticsPage.mockResolvedValue();
      await analyticsInstance.enable('test-key');
    });

    it('should track page views with properties', async () => {
      await analyticsInstance.page('dashboard', { section: 'overview' });

      expect(mockWindowApi.analyticsPage).toHaveBeenCalledWith(
        'dashboard',
        {
          section: 'overview',
          url: '/contacts',
          referrer: 'http://localhost:3003/dashboard',
          title: 'Contacts - PersonalFlow'
        }
      );
    });

    it('should track page views without properties', async () => {
      await analyticsInstance.page('contacts');

      expect(mockWindowApi.analyticsPage).toHaveBeenCalledWith(
        'contacts',
        {
          url: '/contacts',
          referrer: 'http://localhost:3003/dashboard',
          title: 'Contacts - PersonalFlow'
        }
      );
    });

    it('should handle page tracking exceptions gracefully', async () => {
      const error = new Error('Page tracking failed');
      mockWindowApi.analyticsPage.mockRejectedValue(error);

      await expect(
        analyticsInstance.page('dashboard')
      ).resolves.not.toThrow();

      expect(console.debug).toHaveBeenCalledWith('Analytics page failed:', error);
    });
  });

  describe('identify', () => {
    beforeEach(async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({ success: true });
      mockWindowApi.analyticsTrack.mockResolvedValue();
      mockWindowApi.analyticsIdentify.mockResolvedValue();
      await analyticsInstance.enable('test-key');
    });

    it('should identify users with properties', async () => {
      await analyticsInstance.identify('user-123', { role: 'admin' });

      expect(mockWindowApi.analyticsIdentify).toHaveBeenCalledWith(
        'user-123',
        { role: 'admin' }
      );
      expect(analyticsInstance.userId).toBe('user-123');
    });

    it('should identify without user ID', async () => {
      analyticsInstance.userId = 'existing-user';

      await analyticsInstance.identify(undefined, { role: 'user' });

      expect(mockWindowApi.analyticsIdentify).toHaveBeenCalledWith(
        undefined,
        { role: 'user' }
      );
      expect(analyticsInstance.userId).toBe('existing-user');
    });

    it('should handle identify exceptions gracefully', async () => {
      const error = new Error('Identify failed');
      mockWindowApi.analyticsIdentify.mockRejectedValue(error);

      await expect(
        analyticsInstance.identify('user-123')
      ).resolves.not.toThrow();

      expect(console.debug).toHaveBeenCalledWith('Analytics identify failed:', error);
    });
  });

  describe('trackError', () => {
    beforeEach(async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({ success: true });
      mockWindowApi.analyticsTrack.mockResolvedValue();
      mockWindowApi.analyticsTrackError.mockResolvedValue();
      await analyticsInstance.enable('test-key');
    });

    it('should track errors with full context', async () => {
      const error = new Error('Test error');
      error.stack = 'Error: Test error\n    at test.js:1:1';

      await analyticsInstance.trackError(
        error,
        { component: 'ContactList' },
        'ContactService',
        'loadContacts'
      );

      expect(mockWindowApi.analyticsTrackError).toHaveBeenCalledWith({
        error: {
          name: 'Error',
          message: 'Test error',
          stack: 'Error: Test error\n    at test.js:1:1'
        },
        context: { component: 'ContactList' },
        userId: analyticsInstance.userId,
        service: 'ContactService',
        action: 'loadContacts'
      });
    });

    it('should track errors with minimal data', async () => {
      const error = new Error('Simple error');

      await analyticsInstance.trackError(error);

      expect(mockWindowApi.analyticsTrackError).toHaveBeenCalledWith({
        error: {
          name: 'Error',
          message: 'Simple error',
          stack: undefined
        },
        context: undefined,
        userId: analyticsInstance.userId,
        service: undefined,
        action: undefined
      });
    });

    it('should handle trackError exceptions gracefully', async () => {
      const error = new Error('Original error');
      const trackingError = new Error('Tracking failed');
      mockWindowApi.analyticsTrackError.mockRejectedValue(trackingError);

      await expect(
        analyticsInstance.trackError(error)
      ).resolves.not.toThrow();

      expect(console.debug).toHaveBeenCalledWith('Analytics error tracking failed:', trackingError);
    });
  });

  describe('getStatus', () => {
    it('should get analytics status', async () => {
      const status = {
        enabled: true,
        userId: 'user-123',
        sessionId: 'session-456'
      };
      mockWindowApi.analyticsGetStatus.mockResolvedValue(status);

      const result = await analyticsInstance.getStatus();

      expect(mockWindowApi.analyticsGetStatus).toHaveBeenCalled();
      expect(result).toEqual(status);
    });

    it('should handle getStatus exceptions', async () => {
      const error = new Error('Status failed');
      mockWindowApi.analyticsGetStatus.mockRejectedValue(error);

      const result = await analyticsInstance.getStatus();

      expect(result).toEqual({
        enabled: false,
        userId: null,
        sessionId: null
      });
      expect(console.debug).toHaveBeenCalledWith('Analytics getStatus failed:', error);
    });
  });

  describe('flush', () => {
    beforeEach(async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({ success: true });
      mockWindowApi.analyticsTrack.mockResolvedValue();
      mockWindowApi.analyticsFlush.mockResolvedValue();
      await analyticsInstance.enable('test-key');
    });

    it('should flush analytics events', async () => {
      await analyticsInstance.flush();

      expect(mockWindowApi.analyticsFlush).toHaveBeenCalled();
    });

    it('should handle flush exceptions gracefully', async () => {
      const error = new Error('Flush failed');
      mockWindowApi.analyticsFlush.mockRejectedValue(error);

      await expect(
        analyticsInstance.flush()
      ).resolves.not.toThrow();

      expect(console.debug).toHaveBeenCalledWith('Analytics flush failed:', error);
    });
  });

  describe('trackClick', () => {
    beforeEach(async () => {
      mockWindowApi.analyticsEnable.mockResolvedValue({ success: true });
      mockWindowApi.analyticsTrack.mockResolvedValue();
      await analyticsInstance.enable('test-key');
    });

    it('should track click events with properties', async () => {
      await analyticsInstance.trackClick('button', { id: 'save-btn' });

      expect(mockWindowApi.analyticsTrack).toHaveBeenCalledWith(
        'click',
        {
          element: 'button',
          id: 'save-btn'
        }
      );
    });

    it('should track click events without properties', async () => {
      await analyticsInstance.trackClick('link');

      expect(mockWindowApi.analyticsTrack).toHaveBeenCalledWith(
        'click',
        {
          element: 'link'
        }
      );
    });
  });
});

describe('analytics utility exports', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should export a singleton analytics instance', () => {
    expect(analytics).toBeInstanceOf(Analytics);
  });

  it('should export trackEvent function', async () => {
    mockWindowApi.analyticsTrack.mockResolvedValue();
    
    await trackEvent('test_event', { prop: 'value' });

    expect(mockWindowApi.analyticsTrack).toHaveBeenCalledWith(
      'test_event',
      { prop: 'value' }
    );
  });

  it('should export trackPage function', async () => {
    mockWindowApi.analyticsPage.mockResolvedValue();
    
    await trackPage('dashboard', { section: 'overview' });

    expect(mockWindowApi.analyticsPage).toHaveBeenCalledWith(
      'dashboard',
      {
        section: 'overview',
        url: '/contacts',
        referrer: 'http://localhost:3003/dashboard',
        title: 'Contacts - PersonalFlow'
      }
    );
  });

  it('should export trackError function', async () => {
    mockWindowApi.analyticsTrackError.mockResolvedValue();
    const error = new Error('Test error');
    
    await trackError(error, { context: 'test' }, 'TestService', 'testAction');

    expect(mockWindowApi.analyticsTrackError).toHaveBeenCalledWith({
      error: {
        name: 'Error',
        message: 'Test error',
        stack: undefined
      },
      context: { context: 'test' },
      userId: analytics.userId,
      service: 'TestService',
      action: 'testAction'
    });
  });

  it('should export trackClick function', async () => {
    mockWindowApi.analyticsTrack.mockResolvedValue();
    
    await trackClick('button', { id: 'test-btn' });

    expect(mockWindowApi.analyticsTrack).toHaveBeenCalledWith(
      'click',
      {
        element: 'button',
        id: 'test-btn'
      }
    );
  });

  it('should export trackFeature function', async () => {
    mockWindowApi.analyticsTrack.mockResolvedValue();
    
    await trackFeature('export', { format: 'csv' });

    expect(mockWindowApi.analyticsTrack).toHaveBeenCalledWith(
      'feature_used',
      {
        feature: 'export',
        format: 'csv'
      }
    );
  });
});