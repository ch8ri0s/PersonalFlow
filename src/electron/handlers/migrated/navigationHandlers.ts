// SPDX-License-Identifier: EUPL-1.2
/**
 * Navigation IPC Handlers using Factory Pattern
 * Story 3.8: Recent and Frequent Navigation
 *
 * Provides IPC endpoints for navigation tracking:
 * - Track entity visits
 * - Get recent entities
 * - Get frequent entities
 * - Clear history
 * - Remove specific entry
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { NavigationHandlerServices } from './navigation-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerNavigationHandlers(
  factory: IPCHandlerFactory,
  services: NavigationHandlerServices
): void {
  // Track Visit
  factory.register({
    channel: 'navigation:trackVisit',
    schema: schemas.navigation.trackVisit,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Tracking navigation visit', params);
      const navigationService = services.navigationTrackingService;
      if (!navigationService) {
        return {
          success: false,
          error: 'Navigation tracking service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await navigationService.trackVisit(
        params.entity_id,
        params.entity_type,
        params.entity_name
      );
    },
  });

  // Get Recent Entities
  factory.register({
    channel: 'navigation:getRecent',
    schema: schemas.navigation.getRecent,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting recent navigation entries', params);
      const navigationService = services.navigationTrackingService;
      if (!navigationService) {
        return {
          success: false,
          error: 'Navigation tracking service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await navigationService.getRecent(
        params?.limit,
        params?.entity_type
      );
    },
  });

  // Get Frequent Entities
  factory.register({
    channel: 'navigation:getFrequent',
    schema: schemas.navigation.getFrequent,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting frequent navigation entries', params);
      const navigationService = services.navigationTrackingService;
      if (!navigationService) {
        return {
          success: false,
          error: 'Navigation tracking service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await navigationService.getFrequent(
        params?.limit,
        params?.entity_type
      );
    },
  });

  // Clear History
  factory.register({
    channel: 'navigation:clearHistory',
    schema: schemas.navigation.clearHistory,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      logger.info('Clearing navigation history');
      const navigationService = services.navigationTrackingService;
      if (!navigationService) {
        return {
          success: false,
          error: 'Navigation tracking service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await navigationService.clearHistory();
    },
  });

  // Remove Entry
  factory.register({
    channel: 'navigation:removeEntry',
    schema: schemas.navigation.removeEntry,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Removing navigation entry', params);
      const navigationService = services.navigationTrackingService;
      if (!navigationService) {
        return {
          success: false,
          error: 'Navigation tracking service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return await navigationService.removeEntry(params.entity_id);
    },
  });

  logger.info('Navigation handlers registered with factory');
}
