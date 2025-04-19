/**
 * Main entry point for the Electron application
 * Orchestrates the application startup, window creation, and service initialization
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { createWindow, ensureWindow, showErrorDialog, getMainWindow, closeAllWindows, loadMainWindowContent } from './electron/windowManager.js';
import { setupDevelopmentEnvironment, ensureDirectories, sendProgressUpdate } from './electron/appSetup.js';
import { initializeServices, shutdownServices, getServices } from './electron/serviceManager.js';
import { registerAllHandlers } from './electron/handlers/indexHandlers.js';
import { logger } from './utils/logger.js';

const isDev = process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';
const mainFilePath = fileURLToPath(import.meta.url);
const mainDirPath = path.dirname(mainFilePath);

// Update the Vite dev server URL
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3002';

// Export necessary functions for testing
export const testExports = {
  getServices,
  initializeServices,
  shutdownServices
};

// Set up error handlers for better debugging and stability
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', { error });
  showErrorDialog('Error', `An unexpected error occurred: ${error.message}`);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection:', { reason });
});

// Store the main window reference
let mainWindow = null;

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
    } catch (serviceError) {
      logger.error('*** IMMEDIATE ERROR DURING initializeServices ***:', serviceError);
      // Re-throw the error to be caught by the outer handler, or handle directly
      throw new Error(`Service initialization failed: ${serviceError.message}`);
    }
    
    if (!servicesInitialized) {
      throw new Error('Failed to initialize services');
    }
    
    // Get initialized services
    const services = getServices();
    const availableServices = Object.keys(services).filter(key => services[key]);
    logger.info('Available services:', availableServices.join(', '));
        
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
    const handlersRegistered = await registerAllHandlers(ipcMain, services, mainWindow); 
    if (!handlersRegistered) {
      throw new Error('Failed to register IPC handlers');
    }
    
    // Log registered handlers for debugging
    const registeredHandlers = ipcMain.eventNames();
    logger.info('Registered IPC handlers:', registeredHandlers.join(', ')); 
    
    // Only load content in dev mode here, as production loading is handled in createWindow()
    if (isDev) {
      // Load the content AFTER handlers are registered
      logger.info('Loading main window content...');
      await loadMainWindowContent(mainWindow);
      logger.info('Main window content loaded.');
    }
    
    logger.info('Application initialization completed successfully');
  } catch (error) {
    logger.error('Critical error during app initialization:', error);
    showErrorDialog(
      'Critical Error', 
      `A critical error occurred during application startup: ${error.message}\n\nThe application may not function correctly.`
    );
    
    // Try to clean up any partially initialized services
    try {
      await shutdownServices();
    } catch (shutdownError) {
      logger.error('Error during service shutdown after initialization failure:', shutdownError);
    }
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