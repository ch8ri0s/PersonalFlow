/**
 * IPC Handlers index file
 * Consolidates and registers all IPC handlers from individual modules
 */
import { IpcMain, BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import { registerContactHandlers } from './contactHandlers';
import { registerUserHandlers } from './userHandlers';
import { registerOrganizationHandlers } from './organizationHandlers';
import { registerSystemHandlers } from './systemHandlers';
import { registerExportHandlers } from './exportHandlers';
import { registerSyncHandlers } from './syncHandlers';
import { registerReportingHandlers } from './reportingHandlers';
import { registerReminderHandlers } from './reminderHandlers';
import { registerNoteHandlers } from './noteHandlers';
import { registerMigrationHandlers } from './migrationHandlers';
import { Services } from '../../types/serviceManager';

// Define types for handler registration
interface HandlerRegistration {
  name: string;
  register: () => any; // Use any since the handlers have different return types
  requires: string[];
}

/**
 * Register all IPC handlers for the application
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - Object containing all initialized services
 * @param {BrowserWindow} mainWindow - The main application window
 * @returns {Promise<boolean>} True if all handlers registered successfully
 */
export async function registerAllHandlers(
  ipcMain: IpcMain,
  services: Services,
  mainWindow: BrowserWindow
): Promise<boolean> {
  const registeredHandlers = new Set<string>();

  try {
    // Validate required parameters
    if (!ipcMain) {
      throw new Error('ipcMain instance is required');
    }
    if (!services) {
      throw new Error('Services object is required');
    }
    if (!mainWindow) {
      throw new Error('Main window reference is required');
    }

    // Log available services for debugging
    logger.info(
      'Available services for handler registration: ' +
        Object.keys(services).join(', ')
    );

    // Register handlers in dependency order
    const handlerRegistrations: HandlerRegistration[] = [
      {
        name: 'system',
        register: () => registerSystemHandlers(ipcMain, services),
        requires: ['settingsService', 'db'],
      },
      {
        name: 'user',
        register: () => registerUserHandlers(ipcMain, services.userService),
        requires: ['userService'],
      },
      {
        name: 'organization',
        register: () =>
          registerOrganizationHandlers(ipcMain, services.organizationService),
        requires: ['organizationService'],
      },
      {
        name: 'contact',
        register: () =>
          registerContactHandlers(ipcMain, services.contactService),
        requires: ['contactService', 'userService', 'organizationService'],
      },
      {
        name: 'reminder',
        register: () =>
          registerReminderHandlers(ipcMain, services.contactService),
        requires: ['contactService'],
      },
      {
        name: 'note',
        register: () => registerNoteHandlers(ipcMain, services.contactService),
        requires: ['contactService'],
      },
      {
        name: 'export',
        register: () =>
          registerExportHandlers(ipcMain, services.contactService, mainWindow),
        requires: ['contactService'],
      },
      {
        name: 'sync',
        register: () => registerSyncHandlers(ipcMain, services.syncService),
        requires: ['syncService'],
      },
      {
        name: 'reporting',
        register: () =>
          registerReportingHandlers(ipcMain, services.reportingService),
        requires: ['reportingService'],
      },
      {
        name: 'migration',
        register: () => registerMigrationHandlers(ipcMain, services),
        requires: ['db'],
      },
    ];

    // Register each handler group
    for (const registration of handlerRegistrations) {
      try {
        // Check required services
        const missingServices = registration.requires.filter(
          (service) => !services[service as keyof Services]
        );

        if (missingServices.length > 0) {
          logger.warn(
            `Skipping ${
              registration.name
            } handlers - missing required services: ${missingServices.join(
              ', '
            )}`
          );
          continue;
        }

        // Register handlers
        let registeredEvents;
        try {
          registeredEvents = registration.register();
        } catch (e: any) {
          logger.error(
            `Error in register function for ${registration.name} handlers:`,
            { message: e?.message || String(e) }
          );
          continue;
        }

        if (Array.isArray(registeredEvents)) {
          registeredEvents.forEach((event) => registeredHandlers.add(event));
          logger.info(
            `Registered ${registration.name} handlers: ${registeredEvents.join(
              ', '
            )}`
          );
        } else {
          logger.warn(
            `No events returned from ${registration.name} handler registration`
          );
        }
      } catch (error: any) {
        logger.error(`Error registering ${registration.name} handlers:`, error);
        throw new Error(
          `Failed to register ${registration.name} handlers: ${error.message}`
        );
      }
    }

    // Log all registered handlers for debugging
    logger.info(
      'All IPC handlers registered successfully. Total handlers: ' +
        registeredHandlers.size
    );
    logger.debug(
      'Registered IPC events: ' + Array.from(registeredHandlers).join(', ')
    );

    return true;
  } catch (error: any) {
    logger.error('Failed to register handlers:', error);

    // Clean up any registered handlers
    for (const eventName of registeredHandlers) {
      try {
        ipcMain.removeHandler(eventName);
        logger.info(`Removed handler for event: ${eventName}`);
      } catch (cleanupError: any) {
        logger.error(`Error removing handler for ${eventName}:`, cleanupError);
      }
    }

    throw error;
  }
}
