// SPDX-License-Identifier: EUPL-1.2
/**
 * Simple Update Handlers - Standalone handlers for backwards compatibility
 *
 * This module provides standalone update handlers that can be registered
 * without the factory pattern, for backwards compatibility with tests.
 *
 * @deprecated Use `./migrated/updateHandlers` with the factory pattern instead
 */
import { ipcMain, app, shell } from 'electron';
import { logger } from '../../utils/logger';
import { SimpleVersionCheckService } from '../../services/update/SimpleVersionCheckService';

let versionCheckService: SimpleVersionCheckService | null = null;
let isInitialized = false;

/**
 * Register simple update handlers directly on ipcMain
 * This is a backwards-compatible API for tests
 */
export async function registerSimpleUpdateHandlers(): Promise<void> {
  // Initialize service
  if (!isInitialized) {
    versionCheckService = new SimpleVersionCheckService();
    await versionCheckService.initialize();
    isInitialized = true;
  }

  // version:check handler
  ipcMain.handle('version:check', async () => {
    if (!versionCheckService) {
      return { success: false, error: 'Service not initialized' };
    }
    try {
      const result = await versionCheckService.checkForUpdates();
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  });

  // version:getInfo handler
  ipcMain.handle('version:getInfo', async () => {
    if (!versionCheckService) {
      return { success: false, error: 'Service not initialized' };
    }
    try {
      const info = await versionCheckService.getAppInfo();
      return { success: true, data: info };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  });

  // version:download handler - Not implemented in SimpleVersionCheckService
  // Users should download from GitHub releases page directly
  ipcMain.handle('version:download', async () => {
    return {
      success: false,
      error: 'Download not available. Please download from GitHub releases.',
    };
  });

  // version:install handler - Not implemented in SimpleVersionCheckService
  // Users should install manually after downloading
  ipcMain.handle('version:install', async () => {
    return {
      success: false,
      error:
        'Install not available. Please install manually after downloading.',
    };
  });

  // version:openReleases handler
  ipcMain.handle('version:openReleases', async () => {
    try {
      await shell.openExternal('https://github.com/personalflow/releases');
      return { success: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  });

  // check-for-updates (legacy handler)
  ipcMain.handle('check-for-updates', async () => {
    if (!app.isPackaged) {
      return null;
    }
    if (!versionCheckService) {
      return { success: false, error: 'Service not initialized' };
    }
    try {
      const result = await versionCheckService.checkForUpdates();
      return { success: true, data: result };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  });

  // system:getAppInfo handler
  ipcMain.handle('system:getAppInfo', async () => {
    try {
      return {
        success: true,
        data: {
          version: app.getVersion(),
          platform: process.platform,
          arch: process.arch,
          isDev: !app.isPackaged,
        },
      };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  });

  logger.info('Simple update handlers registered');
}

/**
 * Cleanup handlers
 */
export function cleanupUpdateHandlers(): void {
  ipcMain.removeHandler('version:check');
  ipcMain.removeHandler('version:getInfo');
  ipcMain.removeHandler('version:download');
  ipcMain.removeHandler('version:install');
  ipcMain.removeHandler('version:openReleases');
  ipcMain.removeHandler('check-for-updates');
  ipcMain.removeHandler('system:getAppInfo');
  isInitialized = false;
  versionCheckService = null;
}
