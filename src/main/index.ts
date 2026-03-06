// SPDX-License-Identifier: EUPL-1.2
/**
 * Main entry point for the Electron application
 * Orchestrates the application startup, window creation, and service initialization
 */
import { app, BrowserWindow, ipcMain } from 'electron';
import dotenv from 'dotenv';

// Load environment variables from .env files
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });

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
  setLinkedinServices,
} from '../electron/oauthCallbackServer';
import InitializationManager from './initialization/InitializationManager';

const isDev =
  process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';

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
    if (logger && typeof logger.error === 'function') {
      logger.error('Uncaught Exception:', { error: error.message });
    } else {
      logger.error('Uncaught Exception:', { error: error.message });
    }
    showErrorDialog('Error', `An unexpected error occurred: ${error.message}`);
  } catch (handlerError) {
    // Fallback to console if error handler itself fails
    logger.error('Uncaught Exception:', { error: error.message });
    logger.error('Error handler failed:', { error: handlerError });
  }
});

process.on('unhandledRejection', (reason: any, _promise: Promise<any>) => {
  try {
    if (logger && typeof logger.error === 'function') {
      logger.error('Unhandled Promise Rejection:', { reason });
    } else {
      logger.error('Unhandled Promise Rejection:', { reason });
    }
  } catch (handlerError) {
    // Fallback to console if error handler itself fails
    logger.error('Unhandled Promise Rejection:', { reason });
    logger.error('Error handler failed:', { error: handlerError });
  }
});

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
    const path = require('path');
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
 * Handle InitializationManager phased initialization
 */
async function handleInitializationManager(): Promise<boolean> {
  logger.info('🔐 Running phased initialization with InitializationManager...');
  const initManager = InitializationManager.getInstance();
  const initResult = await initManager.initialize();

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
 * Initialize services and IPC handlers
 */
async function initializeServicesAndHandlers(
  mainWindow: BrowserWindow
): Promise<boolean> {
  try {
    // Phase 1: InitializationManager
    const initManagerSuccess = await handleInitializationManager();
    if (!initManagerSuccess) {
      return false;
    }

    // Phase 2: Legacy service manager (backward compatibility)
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

    // Wire LinkedIn services for Chrome extension API
    try {
      setLinkedinServices({
        createContact: (options) =>
          services!.kgContactWorkflowService.createContact(options),
        searchByLinkedinUrl: async (url: string) => {
          const result = await services!.kgSearchService.findByProperty(
            'Contact',
            'linkedin_url',
            url
          );
          if (result.success && result.data && result.data.length > 0) {
            return result.data[0];
          }
          return null;
        },
      });
    } catch (error) {
      logger.warn('Failed to wire LinkedIn services (non-critical)', {
        error: (error as Error).message,
      });
    }

    // Start OAuth/LinkedIn API server for Chrome extension connectivity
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
          services!.kgSettingsService,
          services!.appleSyncService // Pass Apple Sync Service for macOS
        );
        logger.info('✅ Data connectors initialized successfully');
      } catch (error) {
        logger.error('Failed to initialize connectors:', error as Error);
        // Don't fail startup if connectors fail to initialize
      }
    }

    // Phase 5: Log platform-specific status
    await logAppleContactsStatus(services!);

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
 * Perform a silent update check on startup (AC1)
 * Non-blocking - failures are logged but never prevent app usage (NFR-R2)
 */
function performSilentUpdateCheck(
  services: Services,
  window: BrowserWindow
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

      // Use SimpleVersionCheckService directly from main process
      // Note: initialize() sets autoDownload=false as a default.
      // wireAutoUpdateSetting() in updateHandlers may have already set it
      // from user preference, so we preserve that value across initialize().
      const { SimpleVersionCheckService } =
        await import('../services/update/SimpleVersionCheckService');
      const { autoUpdater } = (await import('electron-updater')).default;
      const savedAutoDownload = autoUpdater.autoDownload;
      const checker = new SimpleVersionCheckService();
      await checker.initialize();
      // Restore autoDownload preference that may have been set by wireAutoUpdateSetting()
      autoUpdater.autoDownload = savedAutoDownload;
      const result = await checker.checkForUpdates();

      if (
        result.success &&
        result.data?.updateAvailable &&
        !window.isDestroyed()
      ) {
        logger.info(
          `Update available: v${result.data.latest} (current: v${result.data.current})`
        );
        // Notify renderer about the available update
        window.webContents.send('update-available', {
          version: result.data.latest,
          releaseNotes: result.data.releaseNotes,
          releaseDate: result.data.releaseDate,
        });
      } else {
        logger.info('No updates available');
      }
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

    // Version checking handled by SimpleVersionCheckService through IPC handlers
    // See src/electron/handlers/simpleUpdateHandlers.ts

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
