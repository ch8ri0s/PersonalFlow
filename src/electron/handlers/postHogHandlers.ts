import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import {
  withErrorHandling,
  withServiceCall,
  createSuccessResult,
  createErrorResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';

/**
 * Register PostHog analytics-related IPC handlers
 */
export function registerPostHogHandlers(): void {
  logger.info('Registering PostHog handlers');

  /**
   * Track an analytics event
   */
  ipcMain.handle('posthog:trackEvent', withErrorHandling(async (event, eventName: string, properties?: Record<string, any>) => {
    logger.info('[PostHog Handler] Track event request received', { 
      eventName, 
      properties,
      propertiesKeys: properties ? Object.keys(properties) : [],
      sender: event.sender.id
    });
    
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    if (!postHogService) {
      logger.warn('[PostHog Handler] Service not available', { eventName });
      return createErrorResult('PostHog service not available', IpcErrorCode.SERVICE_UNAVAILABLE);
    }

    const result = await withServiceCall(
      'PostHogAnalyticsService',
      postHogService,
      () => postHogService!.trackEvent(eventName, properties),
      { operation: 'track event' }
    );

    logger.info('[PostHog Handler] Track event result', { 
      eventName, 
      success: result.success,
      error: result.error
    });

    return result;
  }, { context: 'PostHog Handler', operation: 'Track Event' }));

  /**
   * Track a page view
   */
  ipcMain.handle('posthog:trackPageView', withErrorHandling(async (event, url: string, properties?: Record<string, any>) => {
    logger.info('[PostHog Handler] Track page view request received', { 
      url, 
      properties,
      propertiesKeys: properties ? Object.keys(properties) : [],
      sender: event.sender.id
    });
    
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    if (!postHogService) {
      logger.warn('[PostHog Handler] Service not available for page view', { url });
      return createErrorResult('PostHog service not available', IpcErrorCode.SERVICE_UNAVAILABLE);
    }

    const result = await withServiceCall(
      'PostHogAnalyticsService',
      postHogService,
      () => postHogService!.trackPageView(url, properties),
      { operation: 'track page view' }
    );

    logger.info('[PostHog Handler] Track page view result', { 
      url, 
      success: result.success,
      error: result.error
    });

    return result;
  }, { context: 'PostHog Handler', operation: 'Track Page View' }));

  /**
   * Identify a user
   */
  ipcMain.handle('posthog:identifyUser', withErrorHandling(async (event, userId: string, properties?: Record<string, any>) => {
    logger.debug('PostHog identify user request received', { userId });
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    return await withServiceCall(
      'PostHogAnalyticsService',
      postHogService,
      () => postHogService!.identifyUser(userId, properties),
      { operation: 'identify user' }
    );
  }, { context: 'PostHog Handler', operation: 'Identify User' }));

  /**
   * Set organization context
   */
  ipcMain.handle('posthog:setOrganizationContext', withErrorHandling(async (event, organizationId: string, properties?: Record<string, any>) => {
    logger.debug('PostHog set organization context request received', { organizationId });
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    return await withServiceCall(
      'PostHogAnalyticsService',
      postHogService,
      () => postHogService!.setOrganizationContext(organizationId, properties),
      { operation: 'set organization context' }
    );
  }, { context: 'PostHog Handler', operation: 'Set Organization Context' }));

  /**
   * Check if analytics/PostHog is enabled
   */
  ipcMain.handle('posthog:isFeatureEnabled', withErrorHandling(async (event) => {
    logger.debug('PostHog feature enabled check request received');
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    return await withServiceCall(
      'PostHogAnalyticsService',
      postHogService,
      () => postHogService!.isFeatureEnabled(),
      { operation: 'check if feature enabled' }
    );
  }, { context: 'PostHog Handler', operation: 'Check Feature Enabled' }));

  /**
   * Track batch events
   */
  ipcMain.handle('posthog:trackBatch', withErrorHandling(async (event, events: Array<{ event: string; properties?: Record<string, any> }>) => {
    logger.debug('PostHog track batch request received', { eventCount: events.length });
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    return await withServiceCall(
      'PostHogAnalyticsService',
      postHogService,
      () => postHogService!.trackBatch(events),
      { operation: 'track batch events' }
    );
  }, { context: 'PostHog Handler', operation: 'Track Batch' }));

  /**
   * Flush analytics data
   */
  ipcMain.handle('posthog:flush', withErrorHandling(async (event) => {
    logger.debug('PostHog flush request received');
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    return await withServiceCall(
      'PostHogAnalyticsService',
      postHogService,
      () => postHogService!.flush(),
      { operation: 'flush analytics' }
    );
  }, { context: 'PostHog Handler', operation: 'Flush' }));

  /**
   * Get PostHog service status
   */
  ipcMain.handle('posthog:getStatus', withErrorHandling(async (event) => {
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    if (!postHogService) {
      return createSuccessResult({
        available: false,
        initialized: false,
        enabled: false
      });
    }

    try {
      // Use the service's isFeatureEnabled method to get the actual state
      const enabledResult = await postHogService.isFeatureEnabled();
      const enabled = enabledResult.success ? enabledResult.data : false;
      
      logger.info('[PostHog Handler] PostHog service status', {
        available: true,
        initialized: true,
        enabled: enabled,
        enabledResultSuccess: enabledResult.success
      });
      
      return createSuccessResult({
        available: true,
        initialized: true,
        enabled: enabled
      });
    } catch (error) {
      logger.error('Error getting PostHog status', { error });
      return createErrorResult(
        'Failed to get PostHog status',
        IpcErrorCode.UNKNOWN_ERROR
      );
    }
  }, { context: 'PostHog Handler', operation: 'Get Status' }));

  /**
   * Reload PostHog settings
   */
  ipcMain.handle('posthog:reloadSettings', withErrorHandling(async (event) => {
    const services = getServices();
    const postHogService = services.postHogAnalyticsService;
    
    if (!postHogService) {
      return createErrorResult(
        'PostHog service not available',
        IpcErrorCode.SERVICE_UNAVAILABLE
      );
    }

    return await postHogService.reloadSettings();
  }, { context: 'PostHog Handler', operation: 'Reload Settings' }));

  logger.info('PostHog handlers registered successfully');
}