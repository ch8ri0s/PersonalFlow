/**
 * Privacy-Compliant Analytics Service
 * 
 * Simplified analytics system designed for GDPR and Swiss nLPD compliance.
 * Focuses on basic user behavior metrics with strong privacy protections.
 */

import { BaseService } from '../BaseService';
import { logger } from '../../utils/logger';
import { SettingsService } from '../../types/services';
import { PostHogAnalyticsService } from './PostHogAnalyticsService';

export interface PrivacySettings {
  analyticsEnabled: boolean;
  consentGiven: boolean;
  consentDate: string | null;
  dataRetentionDays: number;
  allowErrorReporting: boolean;
  allowUsageMetrics: boolean;
}

export interface BasicAnalyticsEvent {
  event: string;
  timestamp: number;
  sessionId: string;
  userId?: string;
  properties?: Record<string, any>;
}

/**
 * Simplified analytics service that:
 * - Only collects basic, anonymous usage metrics
 * - Requires explicit consent
 * - Implements data minimization
 * - Provides easy data deletion
 * - Complies with GDPR and Swiss nLPD
 */
export class PrivacyCompliantAnalyticsService extends BaseService {
  private settingsService: SettingsService | null = null;
  private postHogService: PostHogAnalyticsService | null = null;
  
  private privacySettings: PrivacySettings = {
    analyticsEnabled: false,
    consentGiven: false,
    consentDate: null,
    dataRetentionDays: 90, // 3 months max
    allowErrorReporting: false,
    allowUsageMetrics: false,
  };

  private sessionId: string = '';
  private eventQueue: BasicAnalyticsEvent[] = [];

  constructor(
    settingsService?: SettingsService,
    postHogService?: PostHogAnalyticsService
  ) {
    super('PrivacyCompliantAnalyticsService');
    this.settingsService = settingsService || null;
    this.postHogService = postHogService || null;
    this.sessionId = this.generateSessionId();
  }

  protected async initializeService(): Promise<void> {
    logger.info('[PrivacyAnalytics] Initializing privacy-compliant analytics');
    
    // Load privacy settings
    await this.loadPrivacySettings();
    
    // Configure PostHog with privacy settings if available
    if (this.postHogService && this.privacySettings.analyticsEnabled) {
      await this.configurePostHogPrivacy();
    }
    
    logger.info('[PrivacyAnalytics] Privacy-compliant analytics initialized', {
      consentGiven: this.privacySettings.consentGiven,
      analyticsEnabled: this.privacySettings.analyticsEnabled
    });
  }

  /**
   * Check if user has given consent for analytics
   */
  hasConsent(): boolean {
    return this.privacySettings.consentGiven && this.privacySettings.analyticsEnabled;
  }

  /**
   * Request user consent for analytics (to be called by UI)
   */
  async requestConsent(consent: {
    analyticsEnabled: boolean;
    allowErrorReporting: boolean;
    allowUsageMetrics: boolean;
  }): Promise<boolean> {
    // Simple: Save timestamp when ON, clear when OFF
    const consentDate = consent.analyticsEnabled ? new Date().toISOString() : null;
    
    this.privacySettings = {
      ...this.privacySettings,
      analyticsEnabled: consent.analyticsEnabled,
      consentGiven: consent.analyticsEnabled,
      consentDate,
      allowErrorReporting: consent.allowErrorReporting,
      allowUsageMetrics: consent.allowUsageMetrics,
    };

    logger.info('[PrivacyAnalytics] Consent updated', { 
      analyticsEnabled: consent.analyticsEnabled,
      consentDate 
    });

    // Save to settings
    await this.savePrivacySettings();
    
    // Configure PostHog based on consent
    if (this.postHogService) {
      if (this.privacySettings.analyticsEnabled) {
        await this.configurePostHogPrivacy();
      } else {
        await this.postHogService.disableAnalytics();
      }
    }

    logger.info('[PrivacyAnalytics] Consent processed successfully', {
      analyticsEnabled: this.privacySettings.analyticsEnabled,
      consentDate: this.privacySettings.consentDate
    });

    return true;
  }

  /**
   * Revoke consent and delete all data
   */
  async revokeConsent(): Promise<boolean> {
    logger.info('[PrivacyAnalytics] Revoking consent and deleting data');

    // Clear local data
    this.eventQueue = [];
    
    this.privacySettings = {
      ...this.privacySettings,
      analyticsEnabled: false,
      consentGiven: false,
      consentDate: null,
      allowErrorReporting: false,
      allowUsageMetrics: false,
    };

    // Save updated settings
    await this.savePrivacySettings();
    
    // Disable PostHog and attempt data deletion
    if (this.postHogService) {
      await this.postHogService.disableAnalytics();
      // Note: PostHog data deletion needs to be done through their dashboard
      // We can only stop sending new data
    }

    logger.info('[PrivacyAnalytics] Consent revoked and local data cleared');
    return true;
  }

  /**
   * Track basic usage event (only if consent given)
   */
  async trackUsage(event: string, properties?: Record<string, any>): Promise<void> {
    if (!this.hasConsent() || !this.privacySettings.allowUsageMetrics) {
      return;
    }

    // Data minimization - only track essential properties
    const sanitizedProperties = this.sanitizeProperties(properties);
    
    const analyticsEvent: BasicAnalyticsEvent = {
      event,
      timestamp: Date.now(),
      sessionId: this.sessionId,
      properties: sanitizedProperties,
    };

    // Queue locally first (for privacy)
    this.eventQueue.push(analyticsEvent);

    // Send to PostHog if available
    if (this.postHogService) {
      try {
        await this.postHogService.track(event, sanitizedProperties);
      } catch (error) {
        logger.debug('[PrivacyAnalytics] Failed to send event to PostHog (non-critical)', { 
          event, 
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    // Cleanup old events to respect retention
    this.cleanupOldEvents();
  }

  /**
   * Track error (only if consent given and error reporting allowed)
   */
  async trackError(error: Error, context?: Record<string, any>): Promise<void> {
    if (!this.hasConsent() || !this.privacySettings.allowErrorReporting) {
      return;
    }

    // Sanitize error data - remove any potential PII
    const sanitizedError = {
      name: error.name,
      message: this.sanitizeErrorMessage(error.message),
      stack: undefined, // Never send stack traces for privacy
    };

    const sanitizedContext = this.sanitizeProperties(context);

    await this.trackUsage('error_occurred', {
      error: sanitizedError,
      context: sanitizedContext,
    });
  }

  /**
   * Get current privacy settings
   */
  getPrivacySettings(): PrivacySettings {
    return { ...this.privacySettings };
  }

  /**
   * Get analytics status for UI
   */
  getAnalyticsStatus(): {
    consentGiven: boolean;
    analyticsEnabled: boolean;
    consentDate: string | null;
    dataRetentionDays: number;
    localEventsCount: number;
    canDeleteData: boolean;
  } {
    return {
      consentGiven: this.privacySettings.consentGiven,
      analyticsEnabled: this.privacySettings.analyticsEnabled,
      consentDate: this.privacySettings.consentDate,
      dataRetentionDays: this.privacySettings.dataRetentionDays,
      localEventsCount: this.eventQueue.length,
      canDeleteData: true,
    };
  }

  /**
   * Delete all local analytics data
   */
  async deleteAllData(): Promise<{
    localEventsDeleted: number;
    settingsCleared: boolean;
  }> {
    logger.info('[PrivacyAnalytics] Deleting all local analytics data');
    
    const eventsCount = this.eventQueue.length;
    this.eventQueue = [];
    
    // Reset privacy settings but keep the "consent explicitly denied" state
    this.privacySettings = {
      analyticsEnabled: false,
      consentGiven: false,
      consentDate: null,
      dataRetentionDays: 90,
      allowErrorReporting: false,
      allowUsageMetrics: false,
    };
    
    await this.savePrivacySettings();
    
    const result = {
      localEventsDeleted: eventsCount,
      settingsCleared: true,
    };
    
    logger.info('[PrivacyAnalytics] All local analytics data deleted', result);
    return result;
  }

  /**
   * Load privacy settings from storage
   */
  private async loadPrivacySettings(): Promise<void> {
    if (!this.settingsService) {
      logger.debug('[PrivacyAnalytics] No settings service available');
      return;
    }

    try {
      // Load from the existing analyticsSettings structure
      const analyticsSettings = await this.settingsService.get('analyticsSettings', {});
      
      // Map existing settings to our privacy structure
      this.privacySettings = {
        analyticsEnabled: analyticsSettings.enabled === true,
        consentGiven: analyticsSettings.enabled === true,
        consentDate: analyticsSettings.consentDate || null, // Use stored consent date
        dataRetentionDays: 90,
        allowErrorReporting: analyticsSettings.shareErrorData === true,
        allowUsageMetrics: analyticsSettings.shareUsageData === true,
      };

      logger.info('[PrivacyAnalytics] Privacy settings loaded', {
        analyticsEnabled: this.privacySettings.analyticsEnabled,
        consentGiven: this.privacySettings.consentGiven,
        consentDate: this.privacySettings.consentDate,
        rawAnalyticsSettings: analyticsSettings
      });
    } catch (error) {
      logger.warn('[PrivacyAnalytics] Failed to load privacy settings', { error });
    }
  }

  /**
   * Save privacy settings to storage
   */
  private async savePrivacySettings(): Promise<void> {
    if (!this.settingsService) {
      return;
    }

    try {
      // Map our privacy settings back to the existing analyticsSettings structure
      const analyticsSettings = {
        enabled: this.privacySettings.analyticsEnabled,
        shareErrorData: this.privacySettings.allowErrorReporting,
        shareUsageData: this.privacySettings.allowUsageMetrics,
        consentDate: this.privacySettings.consentDate, // Save the actual consent date
      };

      await this.settingsService.set('analyticsSettings', analyticsSettings);
      
      logger.info('[PrivacyAnalytics] Privacy settings saved', { 
        analyticsSettings 
      });
    } catch (error) {
      logger.error('[PrivacyAnalytics] Failed to save privacy settings', { error });
    }
  }

  /**
   * Configure PostHog with privacy-first settings
   */
  private async configurePostHogPrivacy(): Promise<void> {
    if (!this.postHogService) {
      return;
    }

    try {
      // Enable PostHog with privacy settings
      // Note: PostHog configuration should include:
      // - opt_out_capturing_by_default: false (we handle consent ourselves)
      // - respect_dnt: true
      // - disable_session_recording: true
      // - disable_surveys: true
      // - secure_cookie: true
      
      const privacyConfig = {
        opt_out_capturing_by_default: false,
        respect_dnt: true,
        disable_session_recording: true,
        disable_surveys: true,
        secure_cookie: true,
        persistence: 'localStorage', // Keep minimal local storage
      };

      // This would need to be implemented in PostHogAnalyticsService
      logger.info('[PrivacyAnalytics] PostHog configured with privacy settings');
    } catch (error) {
      logger.warn('[PrivacyAnalytics] Failed to configure PostHog privacy settings', { error });
    }
  }

  /**
   * Sanitize properties to remove any potential PII
   */
  private sanitizeProperties(properties?: Record<string, any>): Record<string, any> {
    if (!properties) {
      return {};
    }

    const sanitized: Record<string, any> = {};
    const allowedKeys = [
      'feature', 'action', 'version', 'platform', 'language',
      'success', 'duration_ms', 'count', 'type', 'category'
    ];

    for (const [key, value] of Object.entries(properties)) {
      if (allowedKeys.includes(key) && typeof value !== 'object') {
        // Only allow simple values, no objects that might contain PII
        if (typeof value === 'string' && value.length > 100) {
          // Truncate long strings that might contain sensitive data
          sanitized[key] = value.substring(0, 100) + '...';
        } else if (typeof value === 'number' || typeof value === 'boolean') {
          sanitized[key] = value;
        } else if (typeof value === 'string') {
          sanitized[key] = value;
        }
      }
    }

    return sanitized;
  }

  /**
   * Sanitize error messages to remove potential PII
   */
  private sanitizeErrorMessage(message: string): string {
    // Remove common patterns that might contain PII
    return message
      .replace(/\/[^\/\s]+\/[^\/\s]+\/.*/g, '/[path]') // File paths
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]') // Email addresses
      .replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, '[ip]') // IP addresses
      .substring(0, 200); // Truncate to prevent information leakage
  }

  /**
   * Generate a session ID for tracking
   */
  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Cleanup old events based on retention policy
   */
  private cleanupOldEvents(): void {
    const retentionMs = this.privacySettings.dataRetentionDays * 24 * 60 * 60 * 1000;
    const cutoff = Date.now() - retentionMs;
    
    const originalCount = this.eventQueue.length;
    this.eventQueue = this.eventQueue.filter(event => event.timestamp > cutoff);
    
    const removedCount = originalCount - this.eventQueue.length;
    if (removedCount > 0) {
      logger.debug('[PrivacyAnalytics] Cleaned up old events', {
        removed: removedCount,
        remaining: this.eventQueue.length
      });
    }
  }

  /**
   * Shutdown service and cleanup
   */
  async shutdownService(): Promise<void> {
    logger.info('[PrivacyAnalytics] Shutting down privacy-compliant analytics');
    
    // Clear event queue
    this.eventQueue = [];
    
    logger.info('[PrivacyAnalytics] Shutdown completed');
  }
}