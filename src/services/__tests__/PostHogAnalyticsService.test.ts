import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals'
import type { PostHog } from 'posthog-node'
import { PostHogAnalyticsService } from '../PostHogAnalyticsService'
import { SettingsService } from '../SettingsService'
import { ServiceResult } from '../../types/services'

// Mock PostHog
jest.mock('posthog-node')

describe('PostHogAnalyticsService', () => {
  let service: PostHogAnalyticsService
  let mockSettingsService: jest.Mocked<SettingsService>
  let mockPostHogClient: jest.Mocked<PostHog>

  beforeEach(() => {
    // Create mock services
    mockSettingsService = {
      get: jest.fn(),
      set: jest.fn(),
      getAll: jest.fn(),
      resetSettings: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as any

    // Create mock PostHog client
    mockPostHogClient = {
      identify: jest.fn(),
      capture: jest.fn(),
      alias: jest.fn(),
      groupIdentify: jest.fn(),
      shutdown: jest.fn(),
      flush: jest.fn()
    } as any

    // Mock PostHog constructor
    const PostHogMock = jest.requireMock('posthog-node').PostHog
    PostHogMock.mockImplementation(() => mockPostHogClient)

    service = new PostHogAnalyticsService(mockSettingsService)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('initialization', () => {
    it('should initialize successfully when analytics is enabled', async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsSettings.enabled
        .mockResolvedValueOnce('test-api-key') // analyticsSettings.posthogApiKey
        .mockResolvedValueOnce('https://app.posthog.com') // analyticsSettings.posthogHost

      const result = await service.initializeWithResult()

      expect(result.success).toBe(true)
      expect(mockSettingsService.get).toHaveBeenCalledWith('analyticsSettings.enabled', false)
      expect(mockSettingsService.get).toHaveBeenCalledWith('analyticsSettings.posthogApiKey', null)
      expect(mockSettingsService.get).toHaveBeenCalledWith('analyticsSettings.posthogHost', 'https://app.posthog.com')
    })

    it('should not initialize when analytics is disabled', async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(false) // analyticsSettings.enabled

      const result = await service.initializeWithResult()

      expect(result.success).toBe(true)
      expect(mockSettingsService.get).toHaveBeenCalledTimes(1)
      expect(mockSettingsService.get).toHaveBeenCalledWith('analyticsSettings.enabled', false)
    })

    it('should handle missing API key gracefully', async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true) // analyticsSettings.enabled
        .mockResolvedValueOnce(null) // analyticsSettings.posthogApiKey

      const result = await service.initializeWithResult()

      expect(result.success).toBe(false)
      expect(result.error).toBe('Failed to initialize PostHog: PostHog API key not configured')
    })

    it('should handle initialization errors', async () => {
      mockSettingsService.get
        .mockRejectedValueOnce(new Error('Settings error'))

      const result = await service.initializeWithResult()

      expect(result.success).toBe(false)
      expect(result.error).toContain('Failed to initialize PostHog')
    })
  })

  describe('event tracking', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce('test-api-key')
        .mockResolvedValueOnce('https://app.posthog.com')
      
      await service.initializeWithResult()
    })

    it('should track events successfully', async () => {
      const result = await service.trackEvent('test-event', { property: 'value' })

      expect(result.success).toBe(true)
      expect(mockPostHogClient.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: 'test-event',
        properties: { property: 'value' }
      })
    })

    it('should not track events when analytics is disabled', async () => {
      // Reinitialize with analytics disabled
      service = new PostHogAnalyticsService(mockSettingsService)
      mockSettingsService.get
        .mockResolvedValueOnce(false)
      
      await service.initializeWithResult()

      const result = await service.trackEvent('test-event', { property: 'value' })

      expect(result.success).toBe(true)
      expect(mockPostHogClient.capture).not.toHaveBeenCalled()
    })

    it('should handle tracking errors gracefully', async () => {
      mockPostHogClient.capture.mockImplementationOnce(() => {
        throw new Error('Tracking error')
      })

      const result = await service.trackEvent('test-event', { property: 'value' })

      expect(result.success).toBe(false)
      expect(result.error).toContain('Failed to track event')
    })
  })

  describe('user identification', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce('test-api-key')
        .mockResolvedValueOnce('https://app.posthog.com')
      
      await service.initializeWithResult()
    })

    it('should identify users successfully', async () => {
      const result = await service.identifyUser('user123', {
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(result.success).toBe(true)
      expect(mockPostHogClient.identify).toHaveBeenCalledWith({
        distinctId: 'user123',
        properties: {
          email: 'test@example.com',
          name: 'Test User'
        }
      })
    })

    it('should handle identification errors gracefully', async () => {
      mockPostHogClient.identify.mockImplementationOnce(() => {
        throw new Error('Identification error')
      })

      const result = await service.identifyUser('user123', {})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Failed to identify user')
    })
  })

  describe('organization tracking', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce('test-api-key')
        .mockResolvedValueOnce('https://app.posthog.com')
      
      await service.initializeWithResult()
    })

    it('should set organization context successfully', async () => {
      const result = await service.setOrganizationContext('org123', {
        name: 'Test Organization',
        plan: 'enterprise'
      })

      expect(result.success).toBe(true)
      expect(mockPostHogClient.groupIdentify).toHaveBeenCalledWith({
        groupType: 'organization',
        groupKey: 'org123',
        properties: {
          name: 'Test Organization',
          plan: 'enterprise'
        }
      })
    })

    it('should handle organization context errors gracefully', async () => {
      mockPostHogClient.groupIdentify.mockImplementationOnce(() => {
        throw new Error('Group error')
      })

      const result = await service.setOrganizationContext('org123', {})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Failed to set organization context')
    })
  })

  describe('page view tracking', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce('test-api-key')
        .mockResolvedValueOnce('https://app.posthog.com')
      
      await service.initializeWithResult()
    })

    it('should track page views successfully', async () => {
      const result = await service.trackPageView('/contacts', {
        referrer: '/dashboard'
      })

      expect(result.success).toBe(true)
      expect(mockPostHogClient.capture).toHaveBeenCalledWith({
        distinctId: expect.any(String),
        event: '$pageview',
        properties: {
          $current_url: '/contacts',
          referrer: '/dashboard'
        }
      })
    })
  })

  describe('feature flag evaluation', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce('test-api-key')
        .mockResolvedValueOnce('https://app.posthog.com')
      
      await service.initializeWithResult()
    })

    it('should evaluate feature flags successfully', async () => {
      // Mock the feature flag method (PostHog client would have this)
      mockPostHogClient.isFeatureEnabled = jest.fn().mockResolvedValue(true)

      const result = await service.isFeatureEnabled('new-feature')

      expect(result.success).toBe(true)
      expect(result.data).toBe(true)
      expect(mockPostHogClient.isFeatureEnabled).toHaveBeenCalledWith('new-feature', expect.any(String))
    })

    it('should handle feature flag errors gracefully', async () => {
      mockPostHogClient.isFeatureEnabled = jest.fn().mockRejectedValue(new Error('Flag error'))

      const result = await service.isFeatureEnabled('new-feature')

      expect(result.success).toBe(false)
      expect(result.error).toContain('Failed to check feature flag')
    })
  })

  describe('shutdown', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce('test-api-key')
        .mockResolvedValueOnce('https://app.posthog.com')
      
      await service.initializeWithResult()
    })

    it('should shutdown successfully', async () => {
      const result = await service.shutdownWithResult()

      expect(result.success).toBe(true)
      expect(mockPostHogClient.shutdown).toHaveBeenCalled()
    })

    it('should handle shutdown errors gracefully', async () => {
      mockPostHogClient.shutdown.mockImplementationOnce(() => {
        throw new Error('Shutdown error')
      })

      const result = await service.shutdownWithResult()

      expect(result.success).toBe(false)
      expect(result.error).toContain('Failed to shutdown PostHog')
    })
  })

  describe('batch operations', () => {
    beforeEach(async () => {
      mockSettingsService.get
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce('test-api-key')
        .mockResolvedValueOnce('https://app.posthog.com')
      
      await service.initializeWithResult()
    })

    it('should track multiple events in batch', async () => {
      const events = [
        { event: 'event1', properties: { prop1: 'value1' } },
        { event: 'event2', properties: { prop2: 'value2' } },
        { event: 'event3', properties: { prop3: 'value3' } }
      ]

      const result = await service.trackBatch(events)

      expect(result.success).toBe(true)
      expect(mockPostHogClient.capture).toHaveBeenCalledTimes(3)
      expect(mockPostHogClient.flush).toHaveBeenCalled()
    })

    it('should handle batch errors gracefully', async () => {
      mockPostHogClient.capture.mockImplementationOnce(() => {
        throw new Error('Batch error')
      })

      const events = [
        { event: 'event1', properties: { prop1: 'value1' } }
      ]

      const result = await service.trackBatch(events)

      expect(result.success).toBe(false)
      expect(result.error).toContain('Failed to track batch events')
    })
  })
})