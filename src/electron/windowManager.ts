// SPDX-License-Identifier: EUPL-1.2
/**
 * Window management module
 * Handles window creation, management, and UI-related functionality
 */
import { app, BrowserWindow, dialog, session, shell } from 'electron';
import { join } from 'node:path';
import { logger } from '../utils/logger';
import fs from 'node:fs';
import { toCspSources } from '../services/kg/privacy/NetworkAllowlistService';
import { installSessionGuard } from './security/networkGuard';
import { evaluateExternalWebUrl } from './security/externalUrlPolicy';

// electron-vite compiles with ESM; the CLI build uses CommonJS where __dirname is a global.
// Use __dirname directly — it is always defined in the Electron (ESM via electron-vite, which
// injects __dirname) and CLI (CJS) build contexts.

// E2E tests launch the unpackaged dist-electron build directly. They must
// load the built dist/index.html from disk, not the Vite dev server, so
// treat TESTING=true as "not dev" regardless of packaging status.
const isDev =
  process.env.TESTING !== 'true' &&
  (!app.isPackaged ||
    process.env.NODE_ENV === 'development' ||
    process.env.ELECTRON_DEV === 'true');
const VITE_DEV_SERVER_URL =
  process.env.VITE_DEV_SERVER_URL || 'http://localhost:3003';

// Keep a global reference of the window object to prevent garbage collection
let mainWindow: BrowserWindow | null = null;

/**
 * Content Security Policy configuration
 * Provides defense-in-depth against XSS and code injection attacks
 *
 * Story 6-11: CSP connect-src restricts where the renderer may connect.
 * The sources are derived from ALLOWED_DOMAINS via toCspSources() rather than
 * duplicated here — the two lists previously drifted apart.
 *
 * Fonts and styles are local: nothing loads from an external font CDN, so no
 * remote host appears in style-src/font-src.
 * See docs/04-specification/patterns/network-allowlist-enforcement.md
 */
function setupCSP(): void {
  // Single source of truth: NetworkAllowlistService (Story 6-11)
  const allowedConnectSources = ["'self'", ...toCspSources()].join(' ');

  const cspPolicy = isDev
    ? [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval'", // Required for Vite HMR
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self' ws://localhost:* http://localhost:* http://127.0.0.1:* " +
          allowedConnectSources, // Dev + allowlisted domains (127.0.0.1 for LinkedIn extension health check)
        "worker-src 'self' blob:",
      ].join('; ')
    : [
        "default-src 'self'",
        "script-src 'self'", // No unsafe-inline/eval in production
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        `connect-src ${allowedConnectSources}`, // Story 6-11: only allowlisted domains
        "worker-src 'self' blob:",
        'upgrade-insecure-requests',
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; ');

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': cspPolicy,
      },
    });
  });

  // CSP declares the policy to the renderer; the guard enforces it for every
  // request Chromium makes, including ones CSP does not cover.
  installSessionGuard(session.defaultSession);

  logger.info(
    `CSP configured for ${isDev ? 'development' : 'production'} mode`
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

  // Production: preload is inside the asar archive when packaged.
  // For E2E tests (TESTING=true), the unpackaged dist lives at the
  // project root, so app.getAppPath() points the wrong place — fall
  // back to process.cwd() in that case.
  const appRoot =
    process.env.TESTING === 'true' ? process.cwd() : app.getAppPath();
  const prodPath = join(appRoot, 'dist-electron', 'preload', 'preload.cjs');
  if (fs.existsSync(prodPath)) {
    return prodPath;
  }
  logger.warn(`Prod preload path not found at ${prodPath}`);

  // Fallback paths
  const fallbackPaths = [
    join(process.resourcesPath, 'dist-electron', 'preload', 'preload.cjs'),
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

export interface CreateWindowOptions {
  /**
   * Show the window once created (default true). A background start
   * (`--background`, Story 70.6) creates it hidden.
   */
  show?: boolean;
}

/**
 * Creates the main application window
 */
export function createWindow(options: CreateWindowOptions = {}): BrowserWindow {
  try {
    setupCSP();

    // Determine the icon path based on environment
    const iconPath = isDev
      ? join(process.cwd(), 'assets', 'icon-dev.png')
      : join(process.cwd(), 'assets', 'icon.png');

    mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      show: options.show ?? true,
      icon: iconPath,
      title: isDev ? 'PersonalFLOW (Dev)' : 'PersonalFLOW',
      ...(process.platform === 'darwin'
        ? {
            titleBarStyle: 'hiddenInset' as const,
            trafficLightPosition: { x: 12, y: 16 },
          }
        : {}),
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        // SECURITY: webSecurity=false in dev disables same-origin policy, required for
        // Vite HMR cross-origin requests. Always true in production builds. Accepted risk
        // because dev mode is localhost-only and never shipped. (SEC-OWASP-007)
        webSecurity: !isDev,
        preload: resolvePreloadPath(),
      },
    });

    if (isDev) {
      mainWindow.loadURL(VITE_DEV_SERVER_URL);
      // A hidden (background) start opens no DevTools window either.
      if (options.show !== false) mainWindow.webContents.openDevTools();
    } else {
      // app.getAppPath() resolves inside the asar archive correctly
      // when packaged, but for the unpackaged dist used in E2E tests it
      // points at dist-electron/main, so dist/ is not a sibling there.
      // Fall back to process.cwd() (project root) when running tests.
      const appRoot =
        process.env.TESTING === 'true' ? process.cwd() : app.getAppPath();
      const htmlPath = join(appRoot, 'dist', 'index.html');
      logger.info(`Loading production HTML from: ${htmlPath}`);
      mainWindow.loadFile(htmlPath);
    }

    // A crashed renderer leaves a white window; without this the log of such a
    // start looks healthy.
    mainWindow.webContents.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit') return;
      logger.error('Main window process stopped unexpectedly', {
        reason: details.reason,
        exitCode: details.exitCode,
      });
    });

    // SECURITY: Prevent navigation to external URLs
    mainWindow.webContents.on('will-navigate', (event, url) => {
      const allowedOrigins = isDev ? ['localhost', '127.0.0.1'] : [];
      try {
        const parsedUrl = new URL(url);
        if (!allowedOrigins.some((o) => parsedUrl.hostname === o)) {
          event.preventDefault();
          logger.warn('Blocked navigation to external URL:', { url });
        }
      } catch {
        event.preventDefault();
      }
    });

    // SECURITY: window.open() and target="_blank" links never open an
    // Electron window. A link the shared policy allows (http/https, no
    // embedded credentials, no IP host — DW-1282) goes to the system browser.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      const verdict = evaluateExternalWebUrl(url);
      if (verdict.allowed) {
        shell.openExternal(verdict.url.href).catch((error: unknown) => {
          logger.error('Failed to open link in the browser', {
            error: error instanceof Error ? error.message : String(error),
          });
        });
      } else {
        logger.warn('Blocked opening a link in the browser', {
          reason: verdict.reason,
        });
      }
      return { action: 'deny' };
    });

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
      await window.loadFile(join(app.getAppPath(), 'dist', 'index.html'));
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
