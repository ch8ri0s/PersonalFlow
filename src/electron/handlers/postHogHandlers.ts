import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';

/**
 * Register PostHog analytics-related IPC handlers using HandlerFactory pattern
 */
export function registerPostHogHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];
  logger.info('Registering PostHog handlers');

  // Track an analytics event
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:trackEvent',
    async (eventName: string, properties?: Record<string, any>) => {
      logger.debug('PostHog track event request', { eventName });
      
      const services = getServices();
      const postHogService = services.postHogAnalyticsService;
      
      if (!postHogService) {
        throw new Error('PostHog service not available');
      }

      return await postHogService.trackEvent(eventName, properties);
    },
    {
      context: 'PostHog Handler',
      operation: 'Track Event',
      requiredParams: ['eventName']
    }
  ));

  // Track a page view
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:trackPageView',
    async (url: string, properties?: Record<string, any>) => {
      logger.debug('PostHog track page view request', { url });
      
      const services = getServices();
      const postHogService = services.postHogAnalyticsService;
      
      if (!postHogService) {
        throw new Error('PostHog service not available');
      }

      return await postHogService.trackPageView(url, properties);
    },
    {
      context: 'PostHog Handler',
      operation: 'Track Page View',
      requiredParams: ['url']
    }
  ));

  // Identify a user
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:identifyUser',
    async (userId: string, properties?: Record<string, any>) => {
      logger.debug('PostHog identify user request received', { userId });
      const services = getServices();
      const postHogService = services.postHogAnalyticsService;
      
      if (!postHogService) {
        throw new Error('PostHog service not available');
      }
      
      return await postHogService.identifyUser(userId, properties);
    },
    {
      context: 'PostHog Handler',
      operation: 'Identify User',
      requiredParams: ['userId']
    }
  ));

  // Set organization context
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:setOrganizationContext',
    async (organizationId: string, properties?: Record<string, any>) => {
      logger.debug('PostHog set organization context request received', { organizationId });
      const services = getServices();
      const postHogService = services.postHogAnalyticsService;
      
      if (!postHogService) {
        throw new Error('PostHog service not available');
      }
      
      return await postHogService.setOrganizationContext(organizationId, properties);
    },
    {
      context: 'PostHog Handler',
      operation: 'Set Organization Context',
      requiredParams: ['organizationId']
    }
  ));

  // Check if analytics/PostHog is enabled
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:isFeatureEnabled',
    async () => {
      logger.debug('PostHog feature enabled check request received');
      const services = getServices();
      const postHogService = services.postHogAnalyticsService;
      
      if (!postHogService) {
        throw new Error('PostHog service not available');
      }
      
      return await postHogService.isFeatureEnabled();
    },
    {
      context: 'PostHog Handler',
      operation: 'Check Feature Enabled'
    }
  ));

  // Track batch events
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:trackBatch',
    async (events: Array<{ event: string; properties?: Record<string, any> }>) => {
      logger.debug('PostHog track batch request received', { eventCount: events.length });
      const services = getServices();
      const postHogService = services.postHogAnalyticsService;
      
      if (!postHogService) {
        throw new Error('PostHog service not available');
      }
      
      return await postHogService.trackBatch(events);
    },
    {
      context: 'PostHog Handler',
      operation: 'Track Batch',
      requiredParams: ['events']
    }
  ));

  // Flush analytics data
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:flush',
    async () => {
      logger.debug('PostHog flush request received');
      const services = getServices();
      const postHogService = services.postHogAnalyticsService;
      
      if (!postHogService) {
        throw new Error('PostHog service not available');
      }
      
      return await postHogService.flush();
    },
    {
      context: 'PostHog Handler',
      operation: 'Flush'
    }
  ));

  // Get PostHog service status
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:getStatus',
    async () => {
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
        
        logger.debug('PostHog service status', { enabled });
        
        return createSuccessResult({
          available: true,
          initialized: true,
          enabled: enabled
        });
      } catch (error) {
        logger.error('Error getting PostHog status', { error });
        throw new Error('Failed to get PostHog status');
      }
    },
    {
      context: 'PostHog Handler',
      operation: 'Get Status'
    }
  ));

  // Reload PostHog settings
  registeredEvents.push(HandlerFactory.createCustomHandler(
    ipcMain,
    'posthog:reloadSettings',
    async () => {
      const services = getServices();
      const postHogService = services.postHogAnalyticsService;
      
      if (!postHogService) {
        throw new Error('PostHog service not available');
      }

      return await postHogService.reloadSettings();
    },
    {
      context: 'PostHog Handler',
      operation: 'Reload Settings'
    }
  ));

  logger.debug('PostHog handlers registered', {
    eventCount: registeredEvents.length
  });
  
  return registeredEvents;
}