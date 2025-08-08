import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { createSuccessResult } from '../../utils/ipcErrorHandler';

/**
 * Register analytics-related IPC handlers using HandlerFactory pattern
 * Provides secure access to analytics functionality from the renderer
 */
export function registerAnalyticsHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];
  logger.info('Registering analytics handlers');

  // Enable analytics with user consent
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:enable',
      async (apiKey?: string, host?: string) => {
        logger.info('Analytics enable request received');
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          throw new Error('Analytics service not available');
        }

        await analyticsService.enableAnalytics(apiKey, host);
        return createSuccessResult(undefined, 'Analytics enabled successfully');
      },
      {
        context: 'Analytics Handler',
        operation: 'Enable Analytics',
      }
    )
  );

  // Disable analytics and clear data
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:disable',
      async () => {
        logger.info('Analytics disable request received');
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          throw new Error('Analytics service not available');
        }

        await analyticsService.disableAnalytics();
        return createSuccessResult(
          undefined,
          'Analytics disabled successfully'
        );
      },
      {
        context: 'Analytics Handler',
        operation: 'Disable Analytics',
      }
    )
  );

  // Track an analytics event
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:track',
      async (eventName: string, properties?: Record<string, any>) => {
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          // Silently return success if analytics service is not available
          return createSuccessResult(
            undefined,
            'Analytics service not available'
          );
        }

        await analyticsService.track(eventName, properties);
        logger.debug('Analytics event tracked:', { event: eventName });
        return createSuccessResult(undefined, 'Event tracked successfully');
      },
      {
        context: 'Analytics Handler',
        operation: 'Track Event',
        requiredParams: ['eventName'],
      }
    )
  );

  // Identify a user
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:identify',
      async (userId?: string, properties?: Record<string, any>) => {
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createSuccessResult(
            undefined,
            'Analytics service not available'
          );
        }

        await analyticsService.identify(userId, properties);
        logger.debug('User identified:', { userId });
        return createSuccessResult(undefined, 'User identified successfully');
      },
      {
        context: 'Analytics Handler',
        operation: 'Identify User',
      }
    )
  );

  // Track page view
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:page',
      async (pageName: string, properties?: Record<string, any>) => {
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createSuccessResult(
            undefined,
            'Analytics service not available'
          );
        }

        await analyticsService.page(pageName, properties);
        logger.debug('Page view tracked:', { page: pageName });
        return createSuccessResult(undefined, 'Page view tracked successfully');
      },
      {
        context: 'Analytics Handler',
        operation: 'Track Page View',
        requiredParams: ['pageName'],
      }
    )
  );

  // Track error
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:trackError',
      async (errorData: {
        error: { name: string; message: string; stack?: string };
        context?: Record<string, any>;
        userId?: string;
        service?: string;
        action?: string;
      }) => {
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createSuccessResult(
            undefined,
            'Analytics service not available'
          );
        }

        // Convert plain object back to Error for the service
        const error = new Error(errorData.error.message);
        error.name = errorData.error.name;
        if (errorData.error.stack) {
          error.stack = errorData.error.stack;
        }

        await analyticsService.trackError({
          error,
          context: errorData.context,
          userId: errorData.userId,
          service: errorData.service,
          action: errorData.action,
        });

        logger.debug('Error tracked in analytics:', {
          errorName: error.name,
          service: errorData.service,
        });

        return createSuccessResult(undefined, 'Error tracked successfully');
      },
      {
        context: 'Analytics Handler',
        operation: 'Track Error',
        requiredParams: ['errorData'],
      }
    )
  );

  // Get analytics status
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:getStatus',
      async () => {
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createSuccessResult({
            enabled: false,
            userId: null,
            sessionId: '',
          });
        }

        const status = analyticsService.getStatus();
        logger.debug('Analytics status requested:', status);
        return createSuccessResult(status);
      },
      {
        context: 'Analytics Handler',
        operation: 'Get Analytics Status',
      }
    )
  );

  // Flush pending analytics events
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'analytics:flush',
      async () => {
        const services = getServices();
        const analyticsService = services.analyticsService;

        if (!analyticsService) {
          return createSuccessResult(
            undefined,
            'Analytics service not available'
          );
        }

        await analyticsService.flush();
        logger.debug('Analytics events flushed');
        return createSuccessResult(
          undefined,
          'Analytics events flushed successfully'
        );
      },
      {
        context: 'Analytics Handler',
        operation: 'Flush Analytics',
      }
    )
  );

  logger.info('Analytics handlers registered successfully', {
    eventCount: registeredEvents.length,
    events: registeredEvents,
  });

  return registeredEvents;
}

/**
 * Unregister analytics handlers
 */
export function unregisterAnalyticsHandlers(ipcMain: IpcMain): void {
  const handlers = [
    'analytics:enable',
    'analytics:disable',
    'analytics:track',
    'analytics:identify',
    'analytics:page',
    'analytics:trackError',
    'analytics:getStatus',
    'analytics:flush',
  ];

  handlers.forEach((handler) => {
    ipcMain.removeAllListeners(handler);
  });

  logger.info('Analytics handlers unregistered');
}
