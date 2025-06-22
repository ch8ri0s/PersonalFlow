/**
 * System and settings IPC handlers
 * Handles all IPC requests related to app settings, database management, and system information
 */
import { IpcMain, app, shell } from 'electron';
import { logger } from '../../utils/logger';
import { LogLevel } from '../../types/logger';
import { initializeServices } from '../serviceManager';
import { Services } from '../../types/serviceManager';
import { ServiceResult, SettingsService, DatabaseService } from '../../types/services';
import { spawn } from 'child_process';
import path from 'path';

// Define our own SystemResponse type to avoid conflicts
interface SystemResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
}

/**
 * Safely execute a git command with spawn
 * @param args Git command arguments
 * @returns Promise<string> Command output
 */
async function safeGitCommand(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    // Validate git arguments
    const validGitArgs = ['describe', '--tags', '--exact-match', 'HEAD', '--abbrev=0'];
    if (!args.every(arg => validGitArgs.includes(arg))) {
      reject(new Error('Invalid git arguments'));
      return;
    }

    // Get the git executable path
    const gitPath = process.platform === 'win32' ? 'git.exe' : 'git';

    // Spawn git process with strict options
    const gitProcess = spawn(gitPath, args, {
      cwd: app.getAppPath(), // Use app's root directory
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false, // Disable shell to prevent command injection
      windowsHide: true,
      timeout: 5000 // 5 second timeout
    });

    let stdout = '';
    let stderr = '';

    // Collect stdout
    gitProcess.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    // Collect stderr
    gitProcess.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    // Handle process completion
    gitProcess.on('close', (code) => {
      if (code === 0) {
        resolve(stdout.trim());
      } else {
        reject(new Error(`Git command failed: ${stderr}`));
      }
    });

    // Handle process errors
    gitProcess.on('error', (err) => {
      reject(new Error(`Failed to execute git: ${err.message}`));
    });

    // Handle timeout
    setTimeout(() => {
      gitProcess.kill();
      reject(new Error('Git command timed out'));
    }, 5000);
  });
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

// Extended interfaces for additional functionality not in base service types
interface ExtendedSettingsService extends SettingsService {
  saveSettings(settings: Partial<SettingsData>): Promise<ServiceResult<boolean>>;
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
        } catch (error: any) {
          logger.error('Error saving settings:', { error: error?.message || String(error) });
          throw error;
        }
      }
    );
    registeredEvents.push('save-settings');

    ipcMain.handle('get-settings', async () => {
      try {
        if (!services.settingsService) {
          throw new Error('Settings service not available');
        }
        return await services.settingsService.getAll();
      } catch (error: any) {
        logger.error('Error getting settings:', { error: error?.message || String(error) });
        throw error;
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
        } catch (error: any) {
          logger.error('Error resetting database:', { error: error?.message || String(error) });
          throw error;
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

  // Git version handler - gets version from git tags
  ipcMain.handle('get-git-version', async () => {
    try {
      // Try to get the exact tag for current commit
      let gitVersion = '';
      try {
        gitVersion = await safeGitCommand(['describe', '--tags', '--exact-match', 'HEAD']);
      } catch (exactError) {
        // If exact match fails, try getting the latest tag
        try {
          gitVersion = await safeGitCommand(['describe', '--tags', '--abbrev=0']);
        } catch (latestError) {
          logger.warn('Could not get git version, falling back to package.json version:', { 
            exactError,
            latestError
          });
          return { success: true, data: app.getVersion() } as SystemResponse<string>;
        }
      }
      
      if (gitVersion && gitVersion !== 'no-tags') {
        return { success: true, data: gitVersion } as SystemResponse<string>;
      } else {
        // Fallback to package.json version if no git tags
        return { success: true, data: app.getVersion() } as SystemResponse<string>;
      }
    } catch (error: any) {
      logger.warn('Could not get git version, falling back to package.json version:', { 
        error: error.message 
      });
      // Fallback to package.json version
      return { success: true, data: app.getVersion() } as SystemResponse<string>;
    }
  });
  registeredEvents.push('get-git-version');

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

  // Add database execution handler for manual table creation
  ipcMain.handle('db:exec', async (_, sql: string) => {
    try {
      if (!services.db) {
        throw new Error('Database service not available');
      }
      
      // Only allow specific table creation SQL for security
      if (!sql.toLowerCase().includes('create table if not exists linkedin_credentials')) {
        throw new Error('Only LinkedIn credentials table creation is allowed');
      }
      
      logger.info('Executing SQL:', { sql });
      await services.db.dbExec(sql);
      logger.info('SQL executed successfully');
      return { success: true };
    } catch (error: any) {
      logger.error('Error executing SQL:', { error: error.message || String(error) });
      throw error;
    }
  });
  registeredEvents.push('db:exec');

  // External URL handler for opening links in the default browser
  ipcMain.handle('open-external-url', async (_event, url: string) => {
    try {
      // Validate URL to prevent security issues
      if (typeof url !== 'string' || !url.trim()) {
        throw new Error('Invalid URL provided');
      }

      // Only allow http/https URLs for security
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        throw new Error('Only HTTP and HTTPS URLs are allowed');
      }

      logger.info('Opening external URL:', { url });
      await shell.openExternal(url);
      return { success: true } as SystemResponse;
    } catch (error: any) {
      logger.error('Error opening external URL:', { 
        error: error.message || String(error),
        url 
      });
      throw error;
    }
  });
  registeredEvents.push('open-external-url');

  logger.info('System handlers registered successfully');
  return registeredEvents;
}
