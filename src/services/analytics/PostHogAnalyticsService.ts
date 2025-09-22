import { PostHog } from 'posthog-node';
import { v4 as uuidv4 } from 'uuid';
import { BaseService } from '../BaseService';
import SettingsService from '../SettingsService';
import {
  ServiceResult,
  AnalyticsEvent,
  PostHogAnalyticsService as IPostHogAnalyticsService,
} from '../../types/services';
import { logger } from '../../utils/logger';
import {
  withApiErrorHandling,
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/errorHandling';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';

export class PostHogAnalyticsService
  extends BaseService
  implements IPostHogAnalyticsService
{
  private client: PostHog | null = null;
  private isEnabled: boolean = false;
  private distinctId: string;

  constructor(private settingsService: SettingsService) {
    super('PostHogAnalyticsService');
    // Generate a persistent distinct ID for this instance
    this.distinctId = uuidv4();
  }

  protected async initializeService(): Promise<void> {
    try {
      logger.info('Initializing PostHog Analytics Service');

      // Get the analyticsSettings object first, then access its properties
      const analyticsSettings = await this.settingsService.get(
        'analyticsSettings',
        {}
      );
      this.isEnabled = analyticsSettings?.enabled === true;

      logger.info('Analytics settings loaded', {
        enabled: this.isEnabled,
      });

      if (!this.isEnabled) {
        logger.info('Analytics disabled - skipping client initialization');
        return;
      }

      // Get PostHog configuration from environment variables (not user settings)
      const apiKey = process.env.POSTHOG_API_KEY || null;
      const host = process.env.POSTHOG_HOST || 'https://app.posthog.com';

      logger.debug('PostHog configuration loaded', {
        hasApiKey: !!apiKey,
        host,
      });

      if (!apiKey) {
        logger.error('PostHog API key not configured');
        throw new Error('PostHog API key not configured');
      }

      this.client = new PostHog(apiKey, {
        host,
        flushAt: 1,
        flushInterval: 1000,
        requestTimeout: 10000,
      });
      logger.info('PostHog client initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize PostHog Analytics Service', {
        error: error instanceof Error ? error.message : String(error),
      });
      // Re-throw to maintain BaseService contract behavior
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    if (this.client) {
      await this.client.shutdown();
      this.client = null;
    }
  }

  // Test-compatible initialization method
  async initializeWithResult(): Promise<ServiceResult<void>> {
    try {
      await this.initialize();
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      return ServiceResultBuilder.fromError(error, 'Failed to initialize PostHog');
    }
  }

  // Test-compatible shutdown method
  async shutdownWithResult(): Promise<ServiceResult<void>> {
    try {
      await this.shutdown();
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      return ServiceResultBuilder.fromError(error, 'Failed to shutdown PostHog');
    }
  }

  async trackEvent(
    event: string,
    properties?: Record<string, any>
  ): Promise<ServiceResult<void>> {
    return withApiErrorHandling(
      async () => {
        // Always check current settings to ensure we have the latest state
        const analyticsSettings = await this.settingsService.get(
          'analyticsSettings',
          {}
        );
        const currentEnabled = analyticsSettings?.enabled === true;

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
          properties,
        };

        this.client.capture(eventData);
        await this.client.flush();

        logger.debug('Event tracked successfully', { event });
      },
      createErrorContext('track analytics event', 'PostHogAnalyticsService', {
        event,
        propertiesCount: properties ? Object.keys(properties).length : 0,
      }),
      'PostHog Analytics'
    );
  }

  async trackPageView(
    url: string,
    properties?: Record<string, any>
  ): Promise<ServiceResult<void>> {
    return withApiErrorHandling(
      async () => {
        // Always check current settings to ensure we have the latest state
        const analyticsSettings = await this.settingsService.get(
          'analyticsSettings',
          {}
        );
        const currentEnabled = analyticsSettings?.enabled === true;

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
            ...properties,
          },
        };

        this.client.capture(eventData);
        await this.client.flush();

        logger.debug('Page view tracked successfully', { url });
      },
      createErrorContext('track page view', 'PostHogAnalyticsService', {
        url,
        propertiesCount: properties ? Object.keys(properties).length : 0,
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
  async trackBatch(events: AnalyticsEvent[]): Promise<ServiceResult<void>> {
    return withApiErrorHandling(
      async () => {
        // Always check current settings to ensure we have the latest state
        const analyticsSettings = await this.settingsService.get(
          'analyticsSettings',
          {}
        );
        const currentEnabled = analyticsSettings?.enabled === true;

        logger.debug('Tracking batch of events', { eventCount: events.length });

        if (this.isEnabled !== currentEnabled) {
          logger.debug('Analytics state changed, reloading settings');
          await this.reloadSettings();
        }

        if (!currentEnabled || !this.client) {
          logger.debug('Batch events not tracked - analytics disabled');
          return;
        }

        // Track each event in the batch
        for (const event of events) {
          const eventData = {
            distinctId: this.distinctId,
            event: event.event,
            properties: event.properties,
          };
          this.client.capture(eventData);
        }

        await this.client.flush();
        logger.debug('Batch events tracked successfully', { eventCount: events.length });
      },
      createErrorContext('track batch analytics events', 'PostHogAnalyticsService', {
        eventCount: events.length,
      }),
      'PostHog Analytics'
    );
  }

  async identifyUser(
    userId: string,
    properties?: Record<string, any>
  ): Promise<ServiceResult<void>> {
    return withApiErrorHandling(
      async () => {
        // Always check current settings to ensure we have the latest state
        const analyticsSettings = await this.settingsService.get(
          'analyticsSettings',
          {}
        );
        const currentEnabled = analyticsSettings?.enabled === true;

        logger.debug('Identifying user', { userId });

        if (this.isEnabled !== currentEnabled) {
          logger.debug('Analytics state changed, reloading settings');
          await this.reloadSettings();
        }

        if (!currentEnabled || !this.client) {
          logger.debug('User not identified - analytics disabled');
          return;
        }

        this.client.identify({
          distinctId: this.distinctId,
          properties: {
            userId,
            ...properties,
          },
        });

        await this.client.flush();
        logger.debug('User identified successfully', { userId });
      },
      createErrorContext('identify user', 'PostHogAnalyticsService', {
        userId,
        propertiesCount: properties ? Object.keys(properties).length : 0,
      }),
      'PostHog Analytics'
    );
  }

  async setOrganizationContext(
    organizationId: string,
    properties?: Record<string, any>
  ): Promise<ServiceResult<void>> {
    return withApiErrorHandling(
      async () => {
        // Always check current settings to ensure we have the latest state
        const analyticsSettings = await this.settingsService.get(
          'analyticsSettings',
          {}
        );
        const currentEnabled = analyticsSettings?.enabled === true;

        logger.debug('Setting organization context', { organizationId });

        if (this.isEnabled !== currentEnabled) {
          logger.debug('Analytics state changed, reloading settings');
          await this.reloadSettings();
        }

        if (!currentEnabled || !this.client) {
          logger.debug('Organization context not set - analytics disabled');
          return;
        }

        this.client.groupIdentify({
          groupType: 'organization',
          groupKey: organizationId,
          properties
        });

        await this.client.flush();
        logger.debug('Organization context set successfully', { organizationId });
      },
      createErrorContext('set organization context', 'PostHogAnalyticsService', {
        organizationId,
        propertiesCount: properties ? Object.keys(properties).length : 0,
      }),
      'PostHog Analytics'
    );
  }

  async isFeatureEnabled(): Promise<ServiceResult<boolean>> {
    try {
      // Always check current settings to ensure we have the latest state
      const analyticsSettings = await this.settingsService.get(
        'analyticsSettings',
        {}
      );
      const currentEnabled = analyticsSettings?.enabled === true;

      if (this.isEnabled !== currentEnabled) {
        logger.debug('Analytics state changed in isFeatureEnabled');
        this.isEnabled = currentEnabled;
      }

      return ServiceResultBuilder.success(currentEnabled);
    } catch (error) {
      logger.error('Failed to check if feature is enabled', {
        error: error instanceof Error ? error.message : String(error),
      });
      return ServiceResultBuilder.fromError(error, 'Failed to check feature status');
    }
  }

  /**
   * Reload analytics settings from the settings service
   * This should be called when settings change to update the service state
   */
  async reloadSettings(): Promise<ServiceResult<void>> {
    try {
      logger.debug('Reloading analytics settings');

      const analyticsSettings = await this.settingsService.get(
        'analyticsSettings',
        {}
      );
      const wasEnabled = this.isEnabled;
      this.isEnabled = analyticsSettings?.enabled === true;

      logger.debug('Settings reloaded', {
        wasEnabled,
        nowEnabled: this.isEnabled,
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
            requestTimeout: 10000,
          });
          logger.debug('Client initialized after settings reload');
        }
      }

      if (!this.isEnabled && wasEnabled) {
        logger.debug('Analytics disabled - client retained but disabled');
      }

      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to reload PostHog settings', {
        error: error instanceof Error ? error.message : String(error),
      });
      return ServiceResultBuilder.fromError(error, 'Failed to reload settings');
    }
  }

  /**
   * Disable analytics completely
   */
  async disableAnalytics(): Promise<ServiceResult<void>> {
    try {
      logger.info('Disabling PostHog analytics');
      this.isEnabled = false;
      
      if (this.client) {
        await this.client.flush();
        this.client.shutdown();
        this.client = null;
      }

      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to disable analytics', {
        error: error instanceof Error ? error.message : String(error),
      });
      return ServiceResultBuilder.fromError(error, 'Failed to disable analytics');
    }
  }

  /**
   * Track an event (alias for trackEvent)
   */
  async track(event: string, properties?: Record<string, any>): Promise<ServiceResult<void>> {
    return this.trackEvent(event, properties);
  }
}
