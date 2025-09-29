import { ipcMain } from 'electron';
import { updaterInstance } from '../autoUpdater';
import type { ServiceResult } from '../../types/services';

/**
 * Helper: Check for updates
 */
/* eslint-disable complexity */
const handleUpdateCheck = async (): Promise<
  ServiceResult<{
    updateAvailable: boolean;
    currentVersion: string;
    latestVersion?: string;
    releaseNotes?: string;
    releaseDate?: string;
  }>
> => {
  try {
    const result = await updaterInstance.checkForUpdates();

    if (result.error) {
      return {
        success: false,
        error: `UPDATE_CHECK_FAILED: ${result.error.message}`,
        message: result.error.stack,
      };
    }

    return {
      success: true,
      data: {
        updateAvailable: result.updateAvailable,
        currentVersion: updaterInstance.getCurrentVersion(),
        latestVersion: result.updateInfo?.version,
        releaseNotes: Array.isArray(result.updateInfo?.releaseNotes)
          ? result.updateInfo.releaseNotes.join('\n')
          : result.updateInfo?.releaseNotes || undefined,
        releaseDate: result.updateInfo?.releaseDate,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: `UPDATE_CHECK_ERROR: ${error instanceof Error ? error.message : 'Unknown error occurred'}`,
      message: error instanceof Error ? error.stack : undefined,
    };
  }
};

/**
 * Helper: Download update
 */
const handleUpdateDownload = async (): Promise<
  ServiceResult<{ downloading: boolean }>
> => {
  try {
    await updaterInstance.downloadUpdate();

    return {
      success: true,
      data: { downloading: true },
    };
  } catch (error) {
    return {
      success: false,
      error: `UPDATE_DOWNLOAD_FAILED: ${error instanceof Error ? error.message : 'Failed to download update'}`,
      message: error instanceof Error ? error.stack : undefined,
    };
  }
};

/**
 * Helper: Install update
 */
const handleUpdateInstall = async (): Promise<
  ServiceResult<{ installing: boolean }>
> => {
  try {
    if (!updaterInstance.isUpdateReady()) {
      return {
        success: false,
        error: 'NO_UPDATE_AVAILABLE: No update has been downloaded',
        message: 'Call update:download first',
      };
    }

    updaterInstance.quitAndInstall();

    return {
      success: true,
      data: { installing: true },
    };
  } catch (error) {
    return {
      success: false,
      error: `UPDATE_INSTALL_FAILED: ${error instanceof Error ? error.message : 'Failed to install update'}`,
      message: error instanceof Error ? error.stack : undefined,
    };
  }
};

/**
 * Helper: Get version
 */
const handleGetVersion = async (): Promise<
  ServiceResult<{ version: string }>
> => {
  try {
    return {
      success: true,
      data: {
        version: updaterInstance.getCurrentVersion(),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: `VERSION_ERROR: ${error instanceof Error ? error.message : 'Failed to get version'}`,
      message: error instanceof Error ? error.stack : undefined,
    };
  }
};

/**
 * Helper: Check if updating
 */
const handleIsUpdating = async (): Promise<
  ServiceResult<{ isUpdating: boolean }>
> => {
  try {
    return {
      success: true,
      data: {
        isUpdating: updaterInstance.isUpdating(),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: `UPDATE_STATUS_ERROR: ${error instanceof Error ? error.message : 'Failed to get update status'}`,
      message: error instanceof Error ? error.stack : undefined,
    };
  }
};

/**
 * Helper: Check if ready
 */
const handleIsReady = async (): Promise<
  ServiceResult<{ isReady: boolean }>
> => {
  try {
    return {
      success: true,
      data: {
        isReady: updaterInstance.isUpdateReady(),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: `UPDATE_READY_STATUS_ERROR: ${error instanceof Error ? error.message : 'Failed to get update ready status'}`,
      message: error instanceof Error ? error.stack : undefined,
    };
  }
};

/**
 * Helper: Enable auto-check
 */
const handleEnableAutoCheck = async (): Promise<
  ServiceResult<{ enabled: boolean }>
> => {
  try {
    updaterInstance.enableAutoUpdateCheck();

    return {
      success: true,
      data: { enabled: true },
    };
  } catch (error) {
    return {
      success: false,
      error: `AUTO_UPDATE_ENABLE_FAILED: ${error instanceof Error ? error.message : 'Failed to enable auto-updates'}`,
      message: error instanceof Error ? error.stack : undefined,
    };
  }
};

/**
 * Helper: Disable auto-check
 */
const handleDisableAutoCheck = async (): Promise<
  ServiceResult<{ disabled: boolean }>
> => {
  try {
    updaterInstance.disableAutoUpdate();

    return {
      success: true,
      data: { disabled: true },
    };
  } catch (error) {
    return {
      success: false,
      error: `AUTO_UPDATE_DISABLE_FAILED: ${error instanceof Error ? error.message : 'Failed to disable auto-updates'}`,
      message: error instanceof Error ? error.stack : undefined,
    };
  }
};

/**
 * IPC handlers for application updates
 * Provides frontend access to auto-updater functionality
 */
export function registerUpdateHandlers(): void {
  ipcMain.handle('update:check', handleUpdateCheck);
  ipcMain.handle('update:download', handleUpdateDownload);
  ipcMain.handle('update:install', handleUpdateInstall);
  ipcMain.handle('update:get-version', handleGetVersion);
  ipcMain.handle('update:is-updating', handleIsUpdating);
  ipcMain.handle('update:is-ready', handleIsReady);
  ipcMain.handle('update:enable-auto-check', handleEnableAutoCheck);
  ipcMain.handle('update:disable-auto-check', handleDisableAutoCheck);
}

/**
 * Cleanup update handlers on app exit
 */
export function unregisterUpdateHandlers(): void {
  ipcMain.removeHandler('update:check');
  ipcMain.removeHandler('update:download');
  ipcMain.removeHandler('update:install');
  ipcMain.removeHandler('update:get-version');
  ipcMain.removeHandler('update:is-updating');
  ipcMain.removeHandler('update:is-ready');
  ipcMain.removeHandler('update:enable-auto-check');
  ipcMain.removeHandler('update:disable-auto-check');
}
