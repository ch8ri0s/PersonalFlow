/**
 * Main entry point for the Electron application
 * Orchestrates the application startup, window creation, and service initialization
 */
import { app, BrowserWindow, ipcMain, IpcMain } from 'electron';
import path from 'path';
import {
  createWindow,
  ensureWindow,
  showErrorDialog,
  getMainWindow,
  closeAllWindows,
  loadMainWindowContent,
} from '../electron/windowManager';
import {
  setupDevelopmentEnvironment,
  ensureDirectories,
  sendProgressUpdate,
} from '../electron/appSetup';
import {
  initializeServices,
  shutdownServices,
  getServices,
} from '../electron/serviceManager';
import { registerAllHandlers } from '../electron/handlers/indexHandlers';
import { logger } from '../utils/logger';
import { Services } from '../types/serviceManager';

const isDev =
  process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';

// Export necessary functions for testing
export const testExports = {
  getServices,
  initializeServices,
  shutdownServices,
};

// Set up error handlers for better debugging and stability
process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught Exception:', { error: error.message });
  showErrorDialog('Error', `An unexpected error occurred: ${error.message}`);
});

process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
  logger.error('Unhandled Promise Rejection:', { reason });
});

// Store the main window reference
let mainWindow: BrowserWindow | null = null;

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
    } catch (serviceError: any) {
      logger.error(
        '*** IMMEDIATE ERROR DURING initializeServices ***:',
        serviceError
      );
      // Re-throw the error to be caught by the outer handler, or handle directly
      throw new Error(`Service initialization failed: ${serviceError.message}`);
    }

    if (!servicesInitialized) {
      throw new Error('Failed to initialize services');
    }

    // Get initialized services
    const services = getServices();
    const availableServices = Object.keys(services).filter(
      (key) => services[key as keyof Services]
    );
    logger.info('Available services: ' + availableServices.join(', '));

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
    const handlersRegistered = await registerAllHandlers(
      ipcMain,
      services as any,
      mainWindow
    );
    if (!handlersRegistered) {
      throw new Error('Failed to register IPC handlers');
    }

    // Log registered handlers for debugging
    const registeredHandlers = ipcMain.eventNames();
    logger.info('Registered IPC handlers: ' + registeredHandlers.join(', '));

    // Add emergency fallback handlers
    ipcMain.on('register-fallbacks', () => {
      logger.info('Registering emergency fallback handlers');
      
      // Contact fallbacks
      if (!ipcMain.eventNames().includes('contact:getAll') && 
          getServices().contactService) {
        
        logger.info('Adding emergency contact:getAll handler');
        
        ipcMain.handle('contact:getAll', async (event, filters) => {
          try {
            const contactService = getServices().contactService;
            if (!contactService) {
              throw new Error('Contact service not available');
            }
            
            logger.info('Emergency handler called: contact:getAll');
            const validatedFilters = {};
            
            if (filters && typeof filters === 'object' && !Array.isArray(filters)) {
              const rawFilters = filters;
              
              if (typeof rawFilters.user_id === 'string') validatedFilters.user_id = rawFilters.user_id;
              if (typeof rawFilters.org_id === 'string') validatedFilters.org_id = rawFilters.org_id;
              if (typeof rawFilters.search === 'string') validatedFilters.search = rawFilters.search;
              if (typeof rawFilters.sort === 'string') validatedFilters.sort = rawFilters.sort;
              if (rawFilters.order === 'ASC' || rawFilters.order === 'DESC') validatedFilters.order = rawFilters.order;
              if (typeof rawFilters.limit === 'number') validatedFilters.limit = rawFilters.limit;
              if (typeof rawFilters.offset === 'number') validatedFilters.offset = rawFilters.offset;
            }

            const contacts = await contactService.getAll(validatedFilters);
            return {
              success: true,
              data: contacts,
            };
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.error('Error in emergency contact:getAll handler:', { error: errorMessage });
            return {
              success: false,
              error: errorMessage,
              data: [],
            };
          }
        });
      }
      
      // Add enhance-contact fallback handler
      if (!ipcMain.eventNames().includes('enhance-contact')) {
        logger.info('Adding emergency enhance-contact handler');
        
        ipcMain.handle('enhance-contact', async (event, contactId) => {
          try {
            const services = getServices();
            const contactService = services.contactService;
            const contactEnhancementService = services.contactEnhancementService;
            const aiService = services.aiService;
            
            if (!contactId) {
              throw new Error('Contact ID is required');
            }
            
            logger.info('Emergency enhance-contact handler called with ID:', contactId);
            
            // Get the contact first
            const contact = await contactService?.getById(contactId);
            if (!contact) {
              throw new Error('Contact not found');
            }
            
            // Try to enhance using contactEnhancementService if available
            if (contactEnhancementService) {
              logger.info('Using contactEnhancementService for enhancement');
              const result = await contactEnhancementService.enhanceContact(contactId);
              return result;
            }
            
            // Fallback to aiService if contactEnhancementService is not available
            if (aiService) {
              logger.info('Using aiService for enhancement (fallback)');
              const enhancementResult = await aiService.enhanceContact(contact);
              
              if (!enhancementResult) {
                throw new Error('Enhancement failed - no result returned');
              }
              
              return {
                success: true,
                data: enhancementResult
              };
            }
            
            throw new Error('No enhancement service available');
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.error('Error in emergency enhance-contact handler:', { error: errorMessage });
            return {
              success: false,
              message: errorMessage
            };
          }
        });
        
        registeredEvents.push('enhance-contact');
      }
    });
    
    // Only load content in dev mode here, as production loading is handled in createWindow()
    if (isDev) {
      // Load the content AFTER handlers are registered
      logger.info('Loading main window content...');
      await loadMainWindowContent(mainWindow);
      logger.info('Main window content loaded.');
    }
    
    // Notify renderer that main process is ready
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.on('did-finish-load', () => {
        mainWindow.webContents.send('app-ready');
        mainWindow.webContents.send('ipc-ready');
      });
    }

    logger.info('Application initialization completed successfully');
  } catch (error: any) {
    logger.error('Critical error during app initialization:', error);
    showErrorDialog(
      'Critical Error',
      `A critical error occurred during application startup: ${error.message}\n\nThe application may not function correctly.`
    );

    // Try to clean up any partially initialized services
    try {
      await shutdownServices();
    } catch (shutdownError: any) {
      logger.error(
        'Error during service shutdown after initialization failure:',
        shutdownError
      );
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
