// SPDX-License-Identifier: EUPL-1.2
/**
 * Analytics IPC Handlers using Factory Pattern
 * Story 28.3: page/track use PostHogService.isClientLoaded() for O(1) consent check.
 * getStatus delegates to TelemetryService. PostHogService is a dumb pipe.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { getSharedTelemetryService } from './privacyHandlers';

export function registerAnalyticsHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // Analytics: Get Status — delegates to TelemetryService (single consent authority)
  factory.register({
    channel: 'analytics:getStatus',
    schema: schemas.analytics.getStatus,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (): Promise<any> => {
      const svc = await getSharedTelemetryService();
      const result = await svc.getTelemetryStatus();
      if (!result.success) {
        return {
          success: true,
          data: { enabled: false, providerConfigured: false },
        };
      }
      return {
        success: true,
        data: {
          enabled: result.data!.enabled,
          providerConfigured: result.data!.provider_configured,
        },
      };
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
      if (!postHogService?.isClientLoaded()) {
        return {
          success: true,
          data: { tracked: false, reason: 'telemetry_disabled' },
        };
      }

      postHogService.capture('$pageview', {
        $current_url: params.page,
        ...params.properties,
      });

      return {
        success: true,
        data: { tracked: true, page: params.page },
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
      // O(1) consent check via client loaded state
      if (!postHogService?.isClientLoaded()) {
        return {
          success: true,
          data: { tracked: false, reason: 'telemetry_disabled' },
        };
      }

      postHogService.capture(params.event, params.properties);

      return {
        success: true,
        data: { tracked: true, event: params.event },
      };
    },
  });

  // Analytics: Flush Events
  factory.register({
    channel: 'analytics:flush',
    schema: schemas.analytics.flush,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (): Promise<any> => {
      return {
        success: true,
        data: {
          flushed: false,
          reason: 'Flush not supported in dumb pipe mode',
        },
      };
    },
  });

  logger.info('Analytics handlers registered with factory');
}
