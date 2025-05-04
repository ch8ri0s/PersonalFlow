/**
 * Window management module
 * Handles window creation, management, and UI-related functionality
 */
import { BrowserWindow, dialog, app } from 'electron';
import { join, dirname } from 'path';
import { logger } from '../utils/logger';
import { fileURLToPath } from 'url';
import fs from 'fs';
import path from 'path';

const isDev = process.env.NODE_ENV !== 'production';
// Determine development server URL; electron-vite injects ELECTRON_RENDERER_URL with the actual port
const DEV_SERVER_URL =
  process.env.ELECTRON_RENDERER_URL ||
  process.env.VITE_DEV_SERVER_URL ||
  `http://localhost:${process.env.VITE_DEV_SERVER_PORT || '3003'}`;
const MAX_RETRIES = 5;
const RETRY_DELAY = 1000;

// Keep a global reference of the window object to prevent garbage collection
let mainWindow: BrowserWindow | null = null;

/**
 * Creates the main application window
 * @returns {BrowserWindow} The created window
 */
export function createWindow(): BrowserWindow {
  // Check if window already exists
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    logger.info(`Window created with ID: ${mainWindow.id}`);
    return mainWindow;
  }

  logger.info('Creating main application window...');

  // Determine preload script path
  let preloadPath: string;
  // Use __dirname directly for CommonJS compatibility
  const __dirname =
    process.env.NODE_ENV === 'development'
      ? process.cwd()
      : path.resolve(path.dirname(''));

  if (isDev) {
    // Check if we're using dev-specific directories
    const devAppDir = process.env.ELECTRON_DEV_APP_DIR;
    if (devAppDir) {
      preloadPath = join(devAppDir, 'preload', 'preload.cjs');
    } else {
      preloadPath = join(
        process.cwd(),
        'dist-electron',
        'preload',
        'preload.cjs'
      );
    }
  } else {
    preloadPath = join(__dirname, '..', 'preload', 'preload.cjs');
  }

  logger.info(`Using preload script at: ${preloadPath}`);

  // Check if preload script exists
  if (!fs.existsSync(preloadPath)) {
    logger.warn(`Preload script not found at: ${preloadPath}`);
  } else {
    logger.info('Preload script found successfully');
  }

  // Create the window with secure defaults
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      // Enable sandbox for improved security
      sandbox: true,
    },
    show: false, // Don't show until content is loaded
    backgroundColor: '#ffffff',
  });

  // Load the app
  if (isDev) {
    // In development, load from Vite dev server
    logger.info(`Loading app from Vite dev server at ${DEV_SERVER_URL}`);
    loadMainWindowContent(mainWindow);
    mainWindow.webContents.openDevTools();
  } else {
    // In production, load the built files
    logger.info('Loading app from built files');
    mainWindow
      .loadFile(join(__dirname, '..', '..', 'dist', 'index.html'))
      .catch((err) => {
        logger.error('Failed to load built files:', err);
        showErrorDialog(
          'Application Error',
          `Failed to load application files: ${err.message}\n\nPlease reinstall the application.`
        );
      });
  }

  // Debug events
  mainWindow.webContents.on('dom-ready', () => {
    logger.info('DOM ready event fired');
    // Add null check before using mainWindow
    if (mainWindow) {
      mainWindow.webContents
        .executeJavaScript(
          'if (window.api) { console.log("API methods available:", Object.keys(window.api)); }'
        )
        .catch((err) => logger.error('Error executing JS:', err));
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    logger.info('Page loaded completely');
  });

  mainWindow.webContents.on(
    'did-fail-load',
    (event, errorCode, errorDescription) => {
      logger.error(`Failed to load: ${errorDescription} (${errorCode})`);
    }
  );

  // Show window when content is loaded to avoid flickering
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    logger.info('Main window is now visible');
  });

  // Handle window closing
  mainWindow.on('closed', () => {
    logger.info('Main window closed');
    mainWindow = null;
  });

  logger.info(`Window created with ID: ${mainWindow.id}`);
  return mainWindow;
}

/**
 * Loads the content for the main window with retry logic.
 * @param {BrowserWindow} window - The main window instance.
 * @description This function should ONLY be called in development mode.
 * In production, window loading is handled directly in createWindow() via loadFile().
 */
export async function loadMainWindowContent(
  window: BrowserWindow
): Promise<void> {
  // Choose dev server in development, or load static files in production
  const urlToLoad = isDev
    ? DEV_SERVER_URL
    : `file://${join(app.getAppPath(), 'dist/index.html')}`;
  logger.info(`Attempting to load URL: ${urlToLoad}`);
  try {
    await loadWithRetry(window, urlToLoad);
  } catch (error: any) {
    logger.error(
      `Failed to load main window content after multiple retries: ${error.message}`
    );
    
    // Try loading from the built files as a fallback
    logger.info("Attempting to load from built files as fallback...");
    try {
      await window.loadFile(join(app.getAppPath(), 'dist/index.html'));
      logger.info("Successfully loaded content from built files");
    } catch (fallbackError: any) {
      logger.error(`Failed to load from built files: ${fallbackError.message}`);
      showErrorDialog(
        'Application Load Error',
        `Could not load the application content. Please check your build configuration.`
      );
      app.quit(); // Quit if we can't load the main content
    }
  }
}

/**
 * Load URL with retry logic
 * @param {BrowserWindow} window - The window to load the URL in
 * @param {string} url - The URL to load
 * @param {number} retryCount - Current retry attempt
 */
async function loadWithRetry(
  window: BrowserWindow,
  url: string,
  retryCount = 0
): Promise<void> {
  try {
    await window.loadURL(url);
  } catch (error: any) {
    logger.error(
      `Failed to load URL (attempt ${retryCount + 1}/${MAX_RETRIES}):`,
      error
    );

    if (retryCount < MAX_RETRIES) {
      logger.info(`Retrying in ${RETRY_DELAY}ms...`);
      // Use setTimeout with await for proper async delay
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY));
      if (!window.isDestroyed()) {
        await loadWithRetry(window, url, retryCount + 1);
      } else {
        logger.warn('Window was destroyed during retry attempt.');
      }
    } else {
      logger.error('Max retries reached, throwing error');
      // Re-throw the error to be caught by loadMainWindowContent
      throw error;
    }
  }
}

/**
 * Get the main window or create it if it doesn't exist
 * @returns {BrowserWindow} The main window
 */
export function ensureWindow(): BrowserWindow {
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
export function showErrorDialog(title: string, message: string): void {
  logger.error('Error dialog shown:', { title, message });
  // Check if dialog module is available before showing error box
  if (dialog) {
    dialog.showErrorBox(title, message);
  } else {
    logger.error('Dialog module not available. Cannot show error box.');
  }
}

/**
 * Get the main window instance
 * @returns {BrowserWindow|null} The main window or null if it doesn't exist
 */
export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

/**
 * Closes all currently open Electron windows.
 */
export function closeAllWindows(): void {
  BrowserWindow.getAllWindows().forEach((window) => window.close());
  mainWindow = null;
  logger.info('All windows closed.');
}

// Set up enhanced error handling
process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught Exception:', { error, stack: error.stack });
  showErrorDialog(
    'Uncaught Exception',
    `${error.message}\n\nStack: ${error.stack}`
  );
});
