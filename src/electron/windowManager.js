/**
 * Window management module
 * Handles window creation, management, and UI-related functionality
 */
const { BrowserWindow, dialog } = require('electron');
const path = require('path');
const logger = require('../utils/logger');
const isDev = process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';

// Keep a global reference of the window object to prevent garbage collection
let mainWindow = null;

/**
 * Creates the main application window
 * @returns {BrowserWindow} The created window
 */
function createWindow() {
  // Check if window already exists
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    return mainWindow;
  }
  
  logger.info('Creating main application window...');
  
  // Create the window with secure defaults
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,  // For security
      contextIsolation: true,  // For security
      preload: path.join(__dirname, '..', 'preload.js')
    },
    show: false,  // Don't show until content is loaded
    backgroundColor: '#ffffff'
  });

  // Load the app
  if (isDev) {
    // In development, load from Vite dev server
    logger.info('Loading app from Vite dev server at http://localhost:3000');
    mainWindow.loadURL('http://localhost:3000').catch(err => {
      logger.error('Failed to connect to Vite dev server:', err);
      // Retry with increasing delays
      let retryCount = 0;
      const maxRetries = 5;
      
      const retryLoadWithDelay = (delay) => {
        setTimeout(() => {
          if (!mainWindow || mainWindow.isDestroyed()) return; // Window might have been closed
          
          logger.info(`Retry ${retryCount + 1}/${maxRetries} connecting to Vite server...`);
          mainWindow.loadURL('http://localhost:3000').catch(err => {
            retryCount++;
            if (retryCount < maxRetries) {
              retryLoadWithDelay(delay * 1.5); // Increase delay for next retry
            } else {
              logger.error('Failed to connect to Vite dev server after multiple retries');
              showErrorDialog(
                'Development Server Error',
                'Could not connect to the Vite development server at http://localhost:3000.\n\n' +
                'Please make sure the server is running by executing "npm run dev" in a separate terminal.'
              );
            }
          });
        }, delay);
      };
      
      retryLoadWithDelay(1000); // Start with 1 second delay
    });
    
    // Open DevTools in development mode
    mainWindow.webContents.openDevTools();
  } else {
    // In production, load the built files
    logger.info('Loading app from built files');
    mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html')).catch(err => {
      logger.error('Failed to load built files:', err);
      showErrorDialog(
        'Application Error',
        `Failed to load application files: ${err.message}\n\nPlease reinstall the application.`
      );
    });
  }

  // Show window when content is loaded to avoid flickering
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    logger.info('Main window is now visible');
  });

  // Handle window closing
  mainWindow.on('closed', () => {
    logger.info('Main window closed');
    mainWindow = null;
  });

  // Handle load failures
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    logger.error('Window failed to load:', errorCode, errorDescription);
    if (isDev) {
      // In development, retry loading if Vite server might not be ready
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL('http://localhost:3000');
        }
      }, 1000);
    }
  });

  return mainWindow;
}

/**
 * Get the main window or create it if it doesn't exist
 * @returns {BrowserWindow} The main window
 */
function ensureWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return createWindow();
  }
  
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  
  mainWindow.focus();
  return mainWindow;
}

/**
 * Shows an error dialog
 * @param {string} title - The dialog title
 * @param {string} message - The error message
 */
function showErrorDialog(title, message) {
  logger.error(`Error dialog shown: ${title} - ${message}`);
  dialog.showErrorBox(title, message);
}

/**
 * Get the main window instance
 * @returns {BrowserWindow|null} The main window or null if it doesn't exist
 */
function getMainWindow() {
  return mainWindow;
}

module.exports = {
  createWindow,
  ensureWindow,
  getMainWindow,
  showErrorDialog
}; 