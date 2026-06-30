// SPDX-License-Identifier: EUPL-1.2
/**
 * iMessage IPC handlers (factory pattern, Zod validation, rate limiting).
 *
 * Channels (imessage:*):
 *   getStatus         — availability/permission + pending count + last sync
 *   sync              — run a discovery sync over new conversations
 *   getSuggestions    — list 'new' suggestions awaiting review
 *   getStats          — counts by discovery status
 *   acceptSuggestion  — create + link a Contact from a suggestion
 *   ignoreSuggestion  — suppress a suggestion on future syncs
 *   setAutoSync       — toggle the periodic discovery scheduler
 *   openSettings      — open macOS Full Disk Access settings pane
 */
import type { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import type { IMessageHandlerServices } from './handler-services.types';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';

function assertSyncService(
  services: IMessageHandlerServices
): asserts services is IMessageHandlerServices & {
  syncService: NonNullable<IMessageHandlerServices['syncService']>;
} {
  if (!services.syncService) {
    throw new Error('IMessageSyncService not initialized');
  }
}

export function registerIMessageHandlers(
  factory: IPCHandlerFactory,
  services: IMessageHandlerServices
): void {
  factory.register({
    channel: 'imessage:getStatus',
    schema: schemas.imessage.getStatus,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        assertSyncService(services);
        return await services.syncService.getStatus();
      } catch (error: any) {
        logger.error('imessage:getStatus error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'imessage:sync',
    schema: schemas.imessage.sync,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      try {
        assertSyncService(services);
        return await services.syncService.sync();
      } catch (error: any) {
        logger.error('imessage:sync error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'imessage:getSuggestions',
    schema: schemas.imessage.getSuggestions,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        assertSyncService(services);
        return services.syncService.getSuggestions();
      } catch (error: any) {
        logger.error('imessage:getSuggestions error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'imessage:getStats',
    schema: schemas.imessage.getStats,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      try {
        assertSyncService(services);
        return services.syncService.getStats();
      } catch (error: any) {
        logger.error('imessage:getStats error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'imessage:acceptSuggestion',
    schema: schemas.imessage.acceptSuggestion,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertSyncService(services);
        return await services.syncService.acceptSuggestion(params.id);
      } catch (error: any) {
        logger.error('imessage:acceptSuggestion error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'imessage:ignoreSuggestion',
    schema: schemas.imessage.ignoreSuggestion,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertSyncService(services);
        return services.syncService.ignoreSuggestion(params.id);
      } catch (error: any) {
        logger.error('imessage:ignoreSuggestion error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'imessage:setAutoSync',
    schema: schemas.imessage.setAutoSync,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      try {
        assertSyncService(services);
        const result = await services.syncService.setAutoSync(params.enabled);
        if (result.success && services.autoSyncScheduler) {
          await services.autoSyncScheduler.onSettingChanged(params.enabled);
        }
        return result;
      } catch (error: any) {
        logger.error('imessage:setAutoSync error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  factory.register({
    channel: 'imessage:openSettings',
    schema: schemas.imessage.openSettings,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      try {
        if (services.openFullDiskAccessSettings) {
          await services.openFullDiskAccessSettings();
        }
        return { success: true, data: undefined };
      } catch (error: any) {
        logger.error('imessage:openSettings error:', error);
        return { success: false, error: error.message };
      }
    },
  });

  logger.info('iMessage handlers registered with factory');
}
