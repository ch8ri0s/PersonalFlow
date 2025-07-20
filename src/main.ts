/**
 * Main entry point for the Electron application
 * Orchestrates the application startup, window creation, and service initialization
 */
import { app, BrowserWindow, ipcMain, IpcMain } from 'electron';
import path from 'path';
import dotenv from 'dotenv';

// Load environment variables from .env files
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });
import {
  createWindow,
  ensureWindow,
  showErrorDialog,
  getMainWindow,
  closeAllWindows,
  loadMainWindowContent,
} from './electron/windowManager';
import {
  setupDevelopmentEnvironment,
  ensureDirectories,
  sendProgressUpdate,
} from './electron/appSetup';
import {
  initializeServices,
  shutdownServices,
  getServices,
} from './electron/serviceManager';
import { registerAllHandlers } from './electron/handlers/indexHandlers';
import { logger } from './utils/logger';
import { Services } from './types/serviceManager';

// --- Handle logs from preload script ---
ipcMain.on('preload-log', (event, payload) => {
  if (!payload || typeof payload !== 'object') return;
  const { level, args } = payload;
  const msg = Array.isArray(args) ? args.map(String).join(' ') : String(args);
  try {
    switch (level) {
      case 'error':
        logger.error('[PRELOAD]', { msg });
        break;
      case 'warn':
        logger.warn('[PRELOAD]', { msg });
        break;
      case 'debug':
        logger.debug('[PRELOAD]', { msg });
        break;
      default:
        logger.info('[PRELOAD]', { msg });
    }
  } catch (e) {
    // Fallback to console if logger fails
    console.error('Failed to log preload message:', e, payload);
  }
});

const isDev =
  process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';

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

process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
  logger.error('Unhandled Promise Rejection:', { reason });
});

// Store the main window reference
let mainWindow: BrowserWindow | null = null;

// Initialization state management
let isAppInitializing = false;
let appInitializationComplete = false;

/**
 * Initialize the application when Electron is ready
 */
app.whenReady().then(async () => {
  // Prevent concurrent initialization
  if (isAppInitializing) {
    logger.warn('Application initialization already in progress, ignoring duplicate call');
    return;
  }

  // If already initialized, ignore
  if (appInitializationComplete) {
    logger.info('Application already initialized, ignoring duplicate call');
    return;
  }

  isAppInitializing = true;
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
        throw new Error('Service initialization returned false');
      }
      logger.info('Services initialized successfully');
    } catch (serviceError: any) {
      logger.error('Service initialization failed:', serviceError);
      throw new Error(`Service initialization failed: ${serviceError.message}`);
    }

    // Get initialized services and verify they are available
    let services: Services;
    try {
      services = getServices();
      const requiredServices = ['db', 'contactService', 'organizationService'];
      const missingServices = requiredServices.filter(svc => !services[svc as keyof Services]);
      
      if (missingServices.length > 0) {
        throw new Error(`Required services not available: ${missingServices.join(', ')}`);
      }
      
      logger.info('Services verified and ready');
    } catch (error: any) {
      logger.error('Failed to get or verify services:', error);
      throw error;
    }

    // Create the main application window AFTER services are ready
    mainWindow = createWindow();
    if (!mainWindow) {
      throw new Error('Failed to create main window');
    }
    logger.info('Main window created successfully');

    // Set up IPC handlers AFTER services are verified
    try {
      logger.info('Registering IPC handlers...');
      const handlersRegistered = await registerAllHandlers(ipcMain, services as any, mainWindow);
      
      if (!handlersRegistered) {
        throw new Error('Handler registration returned false');
      }
      
      // Verify that critical handlers are registered
      const registeredHandlers = ipcMain.eventNames();
      const requiredHandlers = [
        'contact:getAll',
        'contact:getById',
        'contact:create',
        'contact:update'
      ];
      
      const missingHandlers = requiredHandlers.filter(
        handler => !registeredHandlers.includes(handler)
      );
      
      if (missingHandlers.length > 0) {
        throw new Error(`Critical handlers not registered: ${missingHandlers.join(', ')}`);
      }
      
      logger.info('IPC handlers registered successfully:', registeredHandlers);
    } catch (error: any) {
      logger.error('Failed to register handlers:', error);
      throw error;
    }

    // Signal to preload script that IPC is ready
    mainWindow.webContents.send('ipc-ready');

    // Only load content in dev mode here
    if (isDev) {
      logger.info('Loading main window content...');
      await loadMainWindowContent(mainWindow);
      logger.info('Main window content loaded successfully');
    }

    logger.info('Application initialization completed successfully');
    appInitializationComplete = true;
  } catch (error: any) {
    logger.error('Critical error during app initialization:', error);
    
    // Show a more detailed error dialog
    const errorDetails = error.stack || error.message || String(error);
    showErrorDialog(
      'Critical Error',
      `A critical error occurred during application startup:\n\n${errorDetails}\n\nThe application will now close.`
    );

    // Clean up any partially initialized services
    try {
      await shutdownServices();
    } catch (shutdownError: any) {
      logger.error('Error during service shutdown after initialization failure:', shutdownError);
    }

    // Force quit the app after error
    app.quit();
  } finally {
    isAppInitializing = false;
  }
});

/**
 * Handle application activation (macOS)
 */
app.on('activate', () => {
  // On macOS, recreate the window when the dock icon is clicked
  ensureWindow();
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
app.on('before-quit', async (event) => {
  logger.info('Application shutting down...');
  await shutdownServices();
});
