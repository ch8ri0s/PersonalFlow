import { PostHog } from 'posthog-node'
import { v4 as uuidv4 } from 'uuid'
import { BaseService } from './BaseService'
import SettingsService from './SettingsService'
import { ServiceResult, AnalyticsEvent, PostHogAnalyticsService as IPostHogAnalyticsService } from '../types/services'
import { logger } from '../utils/logger'
import { withApiErrorHandling, withServiceErrorHandling, createErrorContext } from '../utils/errorHandling'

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
    logger.info('Initializing PostHog Analytics Service');
    
    // Get the analyticsSettings object first, then access its properties
    const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
    this.isEnabled = analyticsSettings?.enabled === true;

    // Also check legacy analyticsEnabled flag for backward compatibility
    if (!this.isEnabled) {
      const legacyEnabled = await this.settingsService.get('analyticsEnabled', false);
      this.isEnabled = legacyEnabled === true;
    }

    logger.info('Analytics settings loaded', {
      enabled: this.isEnabled,
      hasApiKey: !!analyticsSettings?.posthogApiKey
    });

    if (!this.isEnabled) {
      logger.info('Analytics disabled - skipping client initialization');
      return
    }

    // Get PostHog configuration from environment variables (not user settings)
    const apiKey = process.env.POSTHOG_API_KEY || null;
    const host = process.env.POSTHOG_HOST || 'https://app.posthog.com';

    logger.debug('PostHog configuration loaded', {
      hasApiKey: !!apiKey,
      host
    });

    if (!apiKey) {
      logger.error('PostHog API key not configured');
      throw new Error('PostHog API key not configured')
    }

    this.client = new PostHog(apiKey, { 
      host,
      flushAt: 1,
      flushInterval: 1000,
      requestTimeout: 10000
    })
    logger.info('PostHog client initialized successfully');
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
    return withApiErrorHandling(
      async () => {
        // Always check current settings to ensure we have the latest state
        const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
        const currentEnabled = analyticsSettings?.enabled === true || 
                             await this.settingsService.get('analyticsEnabled', false) === true;
        
        logger.debug('Tracking event', { event });

        if (this.isEnabled !== currentEnabled) {
          logger.debug('Analytics state changed, reloading settings');
          await this.reloadSettings();
        }

        if (!currentEnabled || !this.client) {
          logger.debug('Event not tracked - analytics disabled');
          return;
        }

        const eventData = {
          distinctId: this.distinctId,
          event,
          properties
        };

        this.client.capture(eventData);
        await this.client.flush();
        
        logger.debug('Event tracked successfully', { event });
      },
      createErrorContext('track analytics event', 'PostHogAnalyticsService', { 
        event, 
        propertiesCount: properties ? Object.keys(properties).length : 0 
      }),
      'PostHog Analytics'
    );
  }

  async trackPageView(url: string, properties?: Record<string, any>): Promise<ServiceResult<void>> {
    return withApiErrorHandling(
      async () => {
        // Always check current settings to ensure we have the latest state
        const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
        const currentEnabled = analyticsSettings?.enabled === true || 
                             await this.settingsService.get('analyticsEnabled', false) === true;
        
        logger.debug('Tracking page view', { url });

        if (this.isEnabled !== currentEnabled) {
          logger.debug('Analytics state changed, reloading settings');
          await this.reloadSettings();
        }

        if (!currentEnabled || !this.client) {
          logger.debug('Page view not tracked - analytics disabled');
          return;
        }

        const eventData = {
          distinctId: this.distinctId,
          event: '$pageview',
          properties: {
            $current_url: url,
            ...properties
          }
        };

        this.client.capture(eventData);
        await this.client.flush();
        
        logger.debug('Page view tracked successfully', { url });
      },
      createErrorContext('track page view', 'PostHogAnalyticsService', { 
        url,
        propertiesCount: properties ? Object.keys(properties).length : 0 
      }),
      'PostHog Analytics'
    );
  }

  async flush(): Promise<ServiceResult<void>> {
    return withApiErrorHandling(
      async () => {
        if (!this.client) {
          logger.debug('Cannot flush - client not initialized');
          return;
        }

        await this.client.flush();
        logger.debug('Events flushed successfully');
      },
      createErrorContext('flush analytics events', 'PostHogAnalyticsService'),
      'PostHog Analytics'
    );
  }

  // Additional interface methods that may be missing
  async trackBatch(): Promise<ServiceResult<void>> {
    // PostHog Node.js client handles batching automatically
    return { success: true, message: 'Batching handled automatically by PostHog client' };
  }

  async identifyUser(): Promise<ServiceResult<void>> {
    // For now, we use anonymous distinct IDs
    return { success: true, message: 'Using anonymous distinct IDs' };
  }

  async setOrganizationContext(): Promise<ServiceResult<void>> {
    // Organization context can be added to event properties when needed
    return { success: true, message: 'Organization context handled via event properties' };
  }

  async isFeatureEnabled(): Promise<ServiceResult<boolean>> {
    // Always check current settings to ensure we have the latest state
    const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
    const currentEnabled = analyticsSettings?.enabled === true || 
                         await this.settingsService.get('analyticsEnabled', false) === true;
    
    if (this.isEnabled !== currentEnabled) {
      logger.debug('Analytics state changed in isFeatureEnabled');
      this.isEnabled = currentEnabled;
    }
    
    return { success: true, data: currentEnabled };
  }

  /**
   * Reload analytics settings from the settings service
   * This should be called when settings change to update the service state
   */
  async reloadSettings(): Promise<ServiceResult<void>> {
    try {
      logger.debug('Reloading analytics settings');
      
      const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
      const wasEnabled = this.isEnabled;
      this.isEnabled = analyticsSettings?.enabled === true;

      if (!this.isEnabled) {
        const legacyEnabled = await this.settingsService.get('analyticsEnabled', false);
        this.isEnabled = legacyEnabled === true;
      }

      logger.debug('Settings reloaded', {
        wasEnabled,
        nowEnabled: this.isEnabled
      });

      if (this.isEnabled && !wasEnabled && !this.client) {
        logger.info('Analytics enabled - initializing client');
        
        const apiKey = process.env.POSTHOG_API_KEY || null;
        const host = process.env.POSTHOG_HOST || 'https://app.posthog.com';

        if (apiKey) {
          this.client = new PostHog(apiKey, { 
            host,
            flushAt: 1,
            flushInterval: 1000,
            requestTimeout: 10000
          });
          logger.debug('Client initialized after settings reload');
        }
      }
      
      if (!this.isEnabled && wasEnabled) {
        logger.debug('Analytics disabled - client retained but disabled');
      }

      return { success: true };
    } catch (error) {
      logger.error('Failed to reload PostHog settings', { 
        error: error instanceof Error ? error.message : String(error) 
      });
      return {
        success: false,
        error: `Failed to reload settings: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  }
}