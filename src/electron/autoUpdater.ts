import { autoUpdater, UpdateInfo } from 'electron-updater';
import { BrowserWindow, dialog, type MessageBoxReturnValue } from 'electron';
import log from 'electron-log';

export interface UpdateCheckResult {
  updateAvailable: boolean;
  updateInfo?: UpdateInfo;
  error?: Error;
}

export interface UpdateProgress {
  bytesPerSecond: number;
  percent: number;
  transferred: number;
  total: number;
}

export class AutoUpdater {
  private mainWindow: BrowserWindow | null = null;
  private isUpdateInProgress = false;
  private updateDownloaded = false;

  constructor() {
    this.configureUpdater();
    this.setupEventHandlers();
  }

  private configureUpdater(): void {
    // Configure electron-updater
    autoUpdater.logger = log;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    // Allow downgrade for testing (disable in production)
    if (process.env.NODE_ENV === 'development') {
      autoUpdater.allowDowngrade = true;
      autoUpdater.forceDevUpdateConfig = true;
    }

    log.transports.file.level = 'info';
    log.info('AutoUpdater initialized');
  }

  private setupEventHandlers(): void {
    autoUpdater.on('checking-for-update', () => {
      log.info('Checking for updates...');
      this.sendToRenderer('update:checking');
    });

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      log.info('Update available:', info.version);
      this.sendToRenderer('update:available', {
        version: info.version,
        releaseNotes: info.releaseNotes,
        releaseDate: info.releaseDate,
      });
    });

    autoUpdater.on('update-not-available', (info: UpdateInfo) => {
      log.info('No updates available. Current version:', info.version);
      this.sendToRenderer('update:not-available', {
        version: info.version,
      });
    });

    autoUpdater.on('download-progress', (progressObj) => {
      const progress: UpdateProgress = {
        bytesPerSecond: progressObj.bytesPerSecond,
        percent: progressObj.percent,
        transferred: progressObj.transferred,
        total: progressObj.total,
      };

      log.info(
        `Download progress: ${progress.percent.toFixed(2)}% (${this.formatBytes(progress.transferred)}/${this.formatBytes(progress.total)})`
      );

      this.sendToRenderer('update:download-progress', progress);
    });

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      log.info('Update downloaded:', info.version);
      this.updateDownloaded = true;
      this.isUpdateInProgress = false;

      this.sendToRenderer('update:downloaded', {
        version: info.version,
        releaseNotes: info.releaseNotes,
      });

      // Show native dialog for immediate restart
      this.showUpdateReadyDialog(info);
    });

    autoUpdater.on('error', (error: Error) => {
      log.error('Update error:', error);
      this.isUpdateInProgress = false;

      this.sendToRenderer('update:error', {
        message: error.message,
        stack: error.stack,
      });

      // Show error dialog
      if (this.mainWindow) {
        dialog.showErrorBox(
          'Update Error',
          `An error occurred while updating:\n\n${error.message}`
        );
      }
    });
  }

  /**
   * Set the main window reference for sending updates
   */
  public setMainWindow(window: BrowserWindow): void {
    this.mainWindow = window;
    log.info('Main window set for auto-updater');
  }

  /**
   * Check for updates manually
   */
  public async checkForUpdates(): Promise<UpdateCheckResult> {
    if (this.isUpdateInProgress) {
      log.warn('Update check already in progress');
      return {
        updateAvailable: false,
        error: new Error('Update check already in progress'),
      };
    }

    try {
      this.isUpdateInProgress = true;
      log.info('Manually checking for updates...');

      const result = await autoUpdater.checkForUpdates();

      if (result && result.updateInfo) {
        const updateAvailable =
          result.updateInfo.version !== autoUpdater.currentVersion.version;

        return {
          updateAvailable,
          updateInfo: result.updateInfo,
        };
      }

      return { updateAvailable: false };
    } catch (error) {
      log.error('Error checking for updates:', error);
      this.isUpdateInProgress = false;

      return {
        updateAvailable: false,
        error: error as Error,
      };
    }
  }

  /**
   * Download the available update
   */
  public async downloadUpdate(): Promise<void> {
    if (this.isUpdateInProgress) {
      log.warn('Update download already in progress');
      throw new Error('Update download already in progress');
    }

    try {
      this.isUpdateInProgress = true;
      log.info('Starting update download...');

      await autoUpdater.downloadUpdate();
    } catch (error) {
      log.error('Error downloading update:', error);
      this.isUpdateInProgress = false;
      throw error;
    }
  }

  /**
   * Install the downloaded update and restart the app
   */
  public quitAndInstall(): void {
    if (!this.updateDownloaded) {
      log.warn('No update has been downloaded');
      throw new Error('No update available to install');
    }

    log.info('Quitting and installing update...');
    autoUpdater.quitAndInstall(false, true);
  }

  /**
   * Get current app version
   */
  public getCurrentVersion(): string {
    return autoUpdater.currentVersion.version;
  }

  /**
   * Check if update is in progress
   */
  public isUpdating(): boolean {
    return this.isUpdateInProgress;
  }

  /**
   * Check if update is ready to install
   */
  public isUpdateReady(): boolean {
    return this.updateDownloaded;
  }

  /**
   * Show dialog when update is ready
   */
  private showUpdateReadyDialog(info: UpdateInfo): void {
    const mainWindow = this.mainWindow;
    if (!mainWindow) {
      return;
    }

    const releaseNotes = Array.isArray(info.releaseNotes)
      ? info.releaseNotes.join('\n')
      : info.releaseNotes || 'No release notes available';

    const options = {
      type: 'info' as const,
      title: 'Update Ready',
      message: `PersonalFlow CRM v${info.version} is ready to install`,
      detail: `Release Notes:\n${releaseNotes}\n\nWould you like to restart and install the update now?`,
      buttons: ['Restart Now', 'Later'],
      defaultId: 0,
      cancelId: 1,
    };

    void (
      dialog.showMessageBox(
        mainWindow,
        options
      ) as unknown as Promise<MessageBoxReturnValue>
    )
      .then((result) => {
        if (result.response === 0) {
          this.quitAndInstall();
        }
      })
      .catch((error: Error) => {
        log.error('Error showing update dialog:', error);
      });
  }

  /**
   * Send update event to renderer process
   */
  private sendToRenderer(channel: string, data?: unknown): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, data);
    }
  }

  /**
   * Format bytes to human-readable string
   */
  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 Bytes';

    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const sizeIndex = Math.min(i, sizes.length - 1);

    // eslint-disable-next-line security/detect-object-injection
    return `${parseFloat((bytes / Math.pow(k, sizeIndex)).toFixed(2))} ${sizes[sizeIndex]}`;
  }

  /**
   * Enable automatic update checks (on app start and every 24 hours)
   */
  public enableAutoUpdateCheck(): void {
    // Check for updates on startup (after 5 seconds)
    setTimeout(() => {
      this.checkForUpdates().catch((error) => {
        log.error('Auto-update check failed:', error);
      });
    }, 5000);

    // Check for updates every 24 hours
    setInterval(
      () => {
        this.checkForUpdates().catch((error) => {
          log.error('Auto-update check failed:', error);
        });
      },
      24 * 60 * 60 * 1000
    );

    log.info('Auto-update checks enabled');
  }

  /**
   * Disable automatic updates (for testing)
   */
  public disableAutoUpdate(): void {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    log.info('Auto-updates disabled');
  }
}

// Export singleton instance
export const updaterInstance = new AutoUpdater();
