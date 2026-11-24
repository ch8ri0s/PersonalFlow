// SPDX-License-Identifier: EUPL-1.2
/**
 * Update/Version IPC Handlers using Factory Pattern
 * Handles version checking, downloads, and installation
 * Maintains stateful operations with auto-updater
 */
import { shell, BrowserWindow } from 'electron';
import electronUpdater from 'electron-updater';
const { autoUpdater } = electronUpdater;
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { UpdateHandlerServices } from './update-services.types';
import { logger } from '../../../utils/logger';
import {
  beginAppQuit,
  cancelAppQuit,
} from '../../main/appLifecycle/backgroundMode';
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
  // Notify renderer when an update is available (AC2)
  autoUpdater.on('update-available', (info) => {
    sendToAllWindows('update-available', {
      version: info.version,
      releaseNotes: info.releaseNotes,
      releaseDate: info.releaseDate,
    });
  });

  // Forward download progress to renderer (channel must match renderer listeners)
  autoUpdater.on('download-progress', (progress) => {
    downloadProgress = progress.percent;
    sendToAllWindows('download-progress', {
      percent: progress.percent,
      bytesPerSecond: progress.bytesPerSecond,
    });
  });

  // Forward download completion to renderer after optional hash verification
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
            sendToAllWindows('update-error', {
              error: 'Update file hash verification failed',
            });
            return;
          }
          logger.info('Update file hash verified successfully');
        }
      } catch (error) {
        logger.error('Hash verification error:', {
          error: error instanceof Error ? error.message : String(error),
        });
        sendToAllWindows('update-error', {
          error: 'Hash verification failed',
        });
        return;
      }
    }

    // Notify renderer that update is downloaded and ready to install
    sendToAllWindows('update-downloaded', {
      version: info.version,
      releaseNotes: info.releaseNotes,
      releaseDate: info.releaseDate,
    });
  });

  autoUpdater.on('error', (error) => {
    isCheckingUpdate = false;
    isDownloading = false;
    logger.error('Update error:', { error: error.message });
    sendToAllWindows('update-error', {
      error: error.message,
    });
  });
}

/**
 * Wire autoUpdate setting to autoUpdater.autoDownload (AC4)
 * Reads the user's preference and configures auto-updater accordingly
 */
async function wireAutoUpdateSetting(
  services: UpdateHandlerServices
): Promise<void> {
  try {
    const settingsService = services.kgSettingsService;
    if (!settingsService) return;

    const result = await settingsService.getSetting('app.autoUpdate');
    if (result.success && result.data !== null) {
      const autoDownloadEnabled = result.data === true;
      autoUpdater.autoDownload = autoDownloadEnabled;
      logger.info(
        `Auto-download ${autoDownloadEnabled ? 'enabled' : 'disabled'} from settings`
      );
    }
  } catch (error) {
    // Non-critical - defaults to false (privacy-first)
    logger.warn('Failed to read autoUpdate setting:', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export function registerUpdateHandlers(
  factory: IPCHandlerFactory,
  services: UpdateHandlerServices
): void {
  // Initialize service and configure auto-updater
  initializeService();
  configureAutoUpdater();

  // Wire autoUpdate setting to autoUpdater.autoDownload (AC4)
  // Intentionally fire-and-forget: wireAutoUpdateSetting reads from KG settings DB
  // which is async, but we don't want to block handler registration. The setting
  // will be applied before any user-triggered update check (which is also async).
  wireAutoUpdateSetting(services).catch((error) => {
    logger.warn('Failed to wire autoUpdate setting:', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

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

  // NOTE: version:getInfo is registered early in src/main/index.ts (before services init)
  // because it only needs app.getVersion() and must be available immediately on startup.

  // ===== OPEN RELEASES PAGE =====
  factory.register({
    channel: 'version:openReleases',
    schema: undefined,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async () => {
      try {
        const platform = process.platform === 'win32' ? 'windows' : 'mac';
        const url = `https://www.personalflow.ai/download/${platform}`;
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
          // Story 70.6 (D8): mark the quit before quitAndInstall closes the
          // windows, so close-to-tray never holds the update back.
          beginAppQuit();
          try {
            autoUpdater.quitAndInstall(false, true);
          } catch (error) {
            // No quit happened: close-to-tray and window-all-closed work again.
            cancelAppQuit();
            logger.error('quitAndInstall failed', {
              error: error instanceof Error ? error.message : String(error),
            });
          }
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
