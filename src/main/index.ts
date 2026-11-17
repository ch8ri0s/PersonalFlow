// SPDX-License-Identifier: EUPL-1.2
/**
 * Main entry point for the Electron application
 * Orchestrates the application startup, window creation, and service initialization
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import dotenv from 'dotenv';

// Load environment variables from .env files (dev only — .env.local doesn't exist in packaged apps).
// Note: GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI are injected at build time via Vite `define`
// in electron.vite.config.js, so this runtime loading is only needed for other env vars.
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });

// Test hook: allow E2E tests to simulate an older app version
if (process.env.TESTING === 'true' && process.env.FORCE_APP_VERSION) {
  app.getVersion = () => process.env.FORCE_APP_VERSION!;
}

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
import {
  registerHandlersWithFactory,
  shutdownHandlers,
} from '../electron/handlers/registerHandlers';
import {
  startTaskReminders,
  stopTaskReminders,
} from '../electron/taskReminders';
import {
  startMacosExtensionBridge,
  stopMacosExtensionBridge,
} from '../electron/main/macosExtensionBridge';
import {
  discardAgentLedgerFilesSync,
  startAgentLedger,
  stopAgentLedger,
} from '../electron/main/agentLedger';
import { installAgentDispatcher } from '../electron/main/agentDispatcher/installAgentDispatcher';
import { ObservationRepository } from '../repositories/ObservationRepository';
import {
  registerEarlyOnboardingHandler,
  registerEarlyStubHandlers,
} from '../electron/handlers/earlyHandlers';
import { startConsentBackfill } from '../electron/initialization/consent-backfill-wiring';
import { installNodeGuard } from '../electron/security/networkGuard';
import { logger } from '../utils/logger';
// AppSecurityService removed - security is now simplified for single-user desktop app
import { Services } from '../types/serviceManager';
import {
  startOAuthCallbackServer,
  stopOAuthCallbackServer,
} from '../electron/oauthCallbackServer';
import InitializationManager from './initialization/InitializationManager';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import * as semver from 'semver';
import { rmSync } from 'node:fs';

const nodeRequire = createRequire(import.meta.url);

/**
 * Parse a version with the same `semver` instance electron-updater uses.
 * App-level SemVer objects fail updater comparisons with
 * `Invalid version. Must be a string. Got type "object"` when two copies of
 * the package are installed (root vs electron-updater nested).
 */
function parseVersionForElectronUpdater(version: string): semver.SemVer | null {
  const updaterSemverPath = nodeRequire.resolve('semver', {
    paths: [path.dirname(nodeRequire.resolve('electron-updater'))],
  });
  const updaterSemver = nodeRequire(updaterSemverPath) as typeof semver;
  return updaterSemver.parse(version);
}

const isDev =
  !app.isPackaged ||
  process.env.NODE_ENV === 'development' ||
  process.env.ELECTRON_DEV === 'true';

// Enable Chrome remote debugging in dev so DevTools MCP can connect at port 9222.
// Must be called before app.whenReady(). Skipped under e2e (TESTING=true):
// Playwright passes its own --remote-debugging-port=0, and forcing 9222 makes
// electron.launch time out whenever another process (an editor, a browser)
// already holds that port.
if (isDev && process.env.TESTING !== 'true') {
  app.commandLine.appendSwitch('remote-debugging-port', '9222');
}

// Version checking handled by SimpleVersionCheckService through IPC handlers
// See src/services/update/SimpleVersionCheckService.ts

// Export necessary functions for testing
export const testExports = {
  getServices,
  initializeServices,
  shutdownServices,
};

// Helper function to format service health status
function formatServiceHealthStatus([_, status]: [string, any]) {
  return {
    ...status,
    error: status.error?.message, // Don't send full error object
  };
}

// Set up error handlers for better debugging and stability
process.on('uncaughtException', (error: Error) => {
  try {
    logger.error('Uncaught Exception:', { error: error.message });
    showErrorDialog('Error', `An unexpected error occurred: ${error.message}`);
  } catch {
    // Fallback to stderr if logger itself fails
    // eslint-disable-next-line no-console
    console.error('Uncaught Exception (logger unavailable):', error.message);
  }
});

process.on(
  'unhandledRejection',
  (reason: unknown, _promise: Promise<unknown>) => {
    try {
      logger.error('Unhandled Promise Rejection:', { reason });
    } catch {
      // eslint-disable-next-line no-console
      console.error(
        'Unhandled Promise Rejection (logger unavailable):',
        reason
      );
    }
  }
);

// Store the main window reference
let mainWindow: BrowserWindow | null = null;

/**
 * Set up macOS dock icon for development mode
 */
function setupDevelopmentDockIcon(): void {
  if (process.platform === 'darwin' && isDev) {
    const fs = require('node:fs');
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
 * Handle InitializationManager critical-only phase (DB + SecureConfig).
 * Deferred phases (Gmail token check, optional services) run concurrently
 * with serviceManager initialization for faster startup.
 */
async function handleCriticalInitialization(): Promise<boolean> {
  logger.info(
    '🔐 Running critical initialization with InitializationManager...'
  );
  const initManager = InitializationManager.getInstance();
  const initResult = await initManager.initializeCriticalOnly();

  if (!initResult.success) {
    logger.error(
      'InitializationManager failed - critical services unavailable'
    );
    return false;
  }

  if (initResult.warnings.length > 0) {
    initResult.warnings.forEach((warning) => logger.warn(warning));
  }

  return true;
}

/**
 * Validate initialized services
 */
function validateInitializedServices(services: Services | null): boolean {
  if (!services) {
    logger.error('Services not properly initialized');
    return false;
  }

  const availableServices = Object.keys(services).filter(
    (key) => services[key as keyof Services]
  );
  logger.info('Available services: ' + availableServices.join(', '));

  if (availableServices.length === 0) {
    logger.error('No services available after initialization');
    return false;
  }

  logger.info('✅ All services initialized successfully');
  return true;
}

/**
 * Notify renderer that services are ready
 */
function notifyRendererServicesReady(mainWindow: BrowserWindow): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('services-ready');
    logger.info('Services ready notification sent to renderer');
  }
}

/**
 * Initialize services and IPC handlers
 */
async function initializeServicesAndHandlers(
  mainWindow: BrowserWindow
): Promise<boolean> {
  try {
    // Phase 1: Critical initialization only (DB + SecureConfig)
    const initManagerSuccess = await handleCriticalInitialization();
    if (!initManagerSuccess) {
      return false;
    }

    // Phase 1.5: Register critical handlers early so the renderer
    // can poll without IPC errors while full service init completes
    registerEarlyOnboardingHandler();
    registerEarlyStubHandlers();

    // Phase 2: Run deferred init (optional services) concurrently
    // with service manager — neither depends on the other
    const initManager = InitializationManager.getInstance();
    const deferredInitPromise = initManager
      .initializeDeferredServices()
      .catch((error) => {
        logger.warn('Deferred initialization failed (non-critical):', {
          error: error instanceof Error ? error.message : String(error),
        });
      });

    // Phase 3: Legacy service manager
    const servicesInitialized = await initializeServices();
    if (!servicesInitialized) {
      logger.warn('initializeServices returned false.');
      return false;
    }

    // Phase 3: Validate services
    const services = getServices();
    if (!validateInitializedServices(services)) {
      return false;
    }

    // Log security setup (simplified for single-user desktop app)
    logger.info('Security simplified for single-user desktop app');
    logger.info(
      'App security initialized successfully (simplified for single-user desktop app)'
    );
    logger.info('Services are now available to IPC handlers');

    // LinkedIn services are now registered by LinkedInPlugin via PluginRegistry (Story 35.1)

    // Start OAuth callback server for Chrome extension connectivity
    try {
      await startOAuthCallbackServer(mainWindow);
      logger.info('OAuth callback server started for LinkedIn extension');
    } catch (error) {
      logger.warn('Failed to start OAuth callback server (non-critical)', {
        error: (error as Error).message,
      });
    }

    // Phase 4: Initialize data connectors
    if (services!.kgEntityService && services!.kgSettingsService) {
      try {
        const { initializeConnectors } =
          await import('../electron/connectorInit');
        await initializeConnectors(
          services!.kgEntityService,
          services!.kgSettingsService
        );
        logger.info('✅ Data connectors initialized successfully');
      } catch (error) {
        logger.error('Failed to initialize connectors:', error as Error);
        // Don't fail startup if connectors fail to initialize
      }
    }

    // Ensure deferred initialization completes before we finish
    await deferredInitPromise;

    // Phase 5.5: Register plugin health (non-blocking — don't delay handler registration)
    void initManager.registerPluginHealth(services!.pluginRegistry);

    // Phase 6: Notify renderer — deferred to after handler registration
    // (moved to registerServiceHandlers to avoid race condition where
    // renderer calls IPC channels before handlers are registered)

    return true;
  } catch (serviceError) {
    logger.error(
      '*** ERROR DURING BACKGROUND SERVICE INITIALIZATION ***:',
      serviceError as Error
    );
    return false;
  }
}

/**
 * Initialize services in background (non-blocking)
 * Extracted to avoid nested callbacks in app.whenReady()
 */
function initializeServicesInBackground(window: BrowserWindow): void {
  initializeServicesAndHandlers(window)
    .then((servicesInitialized) => {
      if (!servicesInitialized) {
        logger.error(
          'Failed to initialize services - some features may not work'
        );
        return;
      }
      return registerServiceHandlers(window);
    })
    .catch((error) => {
      logger.error('Background service initialization failed:', {
        message: (error as Error).message,
        stack: (error as Error).stack,
      });
    });
}

/**
 * Register service-dependent IPC handlers
 * Extracted to avoid nested callbacks
 */
async function registerServiceHandlers(window: BrowserWindow): Promise<void> {
  logger.info('Registering service-dependent IPC handlers...');
  const services = getServices();

  if (!services) {
    logger.error('Services not available after initialization');
    return;
  }

  await registerHandlersWithFactory(services as any, window);
  logger.info('All IPC handlers registered successfully');

  // Story 62.1 — grandfather integrations that were already connected before
  // consent-on-activation existed. Uses the host ConsentService from the
  // Services bag (ElectronAdapter.privacy) — single consent authority.
  // Fire-and-forget and internally isolated — a throw here would abort bootstrap.
  // A missing service counts as a failed run (Epic 62 retro item 22).
  startConsentBackfill(services);

  // Notify renderer AFTER handlers are registered (prevents race condition
  // where renderer calls kg:settings:getAll before handler exists)
  notifyRendererServicesReady(window);

  // M9 — task reminders: arm the desktop reminder scheduler now that the
  // task handlers can serve (and notify) it. Non-fatal.
  startTaskReminders(services as any).catch((error) => {
    logger.warn('Task reminders failed to start', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  logger.info('Main window and services initialization complete');

  // Silent update check after handlers are ready (AC1: silent check on startup)
  performSilentUpdateCheck(services, window);

  // Epic 64 — macOS extension bridge. Started only now: the socket's existence
  // is the "Electron is running" signal personalFlowBroker probes, so opening
  // it before services are ready would invite intents the app cannot serve.
  // `log_interaction` writes an observation, so the repo is built here from
  // the live database handle — passing null would make that intent answer
  // SERVICE_UNAVAILABLE forever.
  const extensionDb = (services as any).db;
  startMacosExtensionBridge({
    kgEntityService: (services as any).kgEntityService,
    kgSearchService: (services as any).kgSearchService,
    observationRepository: extensionDb
      ? new ObservationRepository(extensionDb)
      : null,
  })
    .then((status) => {
      logger.info('macOS extension bridge status', { ...status });
    })
    .catch((error) => {
      logger.warn('macOS extension bridge failed to start', {
        error: error instanceof Error ? error.message : String(error),
      });
    });

  // Story 70.1 — agent ledger. Bound only now (services ready), and only when
  // `mcp_enabled` is on and this process holds the single-instance lock;
  // `startAgentLedger` checks both and never throws. Turning the setting on
  // or off later binds or unbinds it from the settings handler.
  void startAgentLedger({
    getSettingsService: () => getServices()?.kgSettingsService ?? null,
    getAuditLogService: () => getServices()?.auditLogService ?? null,
  }).then((status) => {
    logger.info('Agent ledger status', { ...status });
  });
  void installAgentDispatcher(); // Story 70.2: serve agent tools
}

/**
 * Configure autoUpdater for E2E testing mode.
 * - Sets forceDevUpdateConfig so electron-updater runs outside a packaged app.
 * - Clears any stale updater cache so each test starts fresh.
 * - Resets currentVersion when FORCE_APP_VERSION is active.
 * - Sets autoDownload=false last so it always wins over wireAutoUpdateSetting.
 */
function configureAutoUpdaterForTesting(autoUpdater: any): void {
  // forceDevUpdateConfig lets electron-updater run outside a packaged app.
  // Also set updateConfigPath explicitly — electron-updater resolves
  // dev-app-update.yml from app.getAppPath() which is dist-electron/main/
  // after electron-vite build, but the file lives at the project root.
  autoUpdater.forceDevUpdateConfig = true;
  autoUpdater.updateConfigPath = path.join(process.cwd(), 'dev-app-update.yml');

  // Clear any previously cached update so each test run starts fresh.
  // Without this, a cached update.zip causes electron-updater to emit
  // update-downloaded immediately, skipping the progress phase entirely.
  try {
    // 'cache' is valid at runtime but not in Electron's TS typings
    const cacheDir = (app.getPath as (name: string) => string)('cache');
    const updaterCache = path.join(cacheDir, 'personalflow-updater');
    rmSync(updaterCache, { recursive: true, force: true });
    logger.info('E2E: cleared updater cache for a clean test run');
  } catch {
    // best-effort
  }

  if (process.env.FORCE_APP_VERSION) {
    // autoUpdater.currentVersion is cached at singleton creation time, before
    // the app.getVersion() patch runs.  Reset it so version comparison is correct.
    const overrideVersion = parseVersionForElectronUpdater(
      process.env.FORCE_APP_VERSION
    );
    if (overrideVersion) {
      autoUpdater.currentVersion = overrideVersion;
      logger.info(
        `FORCE_APP_VERSION: reset autoUpdater.currentVersion to ${process.env.FORCE_APP_VERSION}`
      );
    }
  }

  // Set autoDownload=false last so it always wins over wireAutoUpdateSetting
  autoUpdater.autoDownload = false;
}

/**
 * Perform a silent update check on startup (AC1)
 * Non-blocking - failures are logged but never prevent app usage (NFR-R2)
 *
 * Uses autoUpdater.checkForUpdates() directly instead of creating a separate
 * SimpleVersionCheckService instance. The event handlers configured in
 * updateHandlers.ts (configureAutoUpdater) will forward the result to the renderer.
 */
function performSilentUpdateCheck(
  services: Services,
  _window: BrowserWindow
): void {
  // E2E: the startup check hits the live release feed on every app launch.
  // Only the @slow auto-update spec wants that, and it sets FORCE_APP_VERSION.
  // Everywhere else it is network noise, and on Linux CI (no Linux feed is
  // published) its update-error trips the specs' no-console-errors assertion.
  if (
    process.env.TESTING === 'true' &&
    !app.isPackaged &&
    !process.env.FORCE_APP_VERSION
  ) {
    logger.info('E2E: startup update check skipped (FORCE_APP_VERSION unset)');
    return;
  }

  // Delay to let UI fully render before checking
  setTimeout(async () => {
    try {
      // Read auto-update preference from settings
      const settingsService = services.kgSettingsService;
      if (settingsService) {
        const autoUpdateSetting =
          await settingsService.getSetting('app.autoUpdate');
        if (autoUpdateSetting.success && autoUpdateSetting.data === false) {
          logger.info('Silent update check skipped - auto-update disabled');
          return;
        }
      }

      // Use the shared autoUpdater instance directly. The event handlers
      // configured by configureAutoUpdater() in updateHandlers.ts will
      // forward update-available / update-error events to the renderer.
      const { autoUpdater } = (await import('electron-updater')).default;
      // In E2E testing the app is not packaged, so electron-updater skips the
      // check unless forceDevUpdateConfig is set. The dev-app-update.yml at
      // the project root provides the feed URL for this mode.
      //
      // Additionally, autoUpdater.currentVersion is cached at singleton creation
      // time (before our app.getVersion patch runs), so we must reset it here
      // when FORCE_APP_VERSION is active.
      if (process.env.TESTING === 'true' && !app.isPackaged) {
        configureAutoUpdaterForTesting(autoUpdater);
      }
      logger.info('Starting silent update check via autoUpdater');
      await autoUpdater.checkForUpdates();
    } catch (error) {
      // NFR-R2: update failure must not prevent app use
      logger.warn('Silent update check failed (non-blocking):', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, 5000);
}

/**
 * Initialize the application when Electron is ready
 */
app.whenReady().then(async () => {
  logger.info('Application starting...');

  // Enforce the network allowlist on main-process fetch before any service
  // exists, so no integration can open a connection ahead of the policy.
  // Story 6-11 — docs/04-specification/patterns/network-allowlist-enforcement.md
  installNodeGuard();

  try {
    // Seed the phone-number formatter with the OS-detected country so
    // the renderer and any backend code that parses phones without an
    // explicit region falls back to a sensible default. The util can't
    // import 'electron' directly (it also runs in renderer + tests), so
    // the main process pushes the value at startup.
    try {
      const { setSystemDefaultCountry } =
        await import('../services/kg/contacts/phoneNumberUtils');
      const code = app.getLocaleCountryCode();
      if (code && /^[A-Z]{2}$/.test(code)) {
        setSystemDefaultCountry(
          code as Parameters<typeof setSystemDefaultCountry>[0]
        );
      }
    } catch (err) {
      logger.debug('Could not seed phone formatter system country', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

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

    // OAuth callback server will start on-demand when Gmail OAuth flow begins

    // Register system handlers IMMEDIATELY before service initialization
    // This allows frontend to check readiness and send logs
    logger.info('Registering system IPC handlers (non-blocking)...');
    const { registerSystemHandlersOnly } =
      await import('../electron/handlers/registerHandlers');
    registerSystemHandlersOnly();
    logger.info(
      'System handlers registered - frontend can now check readiness'
    );

    // Initialize services in background (non-blocking for faster UI startup)
    logger.info('Starting service initialization in background...');
    initializeServicesInBackground(mainWindow!);

    // System info handler
    ipcMain.handle('system:getAppInfo', () => {
      return {
        version: app.getVersion(),
        isDev: isDev,
        platform: process.platform,
        electronVersion: process.versions.electron,
        nodeVersion: process.versions.node,
      };
    });

    // Version info handler — registered early (no services needed)
    // so the renderer can display version immediately without waiting for service init
    ipcMain.handle('version:getInfo', () => {
      return {
        success: true,
        data: {
          current: app.getVersion(),
          version: app.getVersion(),
          updateAvailable: false,
          platform: process.platform,
          arch: process.arch,
          electronVersion: process.versions.electron,
          nodeVersion: process.versions.node,
          chromeVersion: process.versions.chrome,
          isDev: !app.isPackaged,
        },
      };
    });

    // Service health handlers for InitializationManager
    ipcMain.handle('system:getServiceHealth', async () => {
      const initManager = InitializationManager.getInstance();
      const health = initManager.getAllServiceHealth();
      const healthArray = Array.from(health.entries()).map(
        formatServiceHealthStatus
      );

      return {
        success: true,
        data: healthArray,
      };
    });

    ipcMain.handle('system:isServiceReady', async (_, serviceName: string) => {
      const initManager = InitializationManager.getInstance();
      return {
        success: true,
        data: initManager.isServiceReady(serviceName),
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
 * Story 70.1 — runs first in `before-quit`, with no await before it: Electron
 * does not wait for that handler, so the descriptor (with its key) and the
 * socket are removed synchronously. Then sessions are notified `shutdown` and
 * closed without holding up the other shutdown steps.
 */
function stopAgentLedgerOnQuit(): void {
  try {
    discardAgentLedgerFilesSync();
  } catch (error) {
    logger.error('Error removing agent ledger files', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  void stopAgentLedger().catch((error: unknown) => {
    logger.error('Error stopping agent ledger', {
      error: error instanceof Error ? error.message : String(error),
    });
  });
}

/**
 * Perform cleanup before the app exits
 */
app.on('before-quit', async (_event) => {
  stopAgentLedgerOnQuit();
  logger.info('Application shutting down...');
  try {
    stopOAuthCallbackServer();
  } catch (error) {
    logger.error('Error stopping OAuth callback server', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  try {
    await stopMacosExtensionBridge();
  } catch (error) {
    logger.error('Error stopping macOS extension bridge', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  try {
    stopTaskReminders();
  } catch (error) {
    logger.error('Error stopping task reminders', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  try {
    await shutdownHandlers();
  } catch (error) {
    logger.error('Error shutting down handlers', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  try {
    await shutdownServices();
  } catch (error) {
    logger.error('Error shutting down services', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
