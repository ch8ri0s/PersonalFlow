/**
 * Main entry point for the Electron application
 * Orchestrates the application startup, window creation, and service initialization
 */
const { app } = require('electron');
const isDev = process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';
const logger = require('./utils/logger');
const path = require('path');

// Import our modularized components
const { createWindow, ensureWindow, showErrorDialog } = require('./electron/windowManager');
const { setupDevelopmentEnvironment, ensureDirectories, sendProgressUpdate } = require('./electron/appSetup');
const { initializeServices, shutdownServices, getServices } = require('./electron/serviceManager');
const { setupIpcHandlers } = require('./electron/ipcHandlers');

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
  
  // Setup development environment if needed
  if (isDev) {
    setupDevelopmentEnvironment();
  }
  
  // Ensure required directories exist and have correct permissions
  const directoriesReady = ensureDirectories();
  if (!directoriesReady) {
    logger.error('Failed to initialize directories');
    return;
  }
  
  // Create the main application window
  mainWindow = createWindow();
  
  try {
    // Initialize services (database, contacts, settings, etc.)
    logger.info('Initializing services...');
    const servicesInitialized = await initializeServices();
    
    if (!servicesInitialized) {
      logger.error('Failed to initialize services, some functionality may be limited');
      sendProgressUpdate('services-init-failed', 0, 'Service initialization failed');
    } else {
      logger.info('All services initialized successfully');
    }
    
    // Set up IPC handlers for communication with renderer process
    // Pass services and mainWindow to setupIpcHandlers
    const services = getServices();
    const handlersRegistered = setupIpcHandlers(services, mainWindow);
    
    if (!handlersRegistered) {
      logger.error('Failed to register IPC handlers, some functionality may be limited');
    } else {
      logger.info('IPC handlers registered successfully');
    }
    
    logger.info('Application initialization completed successfully');
  } catch (error) {
    logger.error('Critical error during app initialization:', error);
    showErrorDialog(
      'Critical Error', 
      `A critical error occurred during application startup: ${error.message}\n\nThe application may not function correctly.`
    );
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

// Export necessary functions for testing
if (process.env.NODE_ENV === 'test') {
  module.exports = {
    getServices,
    initializeServices,
    shutdownServices
  };
} 