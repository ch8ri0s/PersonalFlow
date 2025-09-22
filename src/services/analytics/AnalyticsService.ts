import { PostHog } from 'posthog-node';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { BaseService, ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import SettingsService from '../SettingsService';

export interface AnalyticsEvent {
  event: string;
  distinctId: string;
  properties?: Record<string, any>;
  timestamp?: Date;
}

export interface AnalyticsUser {
  distinctId: string;
  properties?: Record<string, any>;
}

export interface AnalyticsConfig {
  apiKey?: string;
  host?: string;
  enabled: boolean;
  flushAt: number;
  flushInterval: number;
}

export interface ErrorTrackingData {
  error: Error;
  context?: Record<string, any>;
  userId?: string;
  service?: string;
  action?: string;
  level?: 'info' | 'warn' | 'error';
  message?: string;
}

/**
 * AnalyticsService handles product analytics and error tracking using PostHog
 * Follows privacy-first principles with explicit user consent
 */
export class AnalyticsService implements BaseService {
  private posthog: PostHog | null = null;
  private settingsService: SettingsService;
  private isInitialized = false;
  private isEnabled = false;
  private userId: string | null = null;
  private sessionId: string;
  private pendingEvents: AnalyticsEvent[] = [];
  private config: AnalyticsConfig;

  constructor(settingsService: SettingsService) {
    this.settingsService = settingsService;
    this.sessionId = uuidv4();
    this.config = {
      enabled: false,
      flushAt: 20, // Send events in batches of 20
      flushInterval: 10000, // Send events every 10 seconds
    };
  }

  /**
   * Initialize the analytics service
   */
  async initialize(): Promise<boolean> {
    try {
      logger.info('Initializing AnalyticsService');

      // Load analytics settings
      await this.loadAnalyticsSettings();

      // Only initialize PostHog if analytics is enabled and API key is available
      if (this.isEnabled && this.config.apiKey) {
        await this.initializePostHog();
      }

      // Generate or retrieve user ID
      await this.initializeUserId();

      this.isInitialized = true;
      logger.info('AnalyticsService initialized successfully', {
        enabled: this.isEnabled,
        hasApiKey: !!this.config.apiKey,
        userId: this.userId?.substring(0, 8) + '...',
      });

      // Track app startup
      if (this.isEnabled) {
        const trackResult = await this.track('app_started', {
          session_id: this.sessionId,
          version: process.env.npm_package_version || '1.0.5',
          platform: process.platform,
          node_version: process.version,
        });
        if (!trackResult.success) {
          logger.warn('Failed to track app startup:', { error: trackResult.error });
        }
      }

      return true;
    } catch (error) {
      logger.error('Failed to initialize AnalyticsService:', {
        error: error instanceof Error ? error.message : String(error),
      });
      // Don't fail initialization - analytics should be optional
      this.isInitialized = true;
      return false;
    }
  }

  /**
   * Load analytics settings from SettingsService
   */
  private async loadAnalyticsSettings(): Promise<void> {
    try {
      // Check if analytics is enabled in settings
      const analyticsSettings = await this.settingsService.get(
        'analyticsSettings',
        {}
      );
      this.isEnabled = analyticsSettings?.enabled === true;

      // Load PostHog configuration
      // PostHog configuration comes from environment variables only
      this.config.apiKey = process.env.POSTHOG_API_KEY || undefined;
      this.config.host = process.env.POSTHOG_HOST || 'https://app.posthog.com';

      logger.info('Analytics settings loaded', {
        enabled: this.isEnabled,
        hasApiKey: !!this.config.apiKey,
        host: this.config.host,
      });
    } catch (error) {
      logger.warn('Failed to load analytics settings:', {
        error: error instanceof Error ? error.message : String(error),
      });
      this.isEnabled = false;
    }
  }

  /**
   * Initialize PostHog client
   */
  private async initializePostHog(): Promise<void> {
    if (!this.config.apiKey) {
      throw new Error('PostHog API key is required');
    }

    try {
      this.posthog = new PostHog(this.config.apiKey, {
        host: this.config.host,
        flushAt: this.config.flushAt,
        flushInterval: this.config.flushInterval,
      });

      logger.info('PostHog client initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize PostHog client:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Initialize or retrieve user ID
   */
  private async initializeUserId(): Promise<void> {
    try {
      // Try to get existing user ID from settings
      this.userId = await this.settingsService.get('analyticsUserId');

      if (!this.userId) {
        // Generate new user ID
        this.userId = uuidv4();
        // Ensure the UUID is saved as a string - use saveSettings method instead of set
        await this.settingsService.saveSettings({
          analyticsUserId: String(this.userId),
        });
        logger.info('Generated new analytics user ID');
      } else {
        logger.info('Using existing analytics user ID');
      }
    } catch (error) {
      logger.warn('Failed to initialize user ID:', {
        error: error instanceof Error ? error.message : String(error),
      });
      // Fallback to session-based ID
      this.userId = this.sessionId;
    }
  }

  /**
   * Enable analytics with user consent
   * @deprecated apiKey parameter - use POSTHOG_API_KEY environment variable
   * @deprecated host parameter - use POSTHOG_HOST environment variable
   */
  async enableAnalytics(
    _apiKey?: string,
    _host?: string
  ): Promise<ServiceResult<boolean>> {
    try {
      // Update settings
      const analyticsSettings = await this.settingsService.get(
        'analyticsSettings',
        {}
      );
      await this.settingsService.set('analyticsSettings', {
        ...analyticsSettings,
        enabled: true,
      });

      // PostHog API keys are compile-time configuration, not user settings
      // Configuration is handled via environment variables
      logger.info('PostHog configuration is managed via environment variables');

      // Reload settings and reinitialize
      await this.loadAnalyticsSettings();

      if (this.config.apiKey) {
        await this.initializePostHog();
      }

      // Track consent given
      const consentResult = await this.track('analytics_consent_granted', {
        timestamp: new Date().toISOString(),
      });
      if (!consentResult.success) {
        logger.warn('Failed to track consent:', { error: consentResult.error });
      }

      logger.info('Analytics enabled by user');
      return { success: true, data: true };
    } catch (error) {
      logger.error('Failed to enable analytics:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Disable analytics and clear stored data
   */
  async disableAnalytics(): Promise<ServiceResult<boolean>> {
    try {
      // Track opt-out before disabling
      if (this.isEnabled) {
        const disableResult = await this.track('analytics_disabled', {
          timestamp: new Date().toISOString(),
        });
        if (!disableResult.success) {
          logger.warn('Failed to track analytics disable:', { error: disableResult.error });
        }

        // Flush pending events
        const flushResult = await this.flush();
        if (!flushResult.success) {
          logger.warn('Failed to flush events during disable:', { error: flushResult.error });
        }
      }

      // Update settings
      const analyticsSettings = await this.settingsService.get(
        'analyticsSettings',
        {}
      );
      await this.settingsService.set('analyticsSettings', {
        ...analyticsSettings,
        enabled: false,
      });

      // Reset state
      this.isEnabled = false;

      // Shutdown PostHog
      if (this.posthog) {
        await this.posthog.shutdown();
        this.posthog = null;
      }

      logger.info('Analytics disabled by user');
      return { success: true, data: true };
    } catch (error) {
      logger.error('Failed to disable analytics:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Track an analytics event
   */
  async track(event: string, properties?: Record<string, any>): Promise<ServiceResult<void>> {
    if (!this.isEnabled || !this.userId) {
      return ServiceResultBuilder.success(undefined);
    }

    try {
      const eventData: AnalyticsEvent = {
        event,
        distinctId: this.userId,
        properties: {
          ...properties,
          session_id: this.sessionId,
          timestamp: new Date().toISOString(),
          // Add app context
          app_version: process.env.npm_package_version || '1.0.5',
          platform: process.platform,
          is_development: process.env.NODE_ENV === 'development',
        },
        timestamp: new Date(),
      };

      if (this.posthog) {
        // Send immediately if PostHog is available
        this.posthog.capture(eventData);
        logger.debug('Analytics event tracked:', {
          event,
          properties: eventData.properties,
        });
      } else {
        // Store for later if offline or not initialized
        this.pendingEvents.push(eventData);
        logger.debug('Analytics event queued:', { event });
      }
      
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.warn('Failed to track analytics event:', {
        event,
        error: error instanceof Error ? error.message : String(error),
      });
      return ServiceResultBuilder.fromError(error, 'Failed to track analytics event');
    }
  }

  /**
   * Identify a user with properties
   */
  async identify(
    userId?: string,
    properties?: Record<string, any>
  ): Promise<ServiceResult<void>> {
    if (!this.isEnabled) {
      return ServiceResultBuilder.success(undefined);
    }

    try {
      const distinctId = userId || this.userId;
      if (!distinctId) {
        return ServiceResultBuilder.success(undefined);
      }

      if (this.posthog) {
        this.posthog.identify({
          distinctId,
          properties: {
            ...properties,
            last_seen: new Date().toISOString(),
          },
        });
        logger.debug('User identified:', { userId: distinctId });
      }
      
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.warn('Failed to identify user:', {
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
      return ServiceResultBuilder.fromError(error, 'Failed to identify user');
    }
  }

  /**
   * Track page/view navigation
   */
  async page(
    pageName: string,
    properties?: Record<string, any>
  ): Promise<ServiceResult<void>> {
    return await this.track('page_view', {
      page_name: pageName,
      ...properties,
    });
  }

  /**
   * Track errors for debugging and monitoring
   */
  async trackError(errorData: ErrorTrackingData): Promise<ServiceResult<void>> {
    if (!this.isEnabled) {
      return ServiceResultBuilder.success(undefined);
    }

    try {
      const { error, context, userId, service, action } = errorData;

      const trackResult = await this.track('error_occurred', {
        error_name: error.name,
        error_message: error.message,
        error_stack: error.stack?.substring(0, 1000), // Limit stack trace length
        service,
        action,
        context,
        user_id: userId || this.userId,
        severity: this.categorizeError(error),
      });

      if (!trackResult.success) {
        return trackResult;
      }

      logger.debug('Error tracked:', {
        errorName: error.name,
        service,
        action,
      });
      
      return ServiceResultBuilder.success(undefined);
    } catch (trackingError) {
      logger.warn('Failed to track error:', {
        originalError: errorData.error.message,
        trackingError:
          trackingError instanceof Error
            ? trackingError.message
            : String(trackingError),
      });
      return ServiceResultBuilder.fromError(trackingError, 'Failed to track error');
    }
  }

  /**
   * Categorize error severity
   */
  private categorizeError(err: Error): 'low' | 'medium' | 'high' | 'critical' {
    const message = err.message.toLowerCase();
    const stack = err.stack?.toLowerCase() || '';

    // Critical errors
    if (
      message.includes('database') ||
      message.includes('corruption') ||
      message.includes('out of memory') ||
      message.includes('segmentation fault')
    ) {
      return 'critical';
    }

    // High severity errors
    if (
      message.includes('auth') ||
      message.includes('credential') ||
      message.includes('permission') ||
      message.includes('network') ||
      stack.includes('uncaught')
    ) {
      return 'high';
    }

    // Medium severity errors
    if (
      message.includes('timeout') ||
      message.includes('validation') ||
      message.includes('parse') ||
      message.includes('format')
    ) {
      return 'medium';
    }

    // Default to low
    return 'low';
  }

  /**
   * Get analytics status
   */
  getStatus(): { enabled: boolean; userId: string | null; sessionId: string } {
    return {
      enabled: this.isEnabled,
      userId: this.userId,
      sessionId: this.sessionId,
    };
  }

  /**
   * Flush pending events
   */
  async flush(): Promise<ServiceResult<void>> {
    if (!this.posthog || this.pendingEvents.length === 0) {
      return ServiceResultBuilder.success(undefined);
    }

    try {
      // Send pending events
      for (const event of this.pendingEvents) {
        this.posthog.capture(event);
      }

      // Force flush
      await this.posthog.flush();

      // Clear pending events
      this.pendingEvents = [];

      logger.debug('Analytics events flushed');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.warn('Failed to flush analytics events:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return ServiceResultBuilder.fromError(error, 'Failed to flush analytics events');
    }
  }

  /**
   * Shutdown the analytics service
   */
  async shutdown(): Promise<void> {
    try {
      logger.info('Shutting down AnalyticsService');

      // Track app shutdown
      if (this.isEnabled) {
        const shutdownResult = await this.track('app_shutdown', {
          session_duration: Date.now() - new Date(this.sessionId).getTime(),
        });
        if (!shutdownResult.success) {
          logger.warn('Failed to track app shutdown:', { error: shutdownResult.error });
        }
      }

      // Flush pending events
      const flushResult = await this.flush();
      if (!flushResult.success) {
        logger.warn('Failed to flush events during shutdown:', { error: flushResult.error });
      }

      // Shutdown PostHog client
      if (this.posthog) {
        await this.posthog.shutdown();
        this.posthog = null;
      }

      this.isInitialized = false;
      logger.info('AnalyticsService shut down successfully');
    } catch (error) {
      logger.error('Error shutting down AnalyticsService:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

export default AnalyticsService;
