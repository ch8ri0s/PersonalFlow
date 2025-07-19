import { PostHog } from 'posthog-node'
import { v4 as uuidv4 } from 'uuid'
import { BaseService } from './BaseService'
import SettingsService from './SettingsService'
import { ServiceResult, AnalyticsEvent, PostHogAnalyticsService as IPostHogAnalyticsService } from '../types/services'
import { logger } from '../utils/logger'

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
    logger.info('[PostHog] Initializing PostHog Analytics Service');
    
    // Get the analyticsSettings object first, then access its properties
    const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
    this.isEnabled = analyticsSettings?.enabled === true;

    // Also check legacy analyticsEnabled flag for backward compatibility
    if (!this.isEnabled) {
      const legacyEnabled = await this.settingsService.get('analyticsEnabled', false);
      this.isEnabled = legacyEnabled === true;
    }

    logger.info('[PostHog] Analytics settings loaded', {
      enabled: this.isEnabled,
      analyticsSettings: analyticsSettings,
      hasApiKey: !!analyticsSettings?.posthogApiKey,
      distinctId: this.distinctId
    });

    if (!this.isEnabled) {
      logger.warn('[PostHog] Analytics disabled - skipping PostHog client initialization');
      return
    }

    // Get PostHog configuration from the settings object
    const apiKey = analyticsSettings?.posthogApiKey || await this.settingsService.get('posthogApiKey', null);
    const host = analyticsSettings?.posthogHost || await this.settingsService.get('posthogHost', 'https://app.posthog.com');

    logger.info('[PostHog] Configuration loaded', {
      hasApiKey: !!apiKey,
      apiKeyPrefix: apiKey ? apiKey.substring(0, 10) + '...' : null,
      host
    });

    if (!apiKey) {
      logger.error('[PostHog] No API key configured - cannot initialize client');
      throw new Error('PostHog API key not configured')
    }

    // Initialize PostHog client with debugging options
    logger.info('[PostHog] Creating PostHog client', { host, distinctId: this.distinctId });
    this.client = new PostHog(apiKey, { 
      host,
      // Enable debugging for network traces
      flushAt: 1, // Send events immediately in development
      flushInterval: 1000, // Flush every second
      requestTimeout: 10000 // 10 second timeout
    })
    logger.info('[PostHog] PostHog client created successfully with debug options');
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
      // Always check current settings to ensure we have the latest state
      const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
      const currentEnabled = analyticsSettings?.enabled === true || 
                           await this.settingsService.get('analyticsEnabled', false) === true;
      
      logger.debug('[PostHog] trackEvent called', { 
        event, 
        properties, 
        isEnabled: this.isEnabled,
        currentEnabled: currentEnabled,
        hasClient: !!this.client,
        distinctId: this.distinctId 
      });

      // Update internal state if it's out of sync
      if (this.isEnabled !== currentEnabled) {
        logger.info('[PostHog] Analytics state out of sync, updating...', {
          wasEnabled: this.isEnabled,
          nowEnabled: currentEnabled
        });
        await this.reloadSettings();
      }

      if (!currentEnabled || !this.client) {
        logger.warn('[PostHog] Event not tracked - service disabled or client not initialized', {
          event,
          isEnabled: currentEnabled,
          hasClient: !!this.client
        });
        return { success: true, message: 'Analytics disabled or not initialized' }
      }

      const eventData = {
        distinctId: this.distinctId,
        event,
        properties
      };

      logger.info('[PostHog] Capturing event', eventData);
      
      this.client.capture(eventData);
      
      // Ensure events are sent immediately in development/debugging
      await this.client.flush();
      
      logger.info('[PostHog] Event captured and flushed successfully', { event, distinctId: this.distinctId });

      return { success: true }
    } catch (error) {
      logger.error('[PostHog] Failed to track event', { 
        event, 
        properties,
        error: error instanceof Error ? error.message : String(error) 
      });
      return {
        success: false,
        error: `Failed to track event: ${error instanceof Error ? error.message : String(error)}`
      }
    }
  }

  async trackPageView(url: string, properties?: Record<string, any>): Promise<ServiceResult<void>> {
    try {
      // Always check current settings to ensure we have the latest state
      const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
      const currentEnabled = analyticsSettings?.enabled === true || 
                           await this.settingsService.get('analyticsEnabled', false) === true;
      
      logger.debug('[PostHog] trackPageView called', { 
        url, 
        properties, 
        isEnabled: this.isEnabled,
        currentEnabled: currentEnabled,
        hasClient: !!this.client,
        distinctId: this.distinctId 
      });

      // Update internal state if it's out of sync
      if (this.isEnabled !== currentEnabled) {
        logger.info('[PostHog] Analytics state out of sync, updating...', {
          wasEnabled: this.isEnabled,
          nowEnabled: currentEnabled
        });
        await this.reloadSettings();
      }

      if (!currentEnabled || !this.client) {
        logger.warn('[PostHog] Page view not tracked - service disabled or client not initialized', {
          url,
          isEnabled: currentEnabled,
          hasClient: !!this.client
        });
        return { success: true, message: 'Analytics disabled or not initialized' }
      }

      const eventData = {
        distinctId: this.distinctId,
        event: '$pageview',
        properties: {
          $current_url: url,
          ...properties
        }
      };

      logger.info('[PostHog] Capturing page view', eventData);
      
      this.client.capture(eventData);
      
      // Ensure events are sent immediately in development/debugging
      await this.client.flush();
      
      logger.info('[PostHog] Page view captured and flushed successfully', { url, distinctId: this.distinctId });

      return { success: true }
    } catch (error) {
      logger.error('[PostHog] Failed to track page view', { 
        url, 
        properties,
        error: error instanceof Error ? error.message : String(error) 
      });
      return {
        success: false,
        error: `Failed to track page view: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  }

  async flush(): Promise<ServiceResult<void>> {
    try {
      if (!this.client) {
        logger.warn('[PostHog] Cannot flush - client not initialized');
        return { success: true, message: 'Client not initialized' };
      }

      logger.info('[PostHog] Flushing events to PostHog servers');
      await this.client.flush();
      logger.info('[PostHog] Events flushed successfully');

      return { success: true };
    } catch (error) {
      logger.error('[PostHog] Failed to flush events', { 
        error: error instanceof Error ? error.message : String(error) 
      });
      return {
        success: false,
        error: `Failed to flush events: ${error instanceof Error ? error.message : String(error)}`
      };
    }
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
    
    // Update internal state if it's out of sync
    if (this.isEnabled !== currentEnabled) {
      logger.info('[PostHog] Analytics state out of sync in isFeatureEnabled, updating...', {
        wasEnabled: this.isEnabled,
        nowEnabled: currentEnabled
      });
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
      logger.info('[PostHog] Reloading analytics settings');
      
      // Get the analyticsSettings object first, then access its properties
      const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
      const wasEnabled = this.isEnabled;
      this.isEnabled = analyticsSettings?.enabled === true;

      // Also check legacy analyticsEnabled flag for backward compatibility
      if (!this.isEnabled) {
        const legacyEnabled = await this.settingsService.get('analyticsEnabled', false);
        this.isEnabled = legacyEnabled === true;
      }

      logger.info('[PostHog] Settings reloaded', {
        wasEnabled,
        nowEnabled: this.isEnabled,
        analyticsSettings: analyticsSettings,
        hasApiKey: !!analyticsSettings?.posthogApiKey,
        distinctId: this.distinctId
      });

      // If analytics was just enabled and we don't have a client, initialize it
      if (this.isEnabled && !wasEnabled && !this.client) {
        logger.info('[PostHog] Analytics enabled - initializing client');
        
        const apiKey = analyticsSettings?.posthogApiKey || await this.settingsService.get('posthogApiKey', null);
        const host = analyticsSettings?.posthogHost || await this.settingsService.get('posthogHost', 'https://app.posthog.com');

        if (apiKey) {
          this.client = new PostHog(apiKey, { 
            host,
            flushAt: 1,
            flushInterval: 1000,
            requestTimeout: 10000
          });
          logger.info('[PostHog] Client initialized after settings reload');
        }
      }
      
      // If analytics was disabled, we keep the client but mark as disabled
      if (!this.isEnabled && wasEnabled) {
        logger.info('[PostHog] Analytics disabled - client retained but disabled');
      }

      return { success: true };
    } catch (error) {
      logger.error('[PostHog] Failed to reload settings', { 
        error: error instanceof Error ? error.message : String(error) 
      });
      return {
        success: false,
        error: `Failed to reload settings: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  }
}