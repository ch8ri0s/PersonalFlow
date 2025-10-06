/**
 * Analytics IPC Handlers using Factory Pattern
 * Migrated from analyticsHandlers.ts with Zod validation and rate limiting
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

/* eslint-disable max-lines-per-function, complexity */
export function registerAnalyticsHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Analytics: Get Status
  factory.register({
    channel: 'analytics:getStatus',
    schema: schemas.analytics.getStatus,
    rateLimit: { maxRequests: 200, windowMs: 60000 }, // 200 per minute
    handler: async (): Promise<any> => {
      const postHogService = services.postHogAnalyticsService;

      if (!postHogService) {
        return {
          success: true,
          data: {
            enabled: false,
            hasConsent: false,
            reason: 'Service not available',
          },
        };
      }

      // Check consent status through KG Consent entities
      const hasConsent = await checkConsentStatus(services, [
        'posthog_analytics',
        'opik_observability',
      ]);

      return {
        success: true,
        data: {
          enabled: !!process.env.POSTHOG_API_KEY,
          hasConsent,
          userId: hasConsent ? await getUserId(services) : null,
        },
      };
    },
  });

  // Analytics: Track Page View
  factory.register({
    channel: 'analytics:page',
    schema: schemas.analytics.page,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params): Promise<any> => {
      const postHogService = services.postHogAnalyticsService;

      if (!postHogService) {
        return {
          success: true,
          data: { tracked: false, reason: 'Service not available' },
        };
      }

      // Check consent before tracking
      const hasConsent = await checkConsentStatus(services, [
        'posthog_analytics',
      ]);

      if (!hasConsent) {
        return {
          success: true,
          data: { tracked: false, reason: 'No consent' },
        };
      }

      // Track page view through PostHog service
      const userId = await getUserId(services);

      if (userId && postHogService.trackPageView) {
        await postHogService.trackPageView(
          userId,
          params.page,
          params.properties
        );

        return {
          success: true,
          data: { tracked: true, page: params.page },
        };
      }

      return { success: true, data: { tracked: false, reason: 'No user ID' } };
    },
  });

  // Analytics: Track Event
  factory.register({
    channel: 'analytics:track',
    schema: schemas.analytics.track,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params): Promise<any> => {
      const postHogService = services.postHogAnalyticsService;

      if (!postHogService) {
        return {
          success: true,
          data: { tracked: false, reason: 'Service not available' },
        };
      }

      // Check consent before tracking
      const hasConsent = await checkConsentStatus(services, [
        'posthog_analytics',
      ]);

      if (!hasConsent) {
        return {
          success: true,
          data: { tracked: false, reason: 'No consent' },
        };
      }

      // Track event through PostHog service
      const userId = await getUserId(services);

      if (userId && postHogService.trackEvent) {
        await postHogService.trackEvent(
          userId,
          params.event,
          params.properties
        );

        return {
          success: true,
          data: { tracked: true, event: params.event },
        };
      }

      return { success: true, data: { tracked: false, reason: 'No user ID' } };
    },
  });

  // Analytics: Request Privacy Settings Consent
  factory.register({
    channel: 'analytics:requestConsent',
    schema: schemas.analytics.requestConsent,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async (params) => {
      const timestamp = new Date();

      // Update PostHog consent based on analytics enabled
      if (
        params.analyticsEnabled ||
        params.allowErrorReporting ||
        params.allowUsageMetrics
      ) {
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
        timestamp: timestamp.toISOString(),
      });

      logger.info(
        `Privacy settings consent updated: analytics=${params.analyticsEnabled}, errors=${params.allowErrorReporting}, usage=${params.allowUsageMetrics}`
      );

      return {
        success: true,
        data: {
          analyticsEnabled: params.analyticsEnabled,
          allowErrorReporting: params.allowErrorReporting,
          allowUsageMetrics: params.allowUsageMetrics,
          timestamp: timestamp.toISOString(),
        },
      };
    },
  });

  // Analytics: Set Consent
  factory.register({
    channel: 'analytics:setConsent',
    schema: schemas.analytics.setConsent,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async (params) => {
      // Update consent entities for all analytics services
      const consentTypes = ['posthog_analytics', 'opik_observability'];

      for (const consentType of consentTypes) {
        await updateConsentEntity(services, consentType, params.consent);
      }

      // Also store as legacy KG setting for backwards compatibility
      await services.kgSettingsService?.set(
        'analytics_consent',
        params.consent
      );

      logger.info(
        `Analytics consent ${params.consent ? 'granted' : 'revoked'}`
      );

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
          consentTypes: consentTypes,
        },
      };
    },
  });

  // Analytics: Flush Events
  factory.register({
    channel: 'analytics:flush',
    schema: schemas.analytics.flush,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (): Promise<any> => {
      const postHogService = services.postHogAnalyticsService;

      if (postHogService?.flush) {
        await postHogService.flush();
        return { success: true, data: { flushed: true } };
      }

      return {
        success: true,
        data: { flushed: false, reason: 'Service not available' },
      };
    },
  });

  logger.info('Analytics handlers registered with factory');
}

/**
 * Check consent status for analytics services
 * Checks Consent entities in the Knowledge Graph
 */
async function checkConsentStatus(
  services: Services,
  consentTypes: string[]
): Promise<boolean> {
  try {
    if (!services.kgEntityService) {
      return false;
    }

    // Check if any of the specified consent types are granted
    for (const consentType of consentTypes) {
      const consents = await services.kgEntityService.queryEntities({
        type: 'Consent',
        properties: { consent_type: consentType, granted: true },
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
// eslint-disable-next-line sonarjs/cognitive-complexity
async function updateConsentEntity(
  services: Services,
  consentType: string,
  granted: boolean
): Promise<void> {
  try {
    if (!services.kgEntityService) {
      return;
    }

    // Find existing consent entity
    const existingConsents = await services.kgEntityService.queryEntities({
      type: 'Consent',
      properties: { consent_type: consentType },
    });

    const timestamp = new Date();

    if (
      existingConsents.success &&
      existingConsents.data &&
      existingConsents.data.length > 0
    ) {
      // Update existing consent
      const consent = existingConsents.data[0];
      await services.kgEntityService.updateEntity({
        id: consent.id,
        data: {
          granted,
          [granted ? 'granted_at' : 'revoked_at']: timestamp,
          [granted ? 'revoked_at' : 'granted_at']: granted
            ? undefined
            : consent.properties.granted_at,
          revoked_reason: granted
            ? undefined
            : 'User disabled analytics in privacy settings',
        },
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
          notice: `Privacy settings controlled consent for ${consentType}`,
        },
      });
    }

    logger.info(
      `Consent ${granted ? 'granted' : 'revoked'} for ${consentType}`
    );
  } catch (error) {
    logger.error(
      `Failed to update consent entity for ${consentType}:`,
      error as Error
    );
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
