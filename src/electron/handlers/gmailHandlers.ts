/**
 * Gmail-related IPC handlers
 * Handles all IPC requests related to Gmail OAuth and API interactions
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';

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
    logger.warn('Gmail service not available, skipping Gmail handlers registration');
    return registeredEvents;
  }

  // Start OAuth flow
  ipcMain.handle('gmail:startOAuth', async (_event) => {
    try {
      logger.info('Starting Gmail OAuth flow');
      const result = await gmailService.startOAuthFlow();
      return {
        success: true,
        message: 'OAuth flow completed successfully'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error starting Gmail OAuth:', { error: errorMessage });
      let userMessage = 'An error occurred during Gmail authentication.';
      if (errorMessage.includes('invalid_grant')) {
        userMessage = 'Google rejected the authorization. This can happen if the code expired, was already used, or your system clock is off. Please try again. If the problem persists, check your Google account permissions and app settings.';
      }
      return {
        success: false,
        message: userMessage
      };
    }
  });
  registeredEvents.push('gmail:startOAuth');

  // Handle OAuth callback (now handled internally by the service)
  ipcMain.handle('gmail:handleCallback', async (_event, code: string) => {
    try {
      // This is now handled internally by the HTTP server
      return {
        success: true,
        message: 'Callback handled successfully'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error handling Gmail OAuth callback:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });
  registeredEvents.push('gmail:handleCallback');

  // Get connection status
  ipcMain.handle('gmail:getConnectionStatus', async (_event) => {
    try {
      logger.info('Getting Gmail connection status');
      const status = await gmailService.getConnectionStatus();
      return {
        success: true,
        ...status
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting Gmail connection status:', { error: errorMessage });
      return {
        success: false,
        connected: false,
        message: errorMessage
      };
    }
  });
  registeredEvents.push('gmail:getConnectionStatus');

  // Disconnect Gmail
  ipcMain.handle('gmail:disconnect', async (_event) => {
    try {
      await gmailService.disconnect();
      return {
        success: true,
        message: 'Gmail disconnected successfully'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error disconnecting Gmail:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });
  registeredEvents.push('gmail:disconnect');

  // Get recent messages
  ipcMain.handle('gmail:getRecentMessages', async (_event, maxResults = 10) => {
    try {
      const messages = await gmailService.getRecentMessages(maxResults);
      return {
        success: true,
        messages
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting recent Gmail messages:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage,
        messages: []
      };
    }
  });
  registeredEvents.push('gmail:getRecentMessages');

  // Get recent calendar events
  ipcMain.handle('gmail:getRecentCalendarEvents', async (_event, maxResults = 10) => {
    try {
      const events = await gmailService.getRecentCalendarEvents(maxResults);
      return {
        success: true,
        events
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting recent calendar events:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage,
        events: []
      };
    }
  });
  registeredEvents.push('gmail:getRecentCalendarEvents');

  // Sync contact interactions
  ipcMain.handle('gmail:syncContactInteractions', async (_event) => {
    try {
      const result = await gmailService.syncContactInteractions();
      return {
        success: result.success,
        message: result.message || 'Contact interactions synced successfully',
        contactsUpdated: result.contactsUpdated,
        interactionsCreated: result.interactionsCreated,
        errors: result.errors
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error syncing contact interactions:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage,
        contactsUpdated: 0,
        interactionsCreated: 0,
        errors: [errorMessage]
      };
    }
  });
  registeredEvents.push('gmail:syncContactInteractions');

  logger.info('Gmail IPC handlers registered successfully');
  return registeredEvents;
} 