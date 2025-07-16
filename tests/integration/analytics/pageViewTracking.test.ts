// Mock PostHog module first
jest.mock('posthog-node', () => {
  return {
    PostHog: jest.fn()
  };
});

// Mock keytar
jest.mock('keytar', () => ({
  getPassword: jest.fn(),
  setPassword: jest.fn(),
  deletePassword: jest.fn()
}));

import { AnalyticsService } from '../../../src/services/AnalyticsService';
import { SettingsService } from '../../../src/services/SettingsService';
import { PostHog } from 'posthog-node';

// This integration test verifies that page view events are properly sent to PostHog
describe('Page View Tracking Integration', () => {
  let analyticsService: AnalyticsService;
  let mockSettingsService: jest.Mocked<SettingsService>;
  let mockPostHog: jest.Mocked<PostHog>;

  beforeEach(async () => {
    // Mock SettingsService
    mockSettingsService = {
      get: jest.fn(),
      set: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as any;

    // Mock PostHog with proper types
    mockPostHog = {
      capture: jest.fn().mockResolvedValue({}),
      identify: jest.fn().mockResolvedValue({}),
      flush: jest.fn().mockResolvedValue({}),
      shutdown: jest.fn().mockResolvedValue({})
    } as any;

    // Mock PostHog constructor
    (PostHog as jest.MockedClass<typeof PostHog>).mockImplementation(() => mockPostHog);

    // Setup analytics service with mocked dependencies
    analyticsService = new AnalyticsService(mockSettingsService);
    
    // Configure service as enabled with PostHog
    mockSettingsService.get
      .mockResolvedValueOnce(true) // analyticsEnabled
      .mockResolvedValueOnce('test-api-key') // posthogApiKey
      .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
      .mockResolvedValueOnce('test-user-id'); // analyticsUserId

    await analyticsService.initialize();
  });

  afterEach(async () => {
    if (analyticsService && typeof analyticsService.shutdown === 'function') {
      await analyticsService.shutdown();
    }
    jest.clearAllMocks();
  });

  describe('page view tracking', () => {
    it('should send page view events with correct structure', async () => {
      // Act: Track a page view
      await analyticsService.page('dashboard', {
        section: 'overview',
        url: '/dashboard',
        referrer: '/',
        title: 'Dashboard - PersonalFlow'
      });

      // Assert: Verify PostHog received the correct event
      expect(mockPostHog.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'dashboard',
          section: 'overview',
          url: '/dashboard',
          referrer: '/',
          title: 'Dashboard - PersonalFlow',
          $lib: 'PersonalFlow',
          $lib_version: expect.any(String),
          session_id: expect.any(String),
          timestamp: expect.any(String)
        })
      });
    });

    it('should track multiple page views in sequence', async () => {
      // Act: Track multiple page views
      await analyticsService.page('dashboard');
      await analyticsService.page('contacts', { filter: 'active' });
      await analyticsService.page('organizations');

      // Assert: Verify all page views were tracked
      expect(mockPostHog.capture).toHaveBeenCalledTimes(3);
      
      // Verify first page view
      expect(mockPostHog.capture).toHaveBeenNthCalledWith(1, {
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'dashboard'
        })
      });

      // Verify second page view with properties
      expect(mockPostHog.capture).toHaveBeenNthCalledWith(2, {
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'contacts',
          filter: 'active'
        })
      });

      // Verify third page view
      expect(mockPostHog.capture).toHaveBeenNthCalledWith(3, {
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'organizations'
        })
      });
    });

    it('should include session consistency across page views', async () => {
      // Act: Track multiple page views
      await analyticsService.page('page1');
      await analyticsService.page('page2');

      // Assert: Verify session ID is consistent
      const calls = mockPostHog.capture.mock.calls;
      const sessionId1 = calls[0][0].properties.session_id;
      const sessionId2 = calls[1][0].properties.session_id;

      expect(sessionId1).toBe(sessionId2);
      expect(sessionId1).toBeTruthy();
    });

    it('should handle page view tracking when analytics is disabled', async () => {
      // Arrange: Disable analytics
      await analyticsService.disableAnalytics();
      mockPostHog.capture.mockClear();

      // Act: Try to track a page view
      await analyticsService.page('dashboard');

      // Assert: No tracking should occur
      expect(mockPostHog.capture).not.toHaveBeenCalled();
    });

    it('should gracefully handle PostHog errors during page tracking', async () => {
      // Arrange: Reset and setup fresh analytics service
      jest.clearAllMocks();
      
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsEnabled  
        .mockResolvedValueOnce('test-api-key') // posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // posthogHost
        .mockResolvedValueOnce('test-user-id'); // analyticsUserId

      await analyticsService.initialize();
      
      // Make PostHog throw an error
      mockPostHog.capture.mockRejectedValue(new Error('PostHog API error'));

      // Act & Assert: Should not throw
      await expect(
        analyticsService.page('dashboard')
      ).resolves.not.toThrow();
    });

    it('should include standard metadata in page view events', async () => {
      // Act: Track a page view
      await analyticsService.page('settings');

      // Assert: Verify standard metadata is included
      expect(mockPostHog.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'settings',
          $lib: 'PersonalFlow',
          $lib_version: expect.stringMatching(/^\d+\.\d+\.\d+/),
          session_id: expect.stringMatching(/^[0-9a-f-]{36}$/), // UUID format
          timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/) // ISO format
        })
      });
    });

    it('should track page views with empty properties gracefully', async () => {
      // Act: Track page view without properties
      await analyticsService.page('empty-page');

      // Assert: Should still include standard properties
      expect(mockPostHog.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'empty-page',
          $lib: 'PersonalFlow'
        })
      });
    });

    it('should track page views with complex property structures', async () => {
      // Arrange: Complex properties
      const complexProperties = {
        url: '/contacts/123/edit',
        referrer: '/contacts',
        title: 'Edit Contact - John Doe',
        metadata: {
          contactId: '123',
          editMode: true,
          permissions: ['read', 'write']
        },
        performance: {
          loadTime: 250,
          renderTime: 50
        }
      };

      // Act: Track page view with complex properties
      await analyticsService.page('contact-edit', complexProperties);

      // Assert: All properties should be preserved
      expect(mockPostHog.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'page_view',
        properties: expect.objectContaining({
          page_name: 'contact-edit',
          url: '/contacts/123/edit',
          referrer: '/contacts',
          title: 'Edit Contact - John Doe',
          metadata: {
            contactId: '123',
            editMode: true,
            permissions: ['read', 'write']
          },
          performance: {
            loadTime: 250,
            renderTime: 50
          }
        })
      });
    });
  });

  describe('page view event flow', () => {
    it('should demonstrate complete page tracking flow', async () => {
      // This test simulates a typical user journey through the app
      
      // 1. User loads dashboard
      await analyticsService.page('dashboard', {
        url: '/',
        referrer: '',
        title: 'Dashboard - PersonalFlow'
      });

      // 2. User navigates to contacts
      await analyticsService.page('contacts', {
        url: '/contacts',
        referrer: '/',
        title: 'Contacts - PersonalFlow'
      });

      // 3. User views a specific contact
      await analyticsService.page('contact-detail', {
        url: '/contacts/123',
        referrer: '/contacts',
        title: 'John Doe - PersonalFlow',
        contactId: '123'
      });

      // 4. User goes to settings
      await analyticsService.page('settings', {
        url: '/settings',
        referrer: '/contacts/123',
        title: 'Settings - PersonalFlow',
        tab: 'general'
      });

      // Verify the complete journey was tracked
      expect(mockPostHog.capture).toHaveBeenCalledTimes(4);
      
      // Verify navigation flow
      const calls = mockPostHog.capture.mock.calls;
      expect(calls[0][0].properties.page_name).toBe('dashboard');
      expect(calls[1][0].properties.page_name).toBe('contacts');
      expect(calls[2][0].properties.page_name).toBe('contact-detail');
      expect(calls[3][0].properties.page_name).toBe('settings');

      // Verify referrer chain
      expect(calls[1][0].properties.referrer).toBe('/');
      expect(calls[2][0].properties.referrer).toBe('/contacts');
      expect(calls[3][0].properties.referrer).toBe('/contacts/123');
    });
  });
});