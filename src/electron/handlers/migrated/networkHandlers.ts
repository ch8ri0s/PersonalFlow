// SPDX-License-Identifier: EUPL-1.2
/**
 * Network Status IPC Handlers
 * Story 6-8: Offline Operation
 *
 * Exposes network status to the renderer process via IPC.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { NetworkHandlerServices } from './network-services.types';
import { logger } from '../../../utils/logger';
import { getMainWindow } from '../../windowManager';
import { schemas } from '../../validation/schemas';

export function registerNetworkHandlers(
  factory: IPCHandlerFactory,
  services: NetworkHandlerServices
): void {
  const networkStatusService = services.networkStatusService;
  if (!networkStatusService) {
    logger.warn(
      'NetworkStatusService not available, skipping network handlers'
    );
    return;
  }
  // ===== GET NETWORK STATUS =====
  factory.register({
    channel: 'app:getNetworkStatus',
    schema: schemas.network.getStatus,
    rateLimit: { maxRequests: 300, windowMs: 60000 },
    handler: async () => {
      try {
        const is_online = networkStatusService.isOnline();
        return {
          success: true,
          data: { is_online },
        };
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Unknown error';
        logger.error('app:getNetworkStatus error:', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // Push network status changes to the renderer process
  networkStatusService.onStatusChange((is_online: boolean) => {
    const mainWindow = getMainWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:networkStatusChanged', { is_online });
    }
  });

  logger.info('Network handlers registered with factory pattern');
}
