// SPDX-License-Identifier: EUPL-1.2
/**
 * Analytics IPC Handlers using Factory Pattern
 * Story 28.3: page/track use PostHogService.isClientLoaded() for O(1) consent check.
 * getStatus delegates to TelemetryService. PostHogService is a dumb pipe.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { AnalyticsHandlerServices } from './analytics-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { getSharedTelemetryService } from './privacyHandlers';
import {
  redactPagePath,
  sanitizeAnalyticsProperties,
} from '../../../services/kg/privacy/analyticsPayloadSanitizer';

export function registerAnalyticsHandlers(
  factory: IPCHandlerFactory,
  services: AnalyticsHandlerServices
): void {
  // Analytics: Get Status — delegates to TelemetryService (single consent authority)
  factory.register({
    channel: 'analytics:getStatus',
    schema: schemas.analytics.getStatus,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (): Promise<any> => {
      try {
        const svc = await getSharedTelemetryService();
        const result = await svc.getTelemetryStatus();
        if (!result.success) {
          return {
            success: false,
            error: result.error || 'Failed to get telemetry status',
          };
        }
        return {
          success: true,
          data: {
            enabled: result.data!.enabled,
            providerConfigured: result.data!.provider_configured,
          },
        };
      } catch (error) {
        logger.error('Failed to get telemetry status', error as Error);
        return {
          success: false,
          error: (error as Error).message,
        };
      }
    },
  });

  // Analytics: Track Page View
  factory.register({
    channel: 'analytics:page',
    schema: schemas.analytics.page,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params): Promise<any> => {
      const postHogService = services.postHogAnalyticsService;
      // O(1) consent check: TelemetryService controls start/stop lifecycle,
      // so isClientLoaded() being true means consent was granted and PostHog started.
      // This avoids a DB round-trip on every page view — the client is only loaded
      // when TelemetryService has confirmed consent and called PostHogService.start().
      if (!postHogService?.isClientLoaded()) {
        return {
          success: true,
          data: { tracked: false, reason: 'provider_not_active' },
        };
      }

      // Redact record ids from the route and drop any free-text property —
      // the consent notice promises no contact data ever leaves the app.
      const page = redactPagePath(params.page);
      postHogService.capture('$pageview', {
        $current_url: page,
        $pathname: page,
        ...sanitizeAnalyticsProperties(params.properties),
      });

      return {
        success: true,
        data: { tracked: true, page },
      };
    },
  });

  // Analytics: Track Event
  factory.register({
    channel: 'analytics:track',
    schema: schemas.analytics.track,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params): Promise<any> => {
      const postHogService = services.postHogAnalyticsService;
      // O(1) consent check via client loaded state (no DB round-trip)
      if (!postHogService?.isClientLoaded()) {
        return {
          success: true,
          data: { tracked: false, reason: 'provider_not_active' },
        };
      }

      // Deny-by-default property filter: renderer call sites spread arbitrary
      // metadata, so PII is stripped here rather than trusted upstream.
      postHogService.capture(
        params.event,
        sanitizeAnalyticsProperties(params.properties)
      );

      return {
        success: true,
        data: { tracked: true, event: params.event },
      };
    },
  });

  // Analytics: Flush Events — forward to PostHogService.flush()
  factory.register({
    channel: 'analytics:flush',
    schema: schemas.analytics.flush,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (): Promise<any> => {
      const postHogService = services.postHogAnalyticsService;
      if (!postHogService) {
        return {
          success: true,
          data: { flushed: false, reason: 'analytics_service_not_available' },
        };
      }
      try {
        await postHogService.flush();
        return {
          success: true,
          data: { flushed: true },
        };
      } catch (error) {
        logger.error('Analytics flush failed', error as Error);
        return {
          success: true,
          data: {
            flushed: false,
            reason: error instanceof Error ? error.message : 'flush_failed',
          },
        };
      }
    },
  });

  logger.info('Analytics handlers registered with factory');
}
