/**
 * System IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { shell } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerSystemHandlers(
  factory: IPCHandlerFactory,
  _services: Services
): void {
  // ===== OPEN EXTERNAL URL =====
  factory.register({
    channel: 'system:openExternal',
    schema: schemas.system.openExternal,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params) => {
      logger.debug('Opening external URL', {
        url: params.url,
      });

      try {
        await shell.openExternal(params.url);
        return { success: true, data: true };
      } catch (error) {
        logger.error('Failed to open external URL:', error as Error);
        throw new Error('Failed to open external URL');
      }
    },
  });

  logger.info('✅ System handlers registered with factory pattern');
}
