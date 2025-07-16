import { PostHog } from 'posthog-node'
import { v4 as uuidv4 } from 'uuid'
import { BaseService } from './BaseService'
import SettingsService from './SettingsService'
import { ServiceResult, AnalyticsEvent, PostHogAnalyticsService as IPostHogAnalyticsService } from '../types/services'

export class PostHogAnalyticsService extends BaseService implements IPostHogAnalyticsService {
  private client: PostHog | null = null
  private isEnabled: boolean = false
  private distinctId: string

  constructor(
    private settingsService: SettingsService
  ) {
    super('PostHogAnalyticsService')
    // Generate a persistent distinct ID for this instance
    this.distinctId = uuidv4()
  }

  protected async initializeService(): Promise<void> {
    // Check if analytics is enabled
    const enabled = await this.settingsService.get('analyticsSettings.enabled', false)
    this.isEnabled = enabled === true

    if (!this.isEnabled) {
      return
    }

    // Get PostHog configuration
    const apiKey = await this.settingsService.get('analyticsSettings.posthogApiKey', null)
    const host = await this.settingsService.get('analyticsSettings.posthogHost', 'https://app.posthog.com')

    if (!apiKey) {
      throw new Error('PostHog API key not configured')
    }

    // Initialize PostHog client
    this.client = new PostHog(apiKey, { host })
  }

  async shutdown(): Promise<void> {
    if (this.client) {
      await this.client.shutdown()
      this.client = null
    }
  }

  // Test-compatible initialization method
  async initializeWithResult(): Promise<ServiceResult<void>> {
    try {
      await this.initialize()
      return { success: true, message: 'PostHog analytics initialized' }
    } catch (error) {
      return {
        success: false,
        error: `Failed to initialize PostHog: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  // Test-compatible shutdown method
  async shutdownWithResult(): Promise<ServiceResult<void>> {
    try {
      await this.shutdown()
      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: `Failed to shutdown PostHog: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  async trackEvent(event: string, properties?: Record<string, any>): Promise<ServiceResult<void>> {
    try {
      if (!this.isEnabled || !this.client) {
        return { success: true, message: 'Analytics disabled or not initialized' }
      }

      this.client.capture({
        distinctId: this.distinctId,
        event,
        properties
      })

      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: `Failed to track event: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  async trackPageView(url: string, properties?: Record<string, any>): Promise<ServiceResult<void>> {
    try {
      if (!this.isEnabled || !this.client) {
        return { success: true, message: 'Analytics disabled or not initialized' }
      }

      this.client.capture({
        distinctId: this.distinctId,
        event: '$pageview',
        properties: {
          $current_url: url,
          ...properties
        }
      })

      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: `Failed to track page view: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  async trackBatch(events: AnalyticsEvent[]): Promise<ServiceResult<void>> {
    try {
      if (!this.isEnabled || !this.client) {
        return { success: true, message: 'Analytics disabled or not initialized' }
      }

      // Track each event
      for (const { event, properties } of events) {
        this.client.capture({
          distinctId: this.distinctId,
          event,
          properties
        })
      }

      // Flush the batch
      await this.client.flush()

      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: `Failed to track batch events: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  async identifyUser(userId: string, properties?: Record<string, any>): Promise<ServiceResult<void>> {
    try {
      if (!this.isEnabled || !this.client) {
        return { success: true, message: 'Analytics disabled or not initialized' }
      }

      // Update the distinct ID to the user ID
      this.distinctId = userId

      this.client.identify({
        distinctId: userId,
        properties
      })

      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: `Failed to identify user: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  async setOrganizationContext(organizationId: string, properties?: Record<string, any>): Promise<ServiceResult<void>> {
    try {
      if (!this.isEnabled || !this.client) {
        return { success: true, message: 'Analytics disabled or not initialized' }
      }

      this.client.groupIdentify({
        groupType: 'organization',
        groupKey: organizationId,
        properties
      })

      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: `Failed to set organization context: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  async isFeatureEnabled(flag: string): Promise<ServiceResult<boolean>> {
    try {
      if (!this.isEnabled || !this.client) {
        return { success: true, data: false, message: 'Analytics disabled or not initialized' }
      }

      // PostHog SDK v3+ uses async methods for feature flags
      const isEnabled = await (this.client as any).isFeatureEnabled(flag, this.distinctId)
      
      return { success: true, data: isEnabled }
    } catch (error) {
      return {
        success: false,
        error: `Failed to check feature flag: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  async flush(): Promise<ServiceResult<void>> {
    try {
      if (!this.isEnabled || !this.client) {
        return { success: true, message: 'Analytics disabled or not initialized' }
      }

      await this.client.flush()

      return { success: true }
    } catch (error) {
      return {
        success: false,
        error: `Failed to flush analytics: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }
}