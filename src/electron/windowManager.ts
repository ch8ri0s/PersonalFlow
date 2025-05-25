/**
 * Window management module
 * Handles window creation, management, and UI-related functionality
 */
import { BrowserWindow, dialog, app, session } from 'electron';
import { join, dirname } from 'path';
import { logger } from '../utils/logger';
import { fileURLToPath } from 'url';
import fs from 'fs';
import path from 'path';

const isDev = process.env.NODE_ENV !== 'production';
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3007';

// Keep a global reference of the window object to prevent garbage collection
let mainWindow: BrowserWindow | null = null;

/**
 * Sets up Content Security Policy
 */
function setupCSP() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          `default-src 'self' ${isDev ? VITE_DEV_SERVER_URL : ''};`,
          "script-src 'self' 'unsafe-inline' 'unsafe-eval';",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;",
          "font-src 'self' https://fonts.gstatic.com data:;",
          "img-src 'self' data: https:;",
          "connect-src 'self' https: ws: wss:;"
        ].join(' ')
      }
    });
  });
}

/**
 * Resolves the preload script path based on environment
 */
function resolvePreloadPath(): string {
  const projectRoot = process.cwd();
  
  // Development environment paths
  if (isDev) {
    const devPath = join(projectRoot, 'dist-electron/preload/preload.cjs');
    if (fs.existsSync(devPath)) {
      return devPath;
    }
    logger.warn(`Dev preload path not found at ${devPath}`);
  }

  // Production environment paths
  const prodPath = join(process.resourcesPath, 'dist-electron/preload/preload.cjs');
  if (fs.existsSync(prodPath)) {
    return prodPath;
  }
  logger.warn(`Prod preload path not found at ${prodPath}`);

  // Fallback paths
  const fallbackPaths = [
    join(projectRoot, 'dist-electron', 'preload', 'preload.cjs'),
    join(projectRoot, 'dist-electron', 'preload.cjs'),
    join(__dirname, '..', 'preload', 'preload.cjs'),
    join(__dirname, 'preload.cjs')
  ];

  for (const fallbackPath of fallbackPaths) {
    if (fs.existsSync(fallbackPath)) {
      return fallbackPath;
    }
  }

  throw new Error('Could not find preload script');
}

/**
 * Creates the main application window
 */
export function createWindow(): BrowserWindow {
  try {
    setupCSP();

    mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webSecurity: true,
        preload: resolvePreloadPath()
      }
    });

    if (isDev) {
      mainWindow.loadURL(VITE_DEV_SERVER_URL);
      mainWindow.webContents.openDevTools();
    } else {
      mainWindow.loadFile(join(process.resourcesPath, 'dist/index.html'));
    }

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    logger.info('Main window created successfully');
    return mainWindow;
  } catch (error) {
    logger.error('Error creating main window:', error as Record<string, any>);
    throw error;
  }
}

/**
 * Shows an error dialog
 */
export function showErrorDialog(title: string, content: string): void {
  dialog.showErrorBox(title, content);
}

/**
 * Gets the main window instance
 */
export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

/**
 * Closes all windows
 */
export function closeAllWindows(): void {
  if (mainWindow) {
    mainWindow.close();
  }
}

/**
 * Ensures a window exists, creating one if necessary
 */
export function ensureWindow(): BrowserWindow {
  if (!mainWindow) {
    mainWindow = createWindow();
  }
  return mainWindow;
}

/**
 * Loads the main window content (for development mode)
 */
export async function loadMainWindowContent(window: BrowserWindow): Promise<void> {
  try {
    if (isDev) {
      await window.loadURL(VITE_DEV_SERVER_URL);
    } else {
      await window.loadFile(join(process.resourcesPath, 'dist/index.html'));
    }
    logger.info('Main window content loaded successfully');
  } catch (error) {
    logger.error('Error loading main window content:', error as Record<string, any>);
    throw error;
  }
}
