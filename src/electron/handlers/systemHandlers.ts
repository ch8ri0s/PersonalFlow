/**
 * System and settings IPC handlers
 * Handles all IPC requests related to app settings, database management, and system information
 */
import { app, IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { initializeServices } from '../serviceManager';
import { DatabaseService, SettingsService, ServiceResult } from '../../types/services';
import { Services } from '../../types/serviceManager';
import { LogLevel } from '../../types/logger';

// Define our own SystemResponse type to avoid conflicts
interface SystemResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
}

// Define settings data interface
interface SettingsData {
  theme?: string;
  language?: string;
  syncEnabled?: boolean;
  syncFrequency?: string;
  syncLastRun?: string | null;
  aiEnabled?: boolean;
  aiModel?: 'local' | 'openai' | 'anthropic' | 'mistral';
  notificationsEnabled?: boolean;
  reminderNotifications?: boolean;
  contactsPerPage?: number;
  defaultView?: string;
  startMinimized?: boolean;
  minimizeToTray?: boolean;
  devMode?: boolean;
  verboseLogging?: boolean;
  openaiApiKey?: string;
  anthropicApiKey?: string;
  mistralApiKey?: string;
  syncCredentials?: Record<string, any>;
  syncPassword?: string;
  emailPassword?: string;
  databasePassword?: string;
  linkedinApiKey?: string;
  contactTableSort?: {
    field: string;
    direction: string;
  };
  contactTableCalculations?: Record<string, any>;
  aiSettings?: {
    model: string;
    useLocalModels: boolean;
  };
  syncSettings?: {
    autoSync: boolean;
    syncInterval: number;
  };
  linkedInSettings?: {
    useProxy: boolean;
  };
  [key: string]: any;
}

interface DatabaseResetOptions {
  backup?: boolean;
  confirmationCode: string;
}

interface ExtendedSettingsService extends SettingsService {
  saveSettings(settings: Partial<SettingsData>): Promise<ServiceResult<boolean>>;
  getAll(): Promise<Partial<SettingsData>>;
}

interface ExtendedDatabaseService extends DatabaseService {
  resetDatabase(backup?: boolean): Promise<boolean>;
}

/**
 * Register all system and settings related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @returns Array of registered event names
 */
export function registerSystemHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const { db, settingsService } = services;

  // Settings handlers
  if (settingsService) {
    const settings = settingsService as ExtendedSettingsService;

    ipcMain.handle(
      'save-settings',
      async (_event, settingsData: unknown) => {
        try {
          const typedSettings = settingsData as Partial<SettingsData>;
          const result = await settings.saveSettings(typedSettings);
          if (!result.success) {
            throw new Error(result.error || 'Failed to save settings');
          }
          return { success: true } as SystemResponse;
        } catch (error) {
          logger.error('Error saving settings:', error);
          return {
            success: false,
            message: error instanceof Error ? error.message : String(error),
          } as SystemResponse;
        }
      }
    );
    registeredEvents.push('save-settings');

    ipcMain.handle('get-settings', async (_event) => {
      try {
        const settingsData = await settings.getAll();
        // Ensure we return default values if no settings exist
        const defaultSettings: Partial<SettingsData> = {
          contactsPerPage: 20,
          contactTableSort: {
            field: 'last_name',
            direction: 'asc'
          },
          contactTableCalculations: {}
        };
        return {
          success: true,
          data: { ...defaultSettings, ...settingsData }
        } as SystemResponse<SettingsData>;
      } catch (error) {
        logger.error('Error getting settings:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as SystemResponse;
      }
    });
    registeredEvents.push('get-settings');

    logger.info('Settings handlers registered successfully');
  } else {
    logger.warn(
      'Settings service not available, skipping settings handlers registration'
    );
  }

  // Database management handlers
  if (db) {
    const database = db as ExtendedDatabaseService;

    ipcMain.handle(
      'reset-database',
      async (
        _event,
        options: DatabaseResetOptions = { backup: true, confirmationCode: '' }
      ) => {
        try {
          const { backup = true, confirmationCode } = options;

          // This is a destructive operation, require confirmation code
          if (confirmationCode !== 'RESET_DB_CONFIRM') {
            return {
              success: false,
              message: 'Invalid confirmation code',
            } as SystemResponse;
          }

          logger.warn('Database reset requested by user');

          await database.resetDatabase(backup);

          // Create the basic tables again and reinitialize services
          const servicesInitialized = await initializeServices();

          if (!servicesInitialized) {
            return {
              success: false,
              message:
                'Database reset was successful but services failed to initialize',
            } as SystemResponse;
          }

          return {
            success: true,
            message: 'Database reset successful',
          } as SystemResponse;
        } catch (error) {
          logger.error('Error resetting database:', error);
          return {
            success: false,
            message: error instanceof Error ? error.message : String(error),
          } as SystemResponse;
        }
      }
    );
    registeredEvents.push('reset-database');

    logger.info('Database handlers registered successfully');
  } else {
    logger.warn(
      'Database service not available, skipping database handlers registration'
    );
  }

  // App information handlers
  ipcMain.handle('get-app-version', () => {
    return { success: true, data: app.getVersion() } as SystemResponse<string>;
  });
  registeredEvents.push('get-app-version');

  // Logging handler for renderer process
  ipcMain.handle(
    'log',
    (
      _event,
      level: LogLevel,
      message: string,
      data: Record<string, any> = {}
    ) => {
      try {
        // Add source information
        const logData = {
          ...data,
          source: 'renderer',
        };

        // Use the appropriate logger method based on the level
        switch (level) {
          case 'info':
            logger.info(message, logData);
            break;
          case 'warn':
            logger.warn(message, logData);
            break;
          case 'error':
            logger.error(message, logData);
            break;
          case 'debug':
            logger.debug(message, logData);
            break;
          default:
            logger.info(message, logData);
        }

        return { success: true };
      } catch (error) {
        // Use an alternative approach to avoid console.error while still capturing the error
        process.stderr.write(
          `Error in logging handler: ${
            error instanceof Error ? error.message : String(error)
          }\n`
        );
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    }
  );
  registeredEvents.push('log');

  logger.info('System handlers registered successfully');
  return registeredEvents;
}
