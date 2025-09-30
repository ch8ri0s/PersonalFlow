/**
 * Simplified Update Management IPC Handlers
 * Maintains architectural patterns while reducing complexity
 */

import { ipcMain, BrowserWindow, app, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { UnifiedHandlerFactory } from './UnifiedHandlerFactory';
import { logger } from '../../utils/logger';
import { SimpleVersionCheckService } from '../../services/update/SimpleVersionCheckService';

// Simple state management
let versionCheckService: SimpleVersionCheckService | null = null;
let isCheckingUpdate = false;
let isDownloading = false;
let downloadProgress = 0;

/**
 * Initialize version check service
 */
async function initializeService(): Promise<void> {
  try {
    versionCheckService = new SimpleVersionCheckService();
    await versionCheckService.initialize();
    logger.info('Version check service initialized');
  } catch (error) {
    logger.error('Failed to initialize version check service:', {
      error: error instanceof Error ? error.message : String(error),
    });
    versionCheckService = null;
  }
}

/**
 * Configure autoUpdater events (minimal)
 */
function configureAutoUpdater(): void {
  // Minimal event handlers for download progress
  autoUpdater.on('download-progress', (progress) => {
    downloadProgress = progress.percent;
    sendProgressUpdate(progress.percent);
  });

  autoUpdater.on('update-downloaded', async (info) => {
    isDownloading = false;

    // Verify SHA512 hash if available
    if (info && info.sha512 && versionCheckService) {
      try {
        const updateFile = info.downloadedFile || info.path;
        if (updateFile) {
          logger.info('Verifying update file hash', { file: updateFile });
          const isValid = await versionCheckService.verifyFileHash(updateFile, info.sha512);
          if (!isValid) {
            logger.error('Update file hash verification failed');
            sendStatusUpdate('verification-failed');
            return;
          }
          logger.info('Update file hash verified successfully');
        }
      } catch (error) {
        logger.error('Hash verification error:', error);
        sendStatusUpdate('verification-failed');
        return;
      }
    }

    sendStatusUpdate('ready-to-install');
  });

  autoUpdater.on('error', (error) => {
    isCheckingUpdate = false;
    isDownloading = false;
    logger.error('Update error:', { error: error.message });
    sendStatusUpdate('error', error.message);
  });
}

/**
 * Send status update to renderer
 */
function sendStatusUpdate(status: string, error?: string): void {
  const windows = BrowserWindow.getAllWindows();
  windows.forEach((window) => {
    window.webContents.send('update-status', { status, error });
  });
}

/**
 * Send progress update to renderer
 */
function sendProgressUpdate(percent: number): void {
  const windows = BrowserWindow.getAllWindows();
  windows.forEach((window) => {
    window.webContents.send('update-progress', { percent });
  });
}

/**
 * Register version check handler
 */
function registerVersionCheckHandler(): void {
  // Handler: Check for updates (for About dialog)
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'version:check',
    async () => {
      try {
        if (isCheckingUpdate) {
          return {
            success: false,
            error: 'Update check already in progress',
          };
        }

        if (!versionCheckService) {
          return {
            success: false,
            error: 'Version check service not available',
          };
        }

        isCheckingUpdate = true;
        const result = await versionCheckService.checkForUpdates();
        isCheckingUpdate = false;

        return result;
      } catch (error) {
        isCheckingUpdate = false;
        logger.error('Version check failed:', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          success: false,
          error:
            error instanceof Error ? error.message : 'Version check failed',
        };
      }
    },
    {
      context: 'Update Handler',
      operation: 'Check Version',
    }
  );
}

/**
 * Register app info handler
 */
function registerAppInfoHandler(): void {
  // Handler: Get current app info (for About dialog)
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'version:getInfo',
    async () => {
      try {
        const appInfo = {
          current: app.getVersion(),
          updateAvailable: false,
          // Additional system info for AboutModal
          version: app.getVersion(),
          platform: process.platform,
          arch: process.arch,
          electronVersion: process.versions.electron,
          nodeVersion: process.versions.node,
          chromeVersion: process.versions.chrome,
          isDev: !app.isPackaged,
          appPath: app.getAppPath(),
        };

        return {
          success: true,
          data: appInfo,
        };
      } catch (error) {
        logger.error('Failed to get app info:', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          success: true,
          data: {
            current: app.getVersion(),
            version: app.getVersion(),
            updateAvailable: false,
            isDev: !app.isPackaged,
            platform: process.platform,
          },
        };
      }
    },
    {
      context: 'Update Handler',
      operation: 'Get App Info',
    }
  );
}

/**
 * Register open releases handler
 */
function registerOpenReleasesHandler(): void {
  // Handler: Open GitHub releases page (manual download)
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'version:openReleases',
    async () => {
      try {
        const url = 'https://github.com/ch8ri0s/PersonalFlow/releases';
        await shell.openExternal(url);
        return { success: true };
      } catch (error) {
        logger.error('Failed to open releases page:', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          success: false,
          error: 'Failed to open releases page',
        };
      }
    },
    {
      context: 'Update Handler',
      operation: 'Open Releases Page',
    }
  );
}

/**
 * Register download handler
 */
function registerDownloadHandler(): void {
  // Handler: Download update (optional - if auto-update desired)
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'version:download',
    async () => {
      try {
        if (isDownloading) {
          return {
            success: false,
            error: 'Download already in progress',
          };
        }

        isDownloading = true;
        downloadProgress = 0;

        logger.info('Starting update download');
        await autoUpdater.downloadUpdate();

        return { success: true };
      } catch (error) {
        isDownloading = false;
        logger.error('Download failed:', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Download failed',
        };
      }
    },
    {
      context: 'Update Handler',
      operation: 'Download Update',
    }
  );
}

/**
 * Register install handler
 */
function registerInstallHandler(): void {
  // Handler: Install update and restart
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'version:install',
    async () => {
      try {
        logger.info('Installing update and restarting');

        // Schedule restart after response is sent
        process.nextTick(() => {
          autoUpdater.quitAndInstall(false, true);
        });

        return { success: true };
      } catch (error) {
        logger.error('Install failed:', {
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Install failed',
        };
      }
    },
    {
      context: 'Update Handler',
      operation: 'Install Update',
    }
  );
}

/**
 * Register status handler
 */
function registerStatusHandler(): void {
  // Handler: Get update status
  UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    'version:getStatus',
    async () => {
      return {
        success: true,
        data: {
          isChecking: isCheckingUpdate,
          isDownloading,
          downloadProgress,
        },
      };
    },
    {
      context: 'Update Handler',
      operation: 'Get Update Status',
    }
  );
}

/**
 * Register all simplified update handlers
 */
export async function registerSimpleUpdateHandlers(): Promise<void> {
  logger.info('Registering simplified update handlers');

  // Initialize service
  await initializeService();
  configureAutoUpdater();

  // Register all handlers
  registerVersionCheckHandler();
  registerAppInfoHandler();
  registerOpenReleasesHandler();
  registerDownloadHandler();
  registerInstallHandler();
  registerStatusHandler();

  logger.info('Simplified update handlers registered successfully');
}

/**
 * Cleanup update handlers and resources
 */
export function cleanupUpdateHandlers(): void {
  logger.info('Cleaning up update handlers');

  // Remove all IPC handlers
  const handlers = [
    'version:check',
    'version:getInfo',
    'version:download',
    'version:install',
    'version:openReleases',
    'version:getStatus'
  ];

  handlers.forEach(channel => {
    try {
      ipcMain.removeHandler(channel);
    } catch (error) {
      // Ignore errors if handler doesn't exist
    }
  });

  // Remove autoUpdater listeners
  autoUpdater.removeAllListeners();

  // Clean up service
  if (versionCheckService) {
    versionCheckService = null;
  }

  logger.info('Update handlers cleaned up');
}
