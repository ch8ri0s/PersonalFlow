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
import { logger } from '../utils/logger';
// AppSecurityService removed - security is now simplified for single-user desktop app
import { Services } from '../types/serviceManager';
import {
  startOAuthCallbackServer,
  stopOAuthCallbackServer,
} from '../electron/oauthCallbackServer';
import InitializationManager from './initialization/InitializationManager';
import * as path from 'path';
import * as semver from 'semver';
import { rmSync } from 'fs';

const isDev =
  !app.isPackaged ||
  process.env.NODE_ENV === 'development' ||
  process.env.ELECTRON_DEV === 'true';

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
 * Initialize embeddings for contacts
 */
async function initializeEmbeddings(): Promise<void> {
  const servicesAny = getServices();
  if (!servicesAny) {
    logger.warn('Services not initialized, skipping embeddings initialization');
    return;
  }
  const entityService = servicesAny.kgEntityService;
  if (entityService && typeof entityService.findByType === 'function') {
    const { EmbeddingCoordinator } =
      await import('../electron/services/EmbeddingCoordinator');
    // Get all Contact entities from the Knowledge Graph
    const contactsResult = await entityService.findByType('Contact');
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
 * Log Apple Contacts integration status (macOS only)
 */
async function logAppleContactsStatus(services: Services): Promise<void> {
  if (process.platform !== 'darwin' || !services.appleSyncService) {
    return;
  }

  try {
    const appleStatus = await services.appleSyncService.getStatus();
    if (appleStatus.success && appleStatus.data) {
      logger.info('Apple Contacts integration status:', {
        connected: appleStatus.data.connected,
        available: appleStatus.data.available,
        permission: appleStatus.data.permission,
        lastSync: appleStatus.data.lastSync,
        reason: appleStatus.data.reason,
      });
    } else {
      logger.warn('Failed to get Apple Contacts status:', appleStatus.error);
    }
  } catch (error) {
    logger.warn('Error checking Apple Contacts status:', {
      error: error as Error,
    });
  }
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
 * Register a lightweight onboarding handler using InitializationManager's DB.
 * Unblocks the renderer immediately (it needs kg:user:getOnboarding to exit
 * the loading spinner) instead of waiting for full service + handler init.
 *
 * This handler is replaced by the factory-registered version once full
 * service initialization completes.
 *
 * @see UserService.getOnboardingStatus() for the canonical logic this mirrors
 */
function registerEarlyOnboardingHandler(): void {
  const initManager = InitializationManager.getInstance();
  const db = initManager.getDatabase();
  if (!db) return;

  ipcMain.handle('kg:user:getOnboarding', async () => {
    try {
      const row = db.db
        .prepare(
          `
        SELECT json_extract(properties, '$.onboarding_completed') as completed,
               json_extract(properties, '$.onboarding_step') as step
        FROM entities
        WHERE type = 'User'
          AND json_extract(properties, '$.username') = 'admin'
          AND is_current = 1
        LIMIT 1
      `
        )
        .get() as
        | { completed: number | boolean | null; step: number | null }
        | undefined;

      const completed = row?.completed === 1 || row?.completed === true;
      const step = typeof row?.step === 'number' ? row.step : 0;

      return { success: true, data: { completed, step } };
    } catch {
      return { success: true, data: { completed: false, step: 0 } };
    }
  });
  logger.info('Early onboarding handler registered (pre-service-init)');
}

/**
 * Register a lightweight isReady handler that returns "not ready" immediately.
 * Prevents Electron IPC errors when the renderer polls kg:system:isReady
 * before full service initialization completes. The factory-registered
 * handler replaces this once services are ready.
 */
function registerEarlyIsReadyHandler(): void {
  ipcMain.handle('kg:system:isReady', async () => ({
    success: true,
    data: {
      ready: false,
      coreServicesReady: false,
      availableServices: [],
      unavailableServices: [
        'entity',
        'relationship',
        'search',
        'intelligence',
        'settings',
        'user',
      ],
      totalServices: 6,
      services: {
        entity: false,
        relationship: false,
        search: false,
        intelligence: false,
        settings: false,
        user: false,
      },
    },
  }));
  logger.info('Early isReady handler registered (pre-service-init)');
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
    registerEarlyIsReadyHandler();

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

    // Phase 5: Log platform-specific status (non-blocking — don't delay handler registration)
    void logAppleContactsStatus(services!);

    // Ensure deferred initialization completes before we finish
    await deferredInitPromise;

    // Phase 5.5: Register plugin health now that plugins are loaded
    await initManager.registerPluginHealth(services!.pluginRegistry);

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

  // Notify renderer AFTER handlers are registered (prevents race condition
  // where renderer calls kg:settings:get-all before handler exists)
  notifyRendererServicesReady(window);

  logger.info('Main window and services initialization complete');

  // Silent update check after handlers are ready (AC1: silent check on startup)
  performSilentUpdateCheck(services, window);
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
  autoUpdater.forceDevUpdateConfig = true;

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
    const overrideVersion = semver.parse(process.env.FORCE_APP_VERSION);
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

    // Defer embeddings backfill until after UI is loaded to prevent startup delay
    // Only run embeddings in production or when explicitly enabled
    const shouldRunEmbeddings =
      process.env.NODE_ENV === 'production' ||
      process.env.ENABLE_EMBEDDINGS === 'true';

    if (shouldRunEmbeddings) {
      // Use void to ignore the promise and avoid nesting
      setTimeout(() => {
        void initializeEmbeddings();
      }, 10000); // Extended delay to allow UI to fully load first
    } else {
      logger.info(
        'Embeddings backfill skipped (development mode - set ENABLE_EMBEDDINGS=true to enable)'
      );
    }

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
 * Perform cleanup before the app exits
 */
app.on('before-quit', async (_event) => {
  logger.info('Application shutting down...');
  try {
    stopOAuthCallbackServer();
  } catch (error) {
    logger.error('Error stopping OAuth callback server', {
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
