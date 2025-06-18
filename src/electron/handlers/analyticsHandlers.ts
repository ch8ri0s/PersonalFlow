import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { AnalyticsService } from '../../services/AnalyticsService';

/**
 * Register analytics-related IPC handlers
 * Provides secure access to analytics functionality from the renderer
 */
export function registerAnalyticsHandlers(): void {
  logger.info('Registering analytics handlers');

  /**
   * Enable analytics with user consent
   */
  ipcMain.handle('analytics:enable', async (event, apiKey?: string, host?: string) => {
    try {
      logger.info('Analytics enable request received');
      const services = getServices();
      const analyticsService = services.analyticsService as AnalyticsService;
      
      if (!analyticsService) {
        logger.warn('Analytics service not available');
        return { success: false, error: 'Analytics service not available' };
      }

      const result = await analyticsService.enableAnalytics(apiKey, host);
      logger.info('Analytics enable result:', { success: result.success });
      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error enabling analytics:', { error: errorMessage });
      return { success: false, error: errorMessage };
    }
  });

  /**
   * Disable analytics and clear data
   */
  ipcMain.handle('analytics:disable', async (event) => {
    try {
      logger.info('Analytics disable request received');
      const services = getServices();
      const analyticsService = services.analyticsService as AnalyticsService;
      
      if (!analyticsService) {
        logger.warn('Analytics service not available');
        return { success: false, error: 'Analytics service not available' };
      }

      const result = await analyticsService.disableAnalytics();
      logger.info('Analytics disable result:', { success: result.success });
      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error disabling analytics:', { error: errorMessage });
      return { success: false, error: errorMessage };
    }
  });

  /**
   * Track an analytics event
   */
  ipcMain.handle('analytics:track', async (event, eventName: string, properties?: Record<string, any>) => {
    try {
      const services = getServices();
      const analyticsService = services.analyticsService as AnalyticsService;
      
      if (!analyticsService) {
        // Silently fail if analytics service is not available
        return;
      }

      await analyticsService.track(eventName, properties);
      logger.debug('Analytics event tracked:', { event: eventName });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warn('Error tracking analytics event:', { 
        event: eventName, 
        error: errorMessage 
      });
      // Don't throw - analytics should never break the app
    }
  });

  /**
   * Identify a user
   */
  ipcMain.handle('analytics:identify', async (event, userId?: string, properties?: Record<string, any>) => {
    try {
      const services = getServices();
      const analyticsService = services.analyticsService as AnalyticsService;
      
      if (!analyticsService) {
        return;
      }

      await analyticsService.identify(userId, properties);
      logger.debug('User identified:', { userId });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warn('Error identifying user:', { 
        userId, 
        error: errorMessage 
      });
    }
  });

  /**
   * Track page view
   */
  ipcMain.handle('analytics:page', async (event, pageName: string, properties?: Record<string, any>) => {
    try {
      const services = getServices();
      const analyticsService = services.analyticsService as AnalyticsService;
      
      if (!analyticsService) {
        return;
      }

      await analyticsService.page(pageName, properties);
      logger.debug('Page view tracked:', { page: pageName });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warn('Error tracking page view:', { 
        page: pageName, 
        error: errorMessage 
      });
    }
  });

  /**
   * Track error
   */
  ipcMain.handle('analytics:trackError', async (event, errorData: {
    error: { name: string; message: string; stack?: string };
    context?: Record<string, any>;
    userId?: string;
    service?: string;
    action?: string;
  }) => {
    try {
      const services = getServices();
      const analyticsService = services.analyticsService as AnalyticsService;
      
      if (!analyticsService) {
        return;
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
        action: errorData.action
      });
      
      logger.debug('Error tracked in analytics:', { 
        errorName: error.name, 
        service: errorData.service 
      });
    } catch (trackingError) {
      const errorMessage = trackingError instanceof Error ? trackingError.message : String(trackingError);
      logger.warn('Error tracking error in analytics:', { 
        originalError: errorData.error.message,
        trackingError: errorMessage 
      });
    }
  });

  /**
   * Get analytics status
   */
  ipcMain.handle('analytics:getStatus', async (event) => {
    try {
      const services = getServices();
      const analyticsService = services.analyticsService as AnalyticsService;
      
      if (!analyticsService) {
        return { enabled: false, userId: null, sessionId: null };
      }

      const status = analyticsService.getStatus();
      logger.debug('Analytics status requested:', status);
      return status;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warn('Error getting analytics status:', { error: errorMessage });
      return { enabled: false, userId: null, sessionId: null };
    }
  });

  /**
   * Flush pending analytics events
   */
  ipcMain.handle('analytics:flush', async (event) => {
    try {
      const services = getServices();
      const analyticsService = services.analyticsService as AnalyticsService;
      
      if (!analyticsService) {
        return;
      }

      await analyticsService.flush();
      logger.debug('Analytics events flushed');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warn('Error flushing analytics events:', { error: errorMessage });
    }
  });

  logger.info('Analytics handlers registered successfully');
}

/**
 * Unregister analytics handlers
 */
export function unregisterAnalyticsHandlers(): void {
  const handlers = [
    'analytics:enable',
    'analytics:disable',
    'analytics:track',
    'analytics:identify', 
    'analytics:page',
    'analytics:trackError',
    'analytics:getStatus',
    'analytics:flush'
  ];

  handlers.forEach(handler => {
    ipcMain.removeAllListeners(handler);
  });

  logger.info('Analytics handlers unregistered');
}