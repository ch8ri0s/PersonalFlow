/**
 * Main entry point for the Electron application
 * Orchestrates the application startup, window creation, and service initialization
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';
import dotenv from 'dotenv';

// Load environment variables from .env files
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });
import {
  createWindow,
  showErrorDialog,
  getMainWindow,
} from '../electron/windowManager';
import {
  setupDevelopmentEnvironment,
  ensureDirectories,
} from '../electron/appSetup';
import {
  initializeServices,
  shutdownServices,
  getServices,
} from '../electron/serviceManager';
import { registerAllHandlers } from '../electron/handlers/indexHandlers';
import { logger } from '../utils/logger';
import { Services } from '../types/serviceManager';

const isDev =
  process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';

// Configure auto-updater
if (!isDev) {
  // Only enable auto-updater in production
  autoUpdater.checkForUpdatesAndNotify();

  // Set up auto-updater event handlers
  autoUpdater.on('checking-for-update', () => {
    logger.info('Checking for updates...');
  });

  autoUpdater.on('update-available', (info) => {
    logger.info('Update available:', info);
    // Send notification to renderer process
    const window = getMainWindow();
    if (window) {
      window.webContents.send('update-available', info);
    }
  });

  autoUpdater.on('update-not-available', (info) => {
    logger.info('Update not available:', info);
  });

  autoUpdater.on('error', (err) => {
    logger.error('Auto-updater error:', err);
  });

  autoUpdater.on('download-progress', (progress) => {
    logger.info('Download progress:', progress);
    const window = getMainWindow();
    if (window) {
      window.webContents.send('download-progress', progress);
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    logger.info('Update downloaded:', info);
    const window = getMainWindow();
    if (window) {
      window.webContents.send('update-downloaded', info);
    }
  });
}

// Export necessary functions for testing
export const testExports = {
  getServices,
  initializeServices,
  shutdownServices,
};

// Set up error handlers for better debugging and stability
process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught Exception:', { error: error.message });
  showErrorDialog('Error', `An unexpected error occurred: ${error.message}`);
});

process.on('unhandledRejection', (reason: any, _promise: Promise<any>) => {
  logger.error('Unhandled Promise Rejection:', { reason });
});

// Store the main window reference
let mainWindow: BrowserWindow | null = null;

/**
 * Initialize the application when Electron is ready
 */
app.whenReady().then(async () => {
  logger.info('Application starting...');

  try {
    // Setup development environment if needed
    if (isDev) {
      await setupDevelopmentEnvironment();
      logger.info('Development environment setup complete');
    }

    // Ensure required directories exist and have correct permissions
    const directoriesReady = await ensureDirectories();
    if (!directoriesReady) {
      throw new Error('Failed to initialize required directories');
    }
    logger.info('Directories initialized successfully');

    // Initialize services (database, contacts, settings, etc.) BEFORE creating the window
    let servicesInitialized = false;
    try {
      logger.info('Attempting to initialize services...');
      servicesInitialized = await initializeServices();
      if (!servicesInitialized) {
        logger.warn('initializeServices returned false.');
      } else {
        logger.info('initializeServices call completed successfully.');
      }
    } catch (serviceError: any) {
      logger.error(
        '*** IMMEDIATE ERROR DURING initializeServices ***:',
        serviceError
      );
      throw new Error(`Service initialization failed: ${serviceError.message}`);
    }

    if (!servicesInitialized) {
      throw new Error('Failed to initialize services');
    }

    // Get initialized services
    const services = getServices();
    const availableServices = Object.keys(services).filter(
      (key) => services[key as keyof Services]
    );
    logger.info('Available services: ' + availableServices.join(', '));

    if (availableServices.length === 0) {
      throw new Error('No services available after initialization');
    }

    // Create the main application window AFTER services are ready
    mainWindow = createWindow();
    if (!mainWindow) {
      throw new Error('Failed to create main window');
    }
    logger.info('Main window created successfully');

    // Set up IPC handlers AFTER the window exists
    logger.info('Registering IPC handlers...');
    const handlersRegistered = await registerAllHandlers(
      ipcMain,
      services as any,
      mainWindow
    );
    if (!handlersRegistered) {
      throw new Error('Failed to register IPC handlers');
    }
    logger.info('IPC handlers registered successfully');

    // Kick off background embeddings backfill (best-effort, throttled)
    try {
      const servicesAny = services as any;
      const contactService = servicesAny.contactService;
      if (contactService && typeof contactService.getAll === 'function') {
        const { EmbeddingCoordinator } = await import('../electron/services/EmbeddingCoordinator');
        const contacts = await contactService.getAll();
        // Fire-and-forget
        void EmbeddingCoordinator.backfill(contacts);
      }
    } catch (_e) {
      // ignore; embeddings optional
    }

    // Set up auto-updater IPC handlers
    ipcMain.handle('check-for-updates', async () => {
      if (!isDev) {
        try {
          const result = await autoUpdater.checkForUpdates();
          return result;
        } catch (error) {
          logger.error('Error checking for updates:', error as any);
          throw error;
        }
      }
      return null;
    });

    ipcMain.handle('install-update', () => {
      if (!isDev) {
        autoUpdater.quitAndInstall();
      }
    });

    logger.info('Auto-updater handlers registered');
  } catch (error: any) {
    logger.error('Error during app initialization:', { error: error.message });
    showErrorDialog(
      'Startup Error',
      `Failed to start the application: ${error.message}`
    );
    app.quit();
  }
});

/**
 * Handle application activation (macOS)
 */
app.on('activate', () => {
  // On macOS, recreate the window when the dock icon is clicked
  if (!getMainWindow()) {
    createWindow();
  }
});

/**
 * Handle application exit
 */
app.on('window-all-closed', () => {
  // Quit when all windows are closed, except on macOS
  if (process.platform !== 'darwin') {
    shutdownServices().finally(() => {
      app.quit();
    });
  }
});

/**
 * Perform cleanup before the app exits
 */
app.on('before-quit', async (_event) => {
  logger.info('Application shutting down...');
  await shutdownServices();
});
