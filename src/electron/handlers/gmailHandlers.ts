/**
 * Gmail-related IPC handlers
 * Handles all IPC requests related to Gmail OAuth and API interactions
 */
import { IpcMain } from 'electron';
import { logger, logError } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { z } from 'zod';
import { createSuccessResult } from '../../utils/ipcErrorHandler';
import { GmailStatusTransformer } from '../../types/gmail.dto';

/**
 * Register all Gmail-related IPC handlers using HandlerFactory pattern
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services instance
 * @returns Array of registered event names
 */
// eslint-disable-next-line max-lines-per-function
export function registerGmailHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const { gmailService } = services;

  if (!gmailService) {
    logError(
      'Gmail service not available',
      new Error('Gmail service not initialized'),
      {
        context: 'registerGmailHandlers',
      }
    );
    return registeredEvents;
  }

  // Zod schemas
  const maxResultsSchema = z.number().int().min(1).max(100).default(10);
  const suggestionIdSchema = z.string().min(1);
  const contactIdSchema = z.string().min(1);
  const feedbackSchema = z.object({
    suggestionId: z.string().min(1),
    email: z.string().email(),
    feedbackType: z.enum([
      'thumbs_up',
      'thumbs_down',
      'helpful',
      'not_helpful',
    ]),
    context: z.string().min(1),
    additionalNotes: z.string().optional(),
    relevanceScore: z.number().min(0).max(1).optional(),
    contactAdded: z.boolean().optional(),
  });

  // Start OAuth flow
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:startOAuth',
      async () => {
        logger.info('Starting Gmail OAuth flow');
        const result = await gmailService.startOAuthFlow();
        logger.info('Gmail OAuth flow completed successfully');
        return createSuccessResult(result, 'OAuth flow completed successfully');
      },
      {
        context: 'Gmail Handler',
        operation: 'Start OAuth Flow',
      }
    )
  );

  // Handle OAuth callback (now handled internally by the service)
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:handleCallback',
      async () => {
        // This is now handled internally by the HTTP server
        return createSuccessResult(undefined, 'Callback handled successfully');
      },
      {
        context: 'Gmail Handler',
        operation: 'Handle OAuth Callback',
      }
    )
  );

  // Get connection status
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:getStatus',
      async () => {
        logger.info('Getting Gmail connection status');
        const status = await gmailService.getConnectionStatus();
        logger.info('📡 Gmail connection status from service:', { status });

        // Use DTO transformer for clean separation of concerns
        const dto = GmailStatusTransformer.toDTO(status);

        logger.info('📡 Transformed Gmail status DTO for frontend:', { dto });
        return createSuccessResult(dto);
      },
      {
        context: 'Gmail Handler',
        operation: 'Get Connection Status',
      }
    )
  );

  // Force reload credentials (for debugging connection issues)
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:forceReloadCredentials',
      async () => {
        logger.info('Force reloading Gmail credentials');
        await gmailService.reloadCredentials();
        const status = await gmailService.getConnectionStatus();
        logger.info('📡 Gmail connection status after force reload:', {
          status,
        });

        // Use DTO transformer for consistent field mapping
        const dto = GmailStatusTransformer.toDTO(status);

        logger.info('📡 Transformed Gmail status DTO after reload:', {
          dto,
        });
        return createSuccessResult(
          dto,
          'Credentials reloaded successfully'
        );
      },
      {
        context: 'Gmail Handler',
        operation: 'Force Reload Credentials',
      }
    )
  );

  // Disconnect Gmail
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:disconnect',
      async () => {
        await gmailService.disconnect();
        return createSuccessResult(
          undefined,
          'Gmail disconnected successfully'
        );
      },
      {
        context: 'Gmail Handler',
        operation: 'Disconnect Gmail',
      }
    )
  );

  // Get recent messages
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:getRecentMessages',
      async (maxResults = 10) => {
        const messages = await gmailService.getRecentMessages(maxResults);
        return createSuccessResult({ messages });
      },
      {
        context: 'Gmail Handler',
        operation: 'Get Recent Messages',
        schema: maxResultsSchema,
      }
    )
  );

  // Get recent calendar events
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:getRecentCalendarEvents',
      async (maxResults = 10) => {
        const events = await gmailService.getRecentCalendarEvents(maxResults);
        return createSuccessResult({ events });
      },
      {
        context: 'Gmail Handler',
        operation: 'Get Recent Calendar Events',
        schema: maxResultsSchema,
      }
    )
  );

  // Sync contact interactions
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:syncContactInteractions',
      async () => {
        const result = await gmailService.syncContactInteractions();
        return createSuccessResult(
          {
            contactsUpdated: result.contactsUpdated || 0,
            interactionsCreated: result.interactionsCreated || 0,
            errors: result.errors || [],
          },
          result.message || 'Contact interactions synced successfully'
        );
      },
      {
        context: 'Gmail Handler',
        operation: 'Sync Contact Interactions',
      }
    )
  );

  // Get Gmail sync data for AI configuration
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:getSyncData',
      async (maxEntries = 10) => {
        const [status, messages, events] = await Promise.all([
          gmailService.getConnectionStatus(),
          gmailService.getRecentMessages(maxEntries),
          gmailService.getRecentCalendarEvents(maxEntries),
        ]);

        return createSuccessResult({
          connectionStatus: status,
          recentMessages: messages || [],
          recentEvents: events || [],
          lastSync: new Date().toISOString(),
        });
      },
      {
        context: 'Gmail Handler',
        operation: 'Get Gmail Sync Data',
      }
    )
  );

  // Get contact suggestions from Gmail interactions (with pagination)
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:getContactSuggestions',
      async (limit = 10, offset = 0) => {
        const suggestions = await gmailService.getContactSuggestions(
          limit,
          offset
        );
        return createSuccessResult(suggestions || []);
      },
      {
        context: 'Gmail Handler',
        operation: 'Get Contact Suggestions',
      }
    )
  );

  // Get detailed contact information from Gmail
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:getContactDetail',
      async (contactId: string) => {
        const detail = await gmailService.getContactDetail(contactId);
        return createSuccessResult(detail);
      },
      {
        context: 'Gmail Handler',
        operation: 'Get Contact Detail',
        requiredParams: ['contactId'],
        schema: contactIdSchema,
      }
    )
  );

  // Reject contact suggestion
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:rejectSuggestion',
      async (suggestionId: string, reason?: string, permanent?: boolean) => {
        logger.info('Gmail handler rejectSuggestion called', {
          suggestionId,
          reason,
          permanent,
          suggestionIdType: typeof suggestionId,
          suggestionIdLength: suggestionId?.length,
        });

        await gmailService.rejectSuggestion(suggestionId, reason, permanent);
        return createSuccessResult(
          { rejected: true },
          'Contact suggestion rejected successfully'
        );
      },
      {
        context: 'Gmail Handler',
        operation: 'Reject Contact Suggestion',
        requiredParams: ['suggestionId'],
        schema: suggestionIdSchema,
      }
    )
  );

  // Undo rejection
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:undoRejection',
      async (suggestionId: string) => {
        const undoSuccessful = await gmailService.undoRejection(suggestionId);
        return createSuccessResult(
          { undoSuccessful },
          undoSuccessful
            ? 'Rejection undone successfully'
            : 'Undo failed or expired'
        );
      },
      {
        context: 'Gmail Handler',
        operation: 'Undo Rejection',
        requiredParams: ['suggestionId'],
        schema: suggestionIdSchema,
      }
    )
  );

  // Reset blacklist
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:resetBlacklist',
      async () => {
        await gmailService.resetBlacklist();
        return createSuccessResult(
          undefined,
          'Gmail blacklist reset successfully'
        );
      },
      {
        context: 'Gmail Handler',
        operation: 'Reset Blacklist',
      }
    )
  );

  // Debug: List all rejected suggestions
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:listRejectedSuggestions',
      async () => {
        const results = await gmailService.listAllRejectedSuggestions();
        return createSuccessResult(results, 'Rejected suggestions retrieved');
      },
      {
        context: 'Gmail Handler',
        operation: 'List Rejected Suggestions',
      }
    )
  );

  // Get pending undos
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:getPendingUndos',
      async () => {
        const pendingUndos = await gmailService.getPendingUndos();
        return createSuccessResult(pendingUndos);
      },
      {
        context: 'Gmail Handler',
        operation: 'Get Pending Undos',
      }
    )
  );

  // Submit feedback
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:submitFeedback',
      async (feedbackData: {
        suggestionId: string;
        email: string;
        feedbackType: 'thumbs_up' | 'thumbs_down' | 'helpful' | 'not_helpful';
        context: string;
        additionalNotes?: string;
        relevanceScore?: number;
        contactAdded?: boolean;
      }) => {
        const {
          suggestionId,
          email,
          feedbackType,
          context,
          additionalNotes,
          relevanceScore,
          contactAdded,
        } = feedbackData;

        await gmailService.submitFeedback(
          suggestionId,
          email,
          feedbackType,
          context,
          additionalNotes,
          relevanceScore,
          contactAdded
        );
        return createSuccessResult(
          undefined,
          'Feedback submitted successfully'
        );
      },
      {
        context: 'Gmail Handler',
        operation: 'Submit Feedback',
        requiredParams: ['feedbackData'],
        schema: feedbackSchema,
      }
    )
  );

  // Get feedback analytics
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:getFeedbackAnalytics',
      async () => {
        const analytics = await gmailService.getFeedbackAnalytics();
        return createSuccessResult(analytics);
      },
      {
        context: 'Gmail Handler',
        operation: 'Get Feedback Analytics',
      }
    )
  );

  // Cleanup expired undos (utility function)
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'gmail:cleanupExpiredUndos',
      async () => {
        await gmailService.cleanupExpiredUndos();
        return createSuccessResult(
          undefined,
          'Expired undos cleaned up successfully'
        );
      },
      {
        context: 'Gmail Handler',
        operation: 'Cleanup Expired Undos',
      }
    )
  );

  logger.info('Gmail IPC handlers registered successfully', {
    registeredCount: registeredEvents.length,
    events: registeredEvents,
  });

  return registeredEvents;
}
