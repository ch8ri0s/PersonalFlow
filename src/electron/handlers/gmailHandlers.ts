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
        logger.info('📡 Gmail connection status from service:', { status });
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

  // Get contact suggestions from Gmail interactions (with pagination)
  ipcMain.handle('gmail:getContactSuggestions', withErrorHandling(async (_event, limit = 10, offset = 0) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const suggestions = await gmailService.getContactSuggestions(limit, offset);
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
  ipcMain.handle('gmail:rejectSuggestion', withErrorHandling(async (_event, suggestionId: string, reason?: string, permanent?: boolean) => {
    logger.info('Gmail handler rejectSuggestion called', {
      suggestionId,
      reason,
      permanent,
      suggestionIdType: typeof suggestionId,
      suggestionIdLength: suggestionId?.length
    });
    
    if (!suggestionId) {
      logger.warn('Gmail handler validation failed', { suggestionId });
      return createErrorResult('Suggestion ID is required', IpcErrorCode.VALIDATION_ERROR, 'Reject Suggestion');
    }

    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        await gmailService.rejectSuggestion(suggestionId, reason, permanent);
        return createSuccessResult({ rejected: true }, 'Contact suggestion rejected successfully');
      },
      { operation: 'reject contact suggestion' }
    );
  }, { context: 'Gmail Handler', operation: 'Reject Contact Suggestion' }));
  registeredEvents.push('gmail:rejectSuggestion');

  // Undo rejection
  ipcMain.handle('gmail:undoRejection', withErrorHandling(async (_event, suggestionId: string) => {
    if (!suggestionId) {
      return createErrorResult('Suggestion ID is required', IpcErrorCode.VALIDATION_ERROR, 'Undo Rejection');
    }

    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const undoSuccessful = await gmailService.undoRejection(suggestionId);
        return createSuccessResult({ undoSuccessful }, undoSuccessful ? 'Rejection undone successfully' : 'Undo failed or expired');
      },
      { operation: 'undo rejection' }
    );
  }, { context: 'Gmail Handler', operation: 'Undo Rejection' }));
  registeredEvents.push('gmail:undoRejection');

  // Reset blacklist
  ipcMain.handle('gmail:resetBlacklist', withErrorHandling(async (_event) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        await gmailService.resetBlacklist();
        return createSuccessResult(undefined, 'Gmail blacklist reset successfully');
      },
      { operation: 'reset blacklist' }
    );
  }, { context: 'Gmail Handler', operation: 'Reset Blacklist' }));
  registeredEvents.push('gmail:resetBlacklist');

  // Debug: List all rejected suggestions
  ipcMain.handle('gmail:listRejectedSuggestions', withErrorHandling(async (_event) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const results = await gmailService.listAllRejectedSuggestions();
        return createSuccessResult(results, 'Rejected suggestions retrieved');
      },
      { operation: 'list rejected suggestions' }
    );
  }, { context: 'Gmail Handler', operation: 'List Rejected Suggestions' }));
  registeredEvents.push('gmail:listRejectedSuggestions');

  // Get pending undos
  ipcMain.handle('gmail:getPendingUndos', withErrorHandling(async (_event) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const pendingUndos = await gmailService.getPendingUndos();
        return createSuccessResult(pendingUndos);
      },
      { operation: 'get pending undos' }
    );
  }, { context: 'Gmail Handler', operation: 'Get Pending Undos' }));
  registeredEvents.push('gmail:getPendingUndos');

  // Submit feedback
  ipcMain.handle('gmail:submitFeedback', withErrorHandling(async (_event, feedbackData: {
    suggestionId: string;
    email: string;
    feedbackType: 'thumbs_up' | 'thumbs_down' | 'helpful' | 'not_helpful';
    context: string;
    additionalNotes?: string;
    relevanceScore?: number;
    contactAdded?: boolean;
  }) => {
    const { suggestionId, email, feedbackType, context, additionalNotes, relevanceScore, contactAdded } = feedbackData;
    
    if (!suggestionId || !email || !feedbackType || !context) {
      return createErrorResult('Missing required feedback data', IpcErrorCode.VALIDATION_ERROR, 'Submit Feedback');
    }

    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        await gmailService.submitFeedback(
          suggestionId, 
          email, 
          feedbackType, 
          context, 
          additionalNotes, 
          relevanceScore, 
          contactAdded
        );
        return createSuccessResult(undefined, 'Feedback submitted successfully');
      },
      { operation: 'submit feedback' }
    );
  }, { context: 'Gmail Handler', operation: 'Submit Feedback' }));
  registeredEvents.push('gmail:submitFeedback');

  // Get feedback analytics
  ipcMain.handle('gmail:getFeedbackAnalytics', withErrorHandling(async (_event) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        const analytics = await gmailService.getFeedbackAnalytics();
        return createSuccessResult(analytics);
      },
      { operation: 'get feedback analytics' }
    );
  }, { context: 'Gmail Handler', operation: 'Get Feedback Analytics' }));
  registeredEvents.push('gmail:getFeedbackAnalytics');

  // Cleanup expired undos (utility function)
  ipcMain.handle('gmail:cleanupExpiredUndos', withErrorHandling(async (_event) => {
    return await withServiceCall(
      'GmailService',
      gmailService,
      async () => {
        await gmailService.cleanupExpiredUndos();
        return createSuccessResult(undefined, 'Expired undos cleaned up successfully');
      },
      { operation: 'cleanup expired undos' }
    );
  }, { context: 'Gmail Handler', operation: 'Cleanup Expired Undos' }));
  registeredEvents.push('gmail:cleanupExpiredUndos');

  logger.info('Gmail IPC handlers registered successfully', {
    registeredCount: registeredEvents.length,
    events: registeredEvents
  });
  
  return registeredEvents;
} 