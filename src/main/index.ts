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

// Suppress verbose ONNX runtime warnings
process.env.ORT_LOGGING_LEVEL = '3'; // Only show errors (0=verbose, 1=info, 2=warning, 3=error, 4=fatal)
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
import { SecurityOrchestrator } from '../services/security/SecurityOrchestrator';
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
  try {
    if (logger && typeof logger.error === 'function') {
      logger.error('Uncaught Exception:', { error: error.message });
    } else {
      logger.error('Uncaught Exception:', { error: error.message });
    }
    showErrorDialog('Error', `An unexpected error occurred: ${error.message}`);
  } catch (handlerError) {
    // Fallback to console if error handler itself fails
    logger.error('Uncaught Exception:', { error: error.message });
    logger.error('Error handler failed:', { error: handlerError });
  }
});

process.on('unhandledRejection', (reason: any, _promise: Promise<any>) => {
  try {
    if (logger && typeof logger.error === 'function') {
      logger.error('Unhandled Promise Rejection:', { reason });
    } else {
      logger.error('Unhandled Promise Rejection:', { reason });
    }
  } catch (handlerError) {
    // Fallback to console if error handler itself fails
    logger.error('Unhandled Promise Rejection:', { reason });
    logger.error('Error handler failed:', { error: handlerError });
  }
});

// Store the main window reference
let mainWindow: BrowserWindow | null = null;

/**
 * Initialize embeddings for contacts
 */
async function initializeEmbeddings(): Promise<void> {
  const servicesAny = getServices();
  const contactService = servicesAny.contactService;
  if (contactService && typeof contactService.getAll === 'function') {
    const { EmbeddingCoordinator } = await import('../electron/services/EmbeddingCoordinator');
    const contactsResult = await contactService.getAll();
    if (contactsResult.success && contactsResult.data) {
      // Smart backfill that skips contacts that already have embeddings
      void EmbeddingCoordinator.backfillThrottled(contactsResult.data);
    }
  }
}

/**
 * Set up macOS dock icon for development mode
 */
function setupDevelopmentDockIcon(): void {
  if (process.platform === 'darwin' && isDev) {
    const path = require('path');
    const fs = require('fs');
    const iconPath = path.join(process.cwd(), 'assets', 'icon-dev.png');
    if (fs.existsSync(iconPath)) {
      app.dock?.setIcon(iconPath);
      logger.info(`Dock icon set to development icon: ${iconPath}`);
    } else {
      logger.warn(`Development icon not found at: ${iconPath}`);
    }
  }
}

/**
 * Initialize services and IPC handlers
 */
async function initializeServicesAndHandlers(mainWindow: BrowserWindow): Promise<boolean> {
  try {
    const servicesInitialized = await initializeServices();
    if (!servicesInitialized) {
      logger.warn('initializeServices returned false.');
      return false;
    }

    // Get initialized services
    const services = getServices();
    const availableServices = Object.keys(services).filter(
      (key) => services[key as keyof Services]
    );
    logger.info('Available services: ' + availableServices.join(', '));

    if (availableServices.length === 0) {
      logger.error('No services available after initialization');
      return false;
    }

    logger.info('✅ All services initialized successfully');

    // Initialize security architecture for single-user app
    logger.info('Initializing security architecture...');
    const securityOrchestrator = SecurityOrchestrator.getInstance();
    const securityResult = await securityOrchestrator.initializeAllSecurity({
      enableBiometrics: true,
      autoLockTimeout: 30,
      enableCSPNonces: true,
      strictMigrationValidation: true
    });

    if (!securityResult.success) {
      logger.error('Failed to initialize security architecture', { error: securityResult.error });
      // Continue anyway as security is not critical for app functionality
    } else {
      logger.info('Security architecture initialized successfully');

      // Apply CSP headers to main window
      if (mainWindow && !mainWindow.isDestroyed()) {
        await securityOrchestrator.setupWindowSecurity(mainWindow);
      }
    }

    // Set up IPC handlers AFTER services are ready
    logger.info('Registering IPC handlers...');
    const handlersRegistered = await registerAllHandlers(
      ipcMain,
      services as any,
      mainWindow
    );
    if (!handlersRegistered) {
      logger.error('Failed to register IPC handlers');
      return false;
    }
    logger.info('IPC handlers registered successfully');

    // Notify renderer that services are ready
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('services-ready');
      logger.info('Services ready notification sent to renderer');
    }

    return true;
  } catch (serviceError) {
    logger.error(
      '*** ERROR DURING BACKGROUND SERVICE INITIALIZATION ***:',
      serviceError as Error
    );
    // Don't crash the app, just log the error - UI can still work partially
    return false;
  }
}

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

    // Create the main application window IMMEDIATELY for fast startup
    mainWindow = createWindow();
    if (!mainWindow) {
      throw new Error('Failed to create main window');
    }
    logger.info('Main window created successfully - UI ready for interaction');

    // Set up development dock icon if needed
    setupDevelopmentDockIcon();

    // Initialize services in parallel while UI loads
    logger.info('Starting service initialization in parallel with UI...');
    const serviceInitPromise = initializeServicesAndHandlers(mainWindow!);

    // Don't await the service initialization - let it happen in background
    logger.info('Main window created successfully - services initializing in background');

    // Defer embeddings backfill until after UI is loaded to prevent startup delay
    // Only run embeddings in production or when explicitly enabled
    const shouldRunEmbeddings = process.env.NODE_ENV === 'production' ||
                               process.env.ENABLE_EMBEDDINGS === 'true';

    if (shouldRunEmbeddings) {
      // Use void to ignore the promise and avoid nesting
      setTimeout(() => {
        void initializeEmbeddings();
      }, 10000); // Extended delay to allow UI to fully load first
    } else {
      logger.info('Embeddings backfill skipped (development mode - set ENABLE_EMBEDDINGS=true to enable)');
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

    // System info handler
    ipcMain.handle('system:getAppInfo', () => {
      return {
        version: app.getVersion(),
        isDev: isDev,
        platform: process.platform,
        electronVersion: process.versions.electron,
        nodeVersion: process.versions.node
      };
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
