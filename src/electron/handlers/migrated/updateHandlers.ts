// SPDX-License-Identifier: EUPL-1.2
/**
 * Update/Version IPC Handlers using Factory Pattern
 * Handles version checking, downloads, and installation
 * Maintains stateful operations with auto-updater
 */
import { app, shell, BrowserWindow } from 'electron';
import electronUpdater from 'electron-updater';
const { autoUpdater } = electronUpdater;
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { logger } from '../../../utils/logger';
import { SimpleVersionCheckService } from '../../../services/update/SimpleVersionCheckService';

// Simple state management (singleton pattern for stateful auto-updater)
let versionCheckService: SimpleVersionCheckService | null = null;
let isCheckingUpdate = false;
let isDownloading = false;
let downloadProgress = 0;
let isInitialized = false;

/**
 * Initialize version check service
 */
async function initializeService(): Promise<void> {
  if (isInitialized) return;

  try {
    versionCheckService = new SimpleVersionCheckService();
    await versionCheckService.initialize();
    isInitialized = true;
    logger.info('Version check service initialized');
  } catch (error) {
    logger.error('Failed to initialize version check service:', {
      error: error instanceof Error ? error.message : String(error),
    });
    versionCheckService = null;
  }
}

/**
 * Send status update to all renderer windows
 */
function sendToAllWindows(channel: string, data: any): void {
  const windows = BrowserWindow.getAllWindows();
  windows.forEach((window) => {
    window.webContents.send(channel, data);
  });
}

/**
 * Configure autoUpdater events (minimal)
 */
function configureAutoUpdater(): void {
  // Minimal event handlers for download progress
  autoUpdater.on('download-progress', (progress) => {
    downloadProgress = progress.percent;
    sendToAllWindows('update-progress', { percent: progress.percent });
  });

  autoUpdater.on('update-downloaded', async (info) => {
    isDownloading = false;

    // Verify SHA512 hash if available
    if (info && info.sha512 && versionCheckService) {
      try {
        const updateFile = info.downloadedFile || info.path;
        if (updateFile) {
          logger.info('Verifying update file hash', { file: updateFile });
          const isValid = await versionCheckService.verifyFileHash(
            updateFile,
            info.sha512
          );
          if (!isValid) {
            logger.error('Update file hash verification failed');
            sendToAllWindows('update-status', {
              status: 'verification-failed',
            });
            return;
          }
          logger.info('Update file hash verified successfully');
        }
      } catch (error) {
        logger.error('Hash verification error:', {
          error: error instanceof Error ? error.message : String(error),
        });
        sendToAllWindows('update-status', { status: 'verification-failed' });
        return;
      }
    }

    sendToAllWindows('update-status', { status: 'ready-to-install' });
  });

  autoUpdater.on('error', (error) => {
    isCheckingUpdate = false;
    isDownloading = false;
    logger.error('Update error:', { error: error.message });
    sendToAllWindows('update-status', {
      status: 'error',
      error: error.message,
    });
  });
}

export function registerUpdateHandlers(
  factory: IPCHandlerFactory,
  _services: Services
): void {
  // Initialize service and configure auto-updater
  initializeService();
  configureAutoUpdater();

  // ===== CHECK FOR UPDATES =====
  factory.register({
    channel: 'version:check',
    schema: undefined,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async () => {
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
  });

  // ===== GET APP INFO =====
  factory.register({
    channel: 'version:getInfo',
    schema: undefined,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute
    handler: async () => {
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
          // appPath removed for security (sensitive path exposure)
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
  });

  // ===== OPEN RELEASES PAGE =====
  factory.register({
    channel: 'version:openReleases',
    schema: undefined,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async () => {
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
  });

  // ===== DOWNLOAD UPDATE =====
  factory.register({
    channel: 'version:download',
    schema: undefined,
    rateLimit: { maxRequests: 3, windowMs: 60000 }, // 3 per minute
    handler: async () => {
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
  });

  // ===== INSTALL UPDATE =====
  factory.register({
    channel: 'version:install',
    schema: undefined,
    rateLimit: { maxRequests: 3, windowMs: 60000 }, // 3 per minute
    handler: async () => {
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
  });

  // ===== GET UPDATE STATUS =====
  factory.register({
    channel: 'version:getStatus',
    schema: undefined,
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
    handler: async () => {
      return {
        success: true,
        data: {
          isChecking: isCheckingUpdate,
          isDownloading,
          downloadProgress,
        },
      };
    },
  });

  logger.info('✅ Update handlers registered with factory pattern');
}

/**
 * Cleanup update handlers and resources
 * Called during application shutdown
 */
export function cleanupUpdateHandlers(): void {
  logger.info('Cleaning up update handlers');

  // Remove autoUpdater listeners
  autoUpdater.removeAllListeners();

  // Clean up service
  if (versionCheckService) {
    versionCheckService = null;
  }

  // Reset state
  isInitialized = false;
  isCheckingUpdate = false;
  isDownloading = false;
  downloadProgress = 0;

  logger.info('Update handlers cleaned up');
}
