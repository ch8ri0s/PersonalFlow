/**
 * Window management module
 * Handles window creation, management, and UI-related functionality
 */
import { BrowserWindow, dialog, app, session } from 'electron';
import { join } from 'path';
import { logger } from '../utils/logger';
import fs from 'fs';
import path from 'path';
import { getCSPWithFreshNonce, getCurrentNonce } from './cspConfig';

const isDev = process.env.NODE_ENV !== 'production';
const VITE_DEV_SERVER_URL =
  process.env.VITE_DEV_SERVER_URL || 'http://localhost:3003';

// Keep a global reference of the window object to prevent garbage collection
let mainWindow: BrowserWindow | null = null;

/**
 * Sets up Content Security Policy with fresh nonce for each request
 * DEVELOPMENT: Basic CSP applied to reduce Electron security warnings
 */
function setupCSP() {
  // Apply relaxed CSP in development to reduce security warnings
  if (isDev) {
    logger.info(
      'Development mode: Applying relaxed CSP to reduce Electron security warnings'
    );
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      const cspHeader = getCSPWithFreshNonce();
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': cspHeader,
        },

      });
    });
    return;
  }

  // Only apply CSP in production
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    // Generate fresh CSP with new nonce for each request
    const cspHeader = getCSPWithFreshNonce();
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': cspHeader,
      },

    });
  });

  // Also set up request interception to inject nonce into HTML for production builds
  session.defaultSession.protocol.interceptFileProtocol(
    'file',
    (request, callback) => {
      const url = request.url.substr(7); // Remove 'file://' prefix

      // If it's the main HTML file, inject the nonce
      if (url.endsWith('index.html')) {
        try {
          let content = fs.readFileSync(url, 'utf8');
          const currentNonce = getCurrentNonce();

          // Inject nonce into any inline scripts
          content = content.replace(
            /<script(?!\s+src)([^>]*)>/gi,
            `<script nonce="${currentNonce}"$1>`
          );

          // Create a temporary file with the modified content
          const tempPath = path.join(
            app.getPath('temp'),
            'index-with-nonce.html'
          );
          fs.writeFileSync(tempPath, content);
          callback(tempPath);
        } catch (error) {
          logger.error(
            'Error injecting nonce into HTML:',
            error as Record<string, any>
          );
          callback(url);
        }
      } else {
        callback(url);
      }
    }
  );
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
  const prodPath = join(
    process.resourcesPath,
    'dist-electron/preload/preload.cjs'
  );
  if (fs.existsSync(prodPath)) {
    return prodPath;
  }
  logger.warn(`Prod preload path not found at ${prodPath}`);

  // Fallback paths
  const fallbackPaths = [
    join(projectRoot, 'dist-electron', 'preload', 'preload.cjs'),
    join(projectRoot, 'dist-electron', 'preload.cjs'),
    join(__dirname, '..', 'preload', 'preload.cjs'),
    join(__dirname, 'preload.cjs'),
  ];

  for (const fallbackPath of fallbackPaths) {
    if (fs.existsSync(fallbackPath)) {
      return fallbackPath;
    }
  }

  throw new Error('Could not find preload script');
}

/**
 * Get the appropriate icon path for the current platform
 */
function getIconPath(): string | undefined {
  const platform = process.platform;
  let iconPath: string | undefined;

  if (platform === 'darwin') {
    // macOS uses .icns files
    iconPath = isDev
      ? join(process.cwd(), 'assets', 'icon-dev.icns')
      : join(process.cwd(), 'assets', 'icon.icns');
  } else if (platform === 'win32') {
    // Windows uses .ico files
    iconPath = isDev
      ? join(process.cwd(), 'assets', 'icon-dev.ico')
      : join(process.cwd(), 'assets', 'icon.ico');
  } else {
    // Linux uses .png files
    iconPath = isDev
      ? join(process.cwd(), 'assets', 'icon-dev.png')
      : join(process.cwd(), 'assets', 'icon.png');
  }

  // Verify icon file exists
  if (iconPath && !fs.existsSync(iconPath)) {
    logger.warn(`Icon file not found: ${iconPath}`);
    // Fallback to PNG if platform-specific icon not found
    const fallbackIcon = isDev
      ? join(process.cwd(), 'assets', 'icon-dev.png')
      : join(process.cwd(), 'assets', 'icon.png');

    if (fs.existsSync(fallbackIcon)) {
      iconPath = fallbackIcon;
      logger.info(`Using fallback icon: ${iconPath}`);
    } else {
      iconPath = undefined;
    }
  }

  return iconPath;
}

/**
 * Creates the main application window
 */
export function createWindow(): BrowserWindow {
  try {
    setupCSP();

    // Determine the icon path based on environment
    const iconPath = isDev
      ? join(process.cwd(), 'assets', 'icon-dev.png')
      : join(process.cwd(), 'assets', 'icon.png');


    mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      icon: iconPath,
      title: isDev ? 'PersonalFlow CRM (Dev)' : 'PersonalFlow CRM',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        preload: resolvePreloadPath(),
      },
    });

    if (isDev) {
      mainWindow.loadURL(VITE_DEV_SERVER_URL);
      mainWindow.webContents.openDevTools();
    } else {
      // Try different paths for production HTML file
      const possiblePaths = [
        // Packaged app path
        join(process.resourcesPath, 'dist/index.html'),
        // Local production testing path
        join(process.cwd(), 'dist/index.html'),
        // Fallback paths
        join(__dirname, '..', '..', 'dist', 'index.html'),
        join(__dirname, 'dist', 'index.html'),
      ];

      let htmlPath: string | null = null;
      for (const path of possiblePaths) {
        if (fs.existsSync(path)) {
          htmlPath = path;
          break;
        }
      }

      if (htmlPath) {
        logger.info(`Loading production HTML from: ${htmlPath}`);
        mainWindow.loadFile(htmlPath);
      } else {
        logger.error('Could not find production HTML file', {
          possiblePaths,
          resourcesPath: process.resourcesPath,
          cwd: process.cwd(),
          __dirname,
        });
        throw new Error('Could not find production HTML file');
      }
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
  try {
    if (dialog && typeof dialog.showErrorBox === 'function') {
      dialog.showErrorBox(title, content);
    } else {
      // Fallback to console if dialog is not available
      logger.error(`ERROR: ${title} - ${content}`);
    }
  } catch (error) {
    // Fallback to console if dialog fails
    logger.error(`ERROR: ${title} - ${content}`);
    logger.error('Dialog error:', { error });
  }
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
export async function loadMainWindowContent(
  window: BrowserWindow
): Promise<void> {
  try {
    if (isDev) {
      await window.loadURL(VITE_DEV_SERVER_URL);
    } else {
      await window.loadFile(join(process.resourcesPath, 'dist/index.html'));
    }
    logger.info('Main window content loaded successfully');
  } catch (error) {
    logger.error(
      'Error loading main window content:',
      error as Record<string, any>
    );
    throw error;
  }
}
