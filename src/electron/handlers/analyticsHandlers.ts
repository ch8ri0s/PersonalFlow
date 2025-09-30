/**
 * Analytics Handlers for PostHog Integration
 * Handles analytics operations while respecting privacy and consent
 */

import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import type { Services } from '../../types/serviceManager';

/**
 * Register analytics IPC handlers
 */
export function registerAnalyticsHandlers(services: Services): void {
  logger.info('Registering analytics handlers...');

  // ===== ANALYTICS STATUS =====
  ipcMain.handle('analytics:getStatus', async () => {
    try {
      // Check if PostHog service is available and enabled
      const postHogService = services.postHogAnalyticsService;

      if (!postHogService) {
        return {
          success: true,
          data: {
            enabled: false,
            hasConsent: false,
            reason: 'Service not available'
          }
        };
      }

      // Check consent status through KG Consent entities
      const hasConsent = await checkConsentStatus(services, ['posthog_analytics', 'opik_observability']);

      return {
        success: true,
        data: {
          enabled: !!process.env.POSTHOG_API_KEY,
          hasConsent,
          userId: hasConsent ? await getUserId(services) : null
        }
      };
    } catch (error) {
      logger.error('Analytics status error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== PAGE TRACKING =====
  ipcMain.handle('analytics:page', async (_, params: {
    page: string;
    properties?: Record<string, any>;
  }) => {
    try {
      const postHogService = services.postHogAnalyticsService;

      if (!postHogService) {
        return { success: true, data: { tracked: false, reason: 'Service not available' } };
      }

      // Check consent before tracking
      const hasConsent = await checkConsentStatus(services, ['posthog_analytics']);

      if (!hasConsent) {
        return { success: true, data: { tracked: false, reason: 'No consent' } };
      }

      // Track page view through PostHog service
      const userId = await getUserId(services);

      if (userId && postHogService.trackPageView) {
        await postHogService.trackPageView(userId, params.page, params.properties);

        return {
          success: true,
          data: { tracked: true, page: params.page }
        };
      }

      return { success: true, data: { tracked: false, reason: 'No user ID' } };
    } catch (error) {
      logger.error('Analytics page tracking error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== EVENT TRACKING =====
  ipcMain.handle('analytics:track', async (_, params: {
    event: string;
    properties?: Record<string, any>;
  }) => {
    try {
      const postHogService = services.postHogAnalyticsService;

      if (!postHogService) {
        return { success: true, data: { tracked: false, reason: 'Service not available' } };
      }

      // Check consent before tracking
      const hasConsent = await checkConsentStatus(services, ['posthog_analytics']);

      if (!hasConsent) {
        return { success: true, data: { tracked: false, reason: 'No consent' } };
      }

      // Track event through PostHog service
      const userId = await getUserId(services);

      if (userId && postHogService.trackEvent) {
        await postHogService.trackEvent(userId, params.event, params.properties);

        return {
          success: true,
          data: { tracked: true, event: params.event }
        };
      }

      return { success: true, data: { tracked: false, reason: 'No user ID' } };
    } catch (error) {
      logger.error('Analytics event tracking error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== PRIVACY SETTINGS CONSENT =====
  ipcMain.handle('analytics:requestConsent', async (_, params: {
    analyticsEnabled: boolean;
    allowErrorReporting: boolean;
    allowUsageMetrics: boolean;
  }) => {
    try {
      const timestamp = new Date();

      // Update PostHog consent based on analytics enabled
      if (params.analyticsEnabled || params.allowErrorReporting || params.allowUsageMetrics) {
        await updateConsentEntity(services, 'posthog_analytics', true);
      } else {
        await updateConsentEntity(services, 'posthog_analytics', false);
      }

      // Update Opik consent (tied to error reporting/debugging)
      if (params.allowErrorReporting) {
        await updateConsentEntity(services, 'opik_observability', true);
      } else {
        await updateConsentEntity(services, 'opik_observability', false);
      }

      // Store detailed consent preferences
      await services.kgSettingsService?.set('analytics_consent_details', {
        analyticsEnabled: params.analyticsEnabled,
        allowErrorReporting: params.allowErrorReporting,
        allowUsageMetrics: params.allowUsageMetrics,
        timestamp: timestamp.toISOString()
      });

      logger.info(`Privacy settings consent updated: analytics=${params.analyticsEnabled}, errors=${params.allowErrorReporting}, usage=${params.allowUsageMetrics} at ${timestamp.toISOString()}`);

      return {
        success: true,
        data: {
          analyticsEnabled: params.analyticsEnabled,
          allowErrorReporting: params.allowErrorReporting,
          allowUsageMetrics: params.allowUsageMetrics,
          timestamp: timestamp.toISOString()
        }
      };
    } catch (error) {
      logger.error('Privacy settings consent error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== CONSENT MANAGEMENT =====
  ipcMain.handle('analytics:setConsent', async (_, params: { consent: boolean }) => {
    try {
      // Update consent entities for all analytics services
      const consentTypes = ['posthog_analytics', 'opik_observability'];

      for (const consentType of consentTypes) {
        await updateConsentEntity(services, consentType, params.consent);
      }

      // Also store as legacy KG setting for backwards compatibility
      await services.kgSettingsService?.set('analytics_consent', params.consent);

      logger.info(`Analytics consent ${params.consent ? 'granted' : 'revoked'} - timestamp: ${new Date().toISOString()}`);

      // If revoking consent, flush any pending events
      if (!params.consent) {
        if (services.postHogAnalyticsService?.flush) {
          await services.postHogAnalyticsService.flush();
        }
        if (services.opikService?.flush) {
          await services.opikService.flush();
        }
      }

      return {
        success: true,
        data: {
          consent: params.consent,
          timestamp: new Date().toISOString(),
          consentTypes: consentTypes
        }
      };
    } catch (error) {
      logger.error('Analytics consent error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  // ===== FLUSH EVENTS =====
  ipcMain.handle('analytics:flush', async () => {
    try {
      const postHogService = services.postHogAnalyticsService;

      if (postHogService?.flush) {
        await postHogService.flush();
        return { success: true, data: { flushed: true } };
      }

      return { success: true, data: { flushed: false, reason: 'Service not available' } };
    } catch (error) {
      logger.error('Analytics flush error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  });

  logger.info('Analytics handlers registered');
}

/**
 * Check consent status for analytics services
 * Checks Consent entities in the Knowledge Graph
 */
async function checkConsentStatus(services: Services, consentTypes: string[]): Promise<boolean> {
  try {
    if (!services.kgEntityService) {
      return false;
    }

    // Check if any of the specified consent types are granted
    for (const consentType of consentTypes) {
      const consents = await services.kgEntityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: consentType, granted: true }
      });

      if (consents.success && consents.data && consents.data.length > 0) {
        return true;
      }
    }

    return false;
  } catch (error) {
    logger.error('Failed to check consent status:', error as Error);
    return false;
  }
}

/**
 * Update or create a consent entity
 */
async function updateConsentEntity(services: Services, consentType: string, granted: boolean): Promise<void> {
  try {
    if (!services.kgEntityService) {
      return;
    }

    // Find existing consent entity
    const existingConsents = await services.kgEntityService.queryEntities({
      type: 'Consent',
      properties: { consent_type: consentType }
    });

    const timestamp = new Date();

    if (existingConsents.success && existingConsents.data && existingConsents.data.length > 0) {
      // Update existing consent
      const consent = existingConsents.data[0];
      await services.kgEntityService.updateEntity({
        id: consent.id,
        data: {
          granted,
          [granted ? 'granted_at' : 'revoked_at']: timestamp,
          [granted ? 'revoked_at' : 'granted_at']: granted ? undefined : consent.properties.granted_at,
          revoked_reason: granted ? undefined : 'User disabled analytics in privacy settings'
        }
      });
    } else {
      // Create new consent entity
      await services.kgEntityService.createEntity({
        type: 'Consent',
        data: {
          consent_type: consentType,
          granted,
          purpose: `Analytics and observability for ${consentType}`,
          granted_at: granted ? timestamp : undefined,
          revoked_at: granted ? undefined : timestamp,
          revocable: true,
          auto_granted: false,
          privacy_settings_linked: true,
          notice: `Privacy settings controlled consent for ${consentType}`
        }
      });
    }

    logger.info(`Consent ${granted ? 'granted' : 'revoked'} for ${consentType} at ${timestamp.toISOString()}`);
  } catch (error) {
    logger.error(`Failed to update consent entity for ${consentType}:`, error as Error);
    throw error;
  }
}

/**
 * Get user ID from KG user service
 */
async function getUserId(services: Services): Promise<string | null> {
  try {
    const userResult = await services.kgUserService?.getCurrent();
    return userResult?.success ? userResult.data?.id : null;
  } catch (error) {
    logger.error('Failed to get user ID for analytics:', error as Error);
    return null;
  }
}

/**
 * Cleanup analytics handlers
 */
export function cleanupAnalyticsHandlers(): void {
  const analyticsChannels = [
    'analytics:getStatus',
    'analytics:page',
    'analytics:track',
    'analytics:requestConsent',
    'analytics:setConsent',
    'analytics:flush'
  ];

  analyticsChannels.forEach(channel => {
    ipcMain.removeHandler(channel);
  });

  logger.info('Analytics handlers cleaned up');
}