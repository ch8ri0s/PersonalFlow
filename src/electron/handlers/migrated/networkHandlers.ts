/**
 * Network Status IPC Handlers
 * Story 6-8: Offline Operation
 *
 * Exposes network status to the renderer process via IPC.
 */
import { BrowserWindow } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { NetworkStatusService } from '../../../services/NetworkStatusService';
import { logger } from '../../../utils/logger';

export function registerNetworkHandlers(
  factory: IPCHandlerFactory,
  networkStatusService: NetworkStatusService,
  getMainWindow: () => BrowserWindow | null
): void {
  // ===== GET NETWORK STATUS =====
  factory.register({
    channel: 'app:getNetworkStatus',
    schema: undefined,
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
