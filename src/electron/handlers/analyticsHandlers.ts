import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import { z } from 'zod';

/**
 * Register privacy-compliant analytics-related IPC handlers
 * Provides secure access to privacy-first analytics functionality from the renderer
 */
export function registerAnalyticsHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];
  logger.info('Registering privacy-compliant analytics handlers');

  const ConsentSchema = z.tuple([
    z.object({
      analyticsEnabled: z.boolean(),
      allowErrorReporting: z.boolean(),
      allowUsageMetrics: z.boolean(),
    }).strict(),
  ]);
  const TrackUsageSchema = z.tuple([
    z.string().min(1),
    z.record(z.string(), z.any()).optional(),
  ]);
  const TrackErrorSchema = z.tuple([
    z.object({
      name: z.string(),
      message: z.string(),
      stack: z.string().optional(),
    }).strict(),
    z.record(z.string(), z.any()).optional(),
  ]);

  // Request user consent for analytics
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:requestConsent',
      async (consent: { analyticsEnabled: boolean; allowErrorReporting: boolean; allowUsageMetrics: boolean }) => {
        logger.info('Analytics consent request received', consent);
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createErrorResult(
            new Error('Analytics service not available'),
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Analytics service not initialized'
          );
        }

        try {
          const result = await analyticsService.requestConsent(consent);
          return createSuccessResult(result, 'Consent processed successfully');
        } catch (error) {
          logger.error('Failed to process analytics consent', { error, consent });
          return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Failed to process consent');
        }
      },
      {
        context: 'Analytics Handler',
        operation: 'Request user consent for analytics collection',
        schema: ConsentSchema
      }
    )
  );

  // Revoke analytics consent
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:revokeConsent',
      async () => {
        logger.info('Analytics consent revocation requested');
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createErrorResult(
            new Error('Analytics service not available'),
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Analytics service not initialized'
          );
        }

        try {
          const result = await analyticsService.revokeConsent();
          return createSuccessResult(result, 'Consent revoked and data cleared');
        } catch (error) {
          logger.error('Failed to revoke analytics consent', { error });
          return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Failed to revoke consent');
        }
      },
      {
        context: 'Analytics Handler',
        operation: 'Revoke analytics consent and delete data'
      }
    )
  );

  // Track usage event
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:trackUsage',
      async (event: string, properties?: Record<string, any>) => {
        logger.debug('Analytics usage tracking requested', { event });
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createErrorResult(
            new Error('Analytics service not available'),
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Analytics service not initialized'
          );
        }

        try {
          await analyticsService.trackUsage(event, properties);
          return createSuccessResult(true, 'Usage event tracked');
        } catch (error) {
          logger.error('Failed to track usage event', { error, event });
          return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Failed to track usage');
        }
      },
      {
        context: 'Analytics Handler',
        operation: 'Track user activity event',
        schema: TrackUsageSchema
      }
    )
  );

  // Track error
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:trackError',
      async (errorObj: { name: string; message: string; stack?: string }, context?: Record<string, any>) => {
        logger.debug('Analytics error tracking requested', { error: errorObj });
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createErrorResult(
            new Error('Analytics service not available'),
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Analytics service not initialized'
          );
        }

        try {
          // Convert error object to Error instance
          const error = new Error(errorObj.message);
          error.name = errorObj.name;
          if (errorObj.stack) {
            error.stack = errorObj.stack;
          }

          await analyticsService.trackError(error, context);
          return createSuccessResult(true, 'Error tracked');
        } catch (error) {
          logger.error('Failed to track error', { error, errorObj });
          return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Failed to track error');
        }
      },
      {
        context: 'Analytics Handler',
        operation: 'Track application error',
        schema: TrackErrorSchema
      }
    )
  );

  // Get privacy settings
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:getPrivacySettings',
      async () => {
        logger.debug('Analytics privacy settings requested');
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createErrorResult(
            new Error('Analytics service not available'),
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Analytics service not initialized'
          );
        }

        try {
          const settings = analyticsService.getPrivacySettings();
          return createSuccessResult(settings, 'Privacy settings retrieved');
        } catch (error) {
          logger.error('Failed to get privacy settings', { error });
          return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Failed to get settings');
        }
      },
      {
        context: 'Analytics Handler',
        operation: 'Get current privacy settings'
      }
    )
  );

  // Get analytics status
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:getStatus',
      async () => {
        logger.debug('Analytics status requested');
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createErrorResult(
            new Error('Analytics service not available'),
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Analytics service not initialized'
          );
        }

        try {
          const status = analyticsService.getAnalyticsStatus();
          return createSuccessResult(status, 'Analytics status retrieved');
        } catch (error) {
          logger.error('Failed to get analytics status', { error });
          return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Failed to get status');
        }
      },
      {
        context: 'Analytics Handler',
        operation: 'Get current analytics status'
      }
    )
  );

  // Delete all analytics data
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:deleteAllData',
      async () => {
        logger.info('Analytics data deletion requested');
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createErrorResult(
            new Error('Analytics service not available'),
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Analytics service not initialized'
          );
        }

        try {
          const result = await analyticsService.deleteAllData();
          return createSuccessResult(result, 'All analytics data deleted');
        } catch (error) {
          logger.error('Failed to delete analytics data', { error });
          return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Failed to delete data');
        }
      },
      {
        context: 'Analytics Handler',
        operation: 'Delete all stored analytics data'
      }
    )
  );

  // Check if user has given consent
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:hasConsent',
      async () => {
        logger.debug('Analytics consent check requested');
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createErrorResult(
            new Error('Analytics service not available'),
            IpcErrorCode.SERVICE_UNAVAILABLE,
            'Analytics service not initialized'
          );
        }

        try {
          const hasConsent = analyticsService.hasConsent();
          return createSuccessResult(hasConsent, 'Consent status retrieved');
        } catch (error) {
          logger.error('Failed to check consent status', { error });
          return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Failed to check consent');
        }
      },
      {
        context: 'Analytics Handler',
        operation: 'Check if user has given analytics consent'
      }
    )
  );

  logger.info(`Registered ${registeredEvents.length} privacy-compliant analytics handlers`);
  return registeredEvents;
}