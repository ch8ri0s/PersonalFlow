/**
 * Gmail-related IPC handlers
 * Handles all IPC requests related to Gmail OAuth and API interactions
 */
import { IpcMain } from 'electron';
import { logError, logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import {
  withErrorHandling,
  withServiceCall,
  createSuccessResult,
  createErrorResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';

/**
 * Register all Gmail-related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services instance
 * @returns Array of registered event names
 */
export function registerGmailHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const { gmailService } = services;

  if (!gmailService) {
    logError('Gmail service not available', new Error('Gmail service not initialized'), {
      context: 'registerGmailHandlers'
    });
    return registeredEvents;
  }

  // Start OAuth flow
  ipcMain.handle('gmail:startOAuth', withErrorHandling(async (_event) => {
    logger.info('Starting Gmail OAuth flow');
    
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const result = await gmailService.startOAuthFlow();
        logger.info('Gmail OAuth flow completed successfully');
        return createSuccessResult(result, 'OAuth flow completed successfully');
      },
      { operation: 'start OAuth flow' }
    );
  }, { context: 'Gmail Handler', operation: 'Start OAuth Flow' }));
  registeredEvents.push('gmail:startOAuth');

  // Handle OAuth callback (now handled internally by the service)
  ipcMain.handle('gmail:handleCallback', withErrorHandling(async (_event, code: string) => {
    // This is now handled internally by the HTTP server
    return createSuccessResult(undefined, 'Callback handled successfully');
  }, { context: 'Gmail Handler', operation: 'Handle OAuth Callback' }));
  registeredEvents.push('gmail:handleCallback');

  // Get connection status
  ipcMain.handle('gmail:getConnectionStatus', withErrorHandling(async (_event) => {
    logger.info('Getting Gmail connection status');
    
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const status = await gmailService.getConnectionStatus();
        return createSuccessResult(status);
      },
      { operation: 'get connection status' }
    );
  }, { context: 'Gmail Handler', operation: 'Get Connection Status' }));
  registeredEvents.push('gmail:getConnectionStatus');

  // Disconnect Gmail
  ipcMain.handle('gmail:disconnect', withErrorHandling(async (_event) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        await gmailService.disconnect();
        return createSuccessResult(undefined, 'Gmail disconnected successfully');
      },
      { operation: 'disconnect Gmail' }
    );
  }, { context: 'Gmail Handler', operation: 'Disconnect Gmail' }));
  registeredEvents.push('gmail:disconnect');

  // Get recent messages
  ipcMain.handle('gmail:getRecentMessages', withErrorHandling(async (_event, maxResults = 10) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const messages = await gmailService.getRecentMessages(maxResults);
        return createSuccessResult({ messages });
      },
      { operation: 'get recent messages' }
    );
  }, { context: 'Gmail Handler', operation: 'Get Recent Messages' }));
  registeredEvents.push('gmail:getRecentMessages');

  // Get recent calendar events
  ipcMain.handle('gmail:getRecentCalendarEvents', withErrorHandling(async (_event, maxResults = 10) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const events = await gmailService.getRecentCalendarEvents(maxResults);
        return createSuccessResult({ events });
      },
      { operation: 'get recent calendar events' }
    );
  }, { context: 'Gmail Handler', operation: 'Get Recent Calendar Events' }));
  registeredEvents.push('gmail:getRecentCalendarEvents');

  // Sync contact interactions
  ipcMain.handle('gmail:syncContactInteractions', withErrorHandling(async (_event) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const result = await gmailService.syncContactInteractions();
        return createSuccessResult({
          contactsUpdated: result.contactsUpdated || 0,
          interactionsCreated: result.interactionsCreated || 0,
          errors: result.errors || []
        }, result.message || 'Contact interactions synced successfully');
      },
      { operation: 'sync contact interactions' }
    );
  }, { context: 'Gmail Handler', operation: 'Sync Contact Interactions' }));
  registeredEvents.push('gmail:syncContactInteractions');

  // Get Gmail sync data for AI configuration
  ipcMain.handle('gmail:getSyncData', withErrorHandling(async (_event, maxEntries = 10) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const [status, messages, events] = await Promise.all([
          gmailService.getConnectionStatus(),
          gmailService.getRecentMessages(maxEntries),
          gmailService.getRecentCalendarEvents(maxEntries)
        ]);
        
        return createSuccessResult({
          connectionStatus: status,
          recentMessages: messages || [],
          recentEvents: events || [],
          lastSync: new Date().toISOString()
        });
      },
      { operation: 'get Gmail sync data' }
    );
  }, { context: 'Gmail Handler', operation: 'Get Gmail Sync Data' }));
  registeredEvents.push('gmail:getSyncData');

  // Get contact suggestions from Gmail interactions
  ipcMain.handle('gmail:getContactSuggestions', withErrorHandling(async (_event) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const suggestions = await gmailService.getContactSuggestions();
        return createSuccessResult(suggestions || []);
      },
      { operation: 'get contact suggestions' }
    );
  }, { context: 'Gmail Handler', operation: 'Get Contact Suggestions' }));
  registeredEvents.push('gmail:getContactSuggestions');

  // Get detailed contact information from Gmail
  ipcMain.handle('gmail:getContactDetail', withErrorHandling(async (_event, contactId: string) => {
    if (!contactId) {
      return createErrorResult('Contact ID is required', IpcErrorCode.VALIDATION_ERROR, 'Get Contact Detail');
    }

    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const detail = await gmailService.getContactDetail(contactId);
        return createSuccessResult(detail);
      },
      { operation: 'get contact detail' }
    );
  }, { context: 'Gmail Handler', operation: 'Get Contact Detail' }));
  registeredEvents.push('gmail:getContactDetail');

  // Reject contact suggestion
  ipcMain.handle('gmail:rejectSuggestion', withErrorHandling(async (_event, suggestionId: string) => {
    if (!suggestionId) {
      return createErrorResult('Suggestion ID is required', IpcErrorCode.VALIDATION_ERROR, 'Reject Suggestion');
    }

    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        // Log the rejection for tracking purposes
        logger.info('Gmail contact suggestion rejected', {
          suggestionId,
          timestamp: new Date().toISOString(),
          context: 'Gmail Handler'
        });
        
        // In a full implementation, you might want to:
        // 1. Store rejected suggestions in a database table
        // 2. Track rejection patterns for ML improvement
        // 3. Add them to an exclusion list
        
        // For now, just acknowledge the rejection
        return createSuccessResult({ rejected: true }, 'Contact suggestion rejected successfully');
      },
      { operation: 'reject contact suggestion' }
    );
  }, { context: 'Gmail Handler', operation: 'Reject Contact Suggestion' }));
  registeredEvents.push('gmail:rejectSuggestion');

  logger.info('Gmail IPC handlers registered successfully', {
    registeredCount: registeredEvents.length,
    events: registeredEvents
  });
  
  return registeredEvents;
} 