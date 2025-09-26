/**
 * System and settings IPC handlers
 * Handles all IPC requests related to app settings, database management, and system information using HandlerFactory pattern
 */
import { IpcMain, app, shell } from 'electron';
import { logger } from '../../utils/logger';
import { LogLevel } from '../../types/logger';
import { initializeServices, getServiceStatus } from '../serviceManager';
import { Services } from '../../types/serviceManager';
import {
  ServiceResult,
  SettingsService,
  DatabaseService,
} from '../../types/services';
import { spawn } from 'child_process';
import path from 'path';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { z } from 'zod';
import {
  createSuccessResult,
  createErrorResult,
  withServiceCall,
  IpcErrorCode,
} from '../../utils/ipcErrorHandler';

/**
 * Safely execute a git command with spawn
 * @param args Git command arguments
 * @returns Promise<string> Command output
 */
async function safeGitCommand(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    // Validate git arguments
    const validGitArgs = [
      'describe',
      '--tags',
      '--exact-match',
      'HEAD',
      '--abbrev=0',
    ];
    if (!args.every((arg) => validGitArgs.includes(arg))) {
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
      timeout: 5000, // 5 second timeout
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
  aiModel?: 'embedded' | 'local' | 'openai' | 'anthropic';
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
  saveSettings(
    settings: Partial<SettingsData>
  ): Promise<ServiceResult<boolean>>;
}

interface ExtendedDatabaseService extends DatabaseService {
  resetDatabase(backup?: boolean): Promise<boolean>;
}

/**
 * System service wrapper for HandlerFactory
 */
class SystemServiceWrapper {
  constructor(
    private services: Services,
    private settingsService?: ExtendedSettingsService,
    private databaseService?: ExtendedDatabaseService
  ) {}

  async saveSettings(settingsData: unknown): Promise<ServiceResult<boolean>> {
    return withServiceCall(
      'SettingsService',
      this.settingsService,
      async () => {
        const typedSettings = settingsData as Partial<SettingsData>;
        const result = await this.settingsService!.saveSettings(typedSettings);

        // If service returns ServiceResult, use it directly
        if (result && typeof result === 'object' && 'success' in result) {
          return result;
        }

        // Otherwise wrap in success result
        return createSuccessResult(result, 'Settings saved successfully');
      }
    );
  }

  async getSettings(): Promise<ServiceResult<any>> {
    return withServiceCall(
      'SettingsService',
      this.services.settingsService,
      async () => {
        const settings = await this.services.settingsService!.getAll();
        return createSuccessResult(settings, 'Settings retrieved successfully');
      }
    );
  }

  async resetDatabase(
    options: DatabaseResetOptions = { backup: true, confirmationCode: '' }
  ): Promise<ServiceResult<boolean>> {
    return withServiceCall(
      'DatabaseService',
      this.databaseService,
      async () => {
        const { backup = true, confirmationCode } = options;

        // This is a destructive operation, require confirmation code
        if (confirmationCode !== 'RESET_DB_CONFIRM') {
          return createErrorResult(
            'Invalid confirmation code',
            IpcErrorCode.VALIDATION_ERROR,
            'Database Reset'
          );
        }

        logger.warn('Database reset requested by user');

        await this.databaseService!.resetDatabase(backup);

        // Create the basic tables again and reinitialize services
        const servicesInitialized = await initializeServices();

        if (!servicesInitialized) {
          return createErrorResult(
            'Database reset was successful but services failed to initialize',
            IpcErrorCode.INTERNAL_ERROR,
            'Database Reset'
          );
        }

        return createSuccessResult(true, 'Database reset successful');
      }
    );
  }

  async getAppVersion(): Promise<ServiceResult<string>> {
    return createSuccessResult(
      app.getVersion(),
      'App version retrieved successfully'
    );
  }

  async getGitVersion(): Promise<ServiceResult<string>> {
    try {
      // Try to get the exact tag for current commit
      let gitVersion = '';
      try {
        gitVersion = await safeGitCommand([
          'describe',
          '--tags',
          '--exact-match',
          'HEAD',
        ]);
      } catch (exactError) {
        // If exact match fails, try getting the latest tag
        try {
          gitVersion = await safeGitCommand([
            'describe',
            '--tags',
            '--abbrev=0',
          ]);
        } catch (latestError) {
          logger.warn(
            'Could not get git version, falling back to package.json version:',
            {
              exactError,
              latestError,
            }
          );
          return createSuccessResult(
            app.getVersion(),
            'Using package.json version (no git tags found)'
          );
        }
      }

      if (gitVersion && gitVersion !== 'no-tags') {
        return createSuccessResult(
          gitVersion,
          'Git version retrieved successfully'
        );
      } else {
        // Fallback to package.json version if no git tags
        return createSuccessResult(
          app.getVersion(),
          'Using package.json version (no git tags found)'
        );
      }
    } catch (error: any) {
      logger.warn(
        'Could not get git version, falling back to package.json version:',
        {
          error: error.message,
        }
      );
      // Fallback to package.json version
      return createSuccessResult(
        app.getVersion(),
        'Using package.json version (git command failed)'
      );
    }
  }

  async getAppInfo(): Promise<
    ServiceResult<{
      version: string;
      platform: string;
      arch: string;
      electronVersion: string;
      nodeVersion: string;
      chromeVersion: string;
      isDev: boolean;
      appPath: string;
    }>
  > {
    try {
      const appInfo = {
        version: app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        electronVersion: process.versions.electron || 'unknown',
        nodeVersion: process.versions.node || 'unknown',
        chromeVersion: process.versions.chrome || 'unknown',
        isDev: !app.isPackaged,
        appPath: app.getAppPath(),
      };

      return createSuccessResult(appInfo, 'App info retrieved successfully');
    } catch (error: any) {
      return createErrorResult(
        error,
        IpcErrorCode.INTERNAL_ERROR,
        'Get App Info'
      );
    }
  }

  async logFromRenderer(
    level: LogLevel,
    message: string,
    data: Record<string, any> = {}
  ): Promise<ServiceResult<boolean>> {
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

      return createSuccessResult(true, 'Log message recorded successfully');
    } catch (error) {
      // Use an alternative approach to avoid console.error while still capturing the error
      process.stderr.write(
        `Error in logging handler: ${
          error instanceof Error ? error.message : String(error)
        }\n`
      );
      return createErrorResult(
        error instanceof Error ? error.message : String(error),
        IpcErrorCode.INTERNAL_ERROR,
        'Renderer Logging'
      );
    }
  }

  async initializeLinkedInCredentials(): Promise<ServiceResult<boolean>> {
    // LinkedIn credentials service has been removed - public scraping only
    logger.info(
      'LinkedIn credentials service no longer supported - using public scraping only'
    );
    return createSuccessResult(
      true,
      'LinkedIn credentials service no longer supported - using public scraping only'
    );
  }

  async openExternalURL(url: string): Promise<ServiceResult<boolean>> {
    try {
      // Validate URL to prevent security issues
      if (typeof url !== 'string' || !url.trim()) {
        return createErrorResult(
          'Invalid URL provided',
          IpcErrorCode.VALIDATION_ERROR,
          'Open External URL'
        );
      }

      // Only allow http/https URLs for security
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        return createErrorResult(
          'Only HTTP and HTTPS URLs are allowed',
          IpcErrorCode.VALIDATION_ERROR,
          'Open External URL'
        );
      }

      logger.info('Opening external URL:', { url });
      await shell.openExternal(url);
      return createSuccessResult(true, 'External URL opened successfully');
    } catch (error) {
      return createErrorResult(
        error instanceof Error ? error.message : 'Failed to open URL',
        IpcErrorCode.INTERNAL_ERROR,
        'Open External URL'
      );
    }
  }
}

/**
 * Register all system and settings related IPC handlers using HandlerFactory pattern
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

  const wrapper = new SystemServiceWrapper(
    services,
    settingsService as ExtendedSettingsService,
    db as ExtendedDatabaseService
  );

  // Settings handlers
  if (settingsService) {
    // Strict schema for settings update (reject unknown fields)
    const SettingsUpdateSchema = z
      .object({
        language: z.enum(['en', 'fr']).optional(),
        theme: z.enum(['light', 'dark', 'system']).optional(),
        contactsPerPage: z
          .union([
            z.literal(5),
            z.literal(10),
            z.literal(20),
            z.literal(50),
            z.literal(100),
          ])
          .optional(),
        companiesPerPage: z
          .union([
            z.literal(5),
            z.literal(10),
            z.literal(20),
            z.literal(50),
            z.literal(100),
          ])
          .optional(),
        aiModel: z.enum(['embedded', 'openai']).optional(),
        openaiApiKey: z.string().optional(),
        customPrompts: z.record(z.string(), z.any()).optional(),
        debugTraces: z.boolean().optional(),
        gmailConnected: z.boolean().optional(),
        gmailEmail: z.string().optional(),
        analyticsSettings: z
          .object({
            enabled: z.boolean(),
            shareErrorData: z.boolean(),
            shareUsageData: z.boolean(),
            // Note: PostHog API keys configured via environment variables
          })
          .optional(),
        defaultView: z.string().optional(),
      })
      .strict();

    const saveSettingsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'settings:update',
      (settingsData: unknown) => wrapper.saveSettings(settingsData),
      {
        context: 'System Handler',
        operation: 'Save Settings',
        schema: SettingsUpdateSchema,
      }
    );
    registeredEvents.push(saveSettingsEvent);

    // Add settings:save as an alias for settings:update for backward compatibility
    const saveSettingsAliasEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'settings:save',
      (settingsData: unknown) => wrapper.saveSettings(settingsData),
      {
        context: 'System Handler',
        operation: 'Save Settings (Alias)',
        schema: SettingsUpdateSchema,
      }
    );
    registeredEvents.push(saveSettingsAliasEvent);

    const getSettingsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'settings:get',
      () => wrapper.getSettings(),
      {
        context: 'System Handler',
        operation: 'Get Settings',
      }
    );
    registeredEvents.push(getSettingsEvent);

    logger.info('Settings handlers registered successfully');
  } else {
    logger.warn(
      'Settings service not available, skipping settings handlers registration'
    );
  }

  // Database management handlers
  if (db) {
    const resetDatabaseEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'reset-database',
      (options: DatabaseResetOptions) => wrapper.resetDatabase(options),
      {
        context: 'System Handler',
        operation: 'Reset Database',
        validateParams: (args) => {
          const [options] = args;
          return (
            !options ||
            (typeof options === 'object' &&
              typeof options.confirmationCode === 'string')
          );
        },
      }
    );
    registeredEvents.push(resetDatabaseEvent);

    logger.info('Database handlers registered successfully');
  } else {
    logger.warn(
      'Database service not available, skipping database handlers registration'
    );
  }

  // App information handlers
  const getAppVersionEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'get-app-version',
    () => wrapper.getAppVersion(),
    {
      context: 'System Handler',
      operation: 'Get App Version',
    }
  );
  registeredEvents.push(getAppVersionEvent);

  // Git version handler - gets version from git tags
  const getGitVersionEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'get-git-version',
    () => wrapper.getGitVersion(),
    {
      context: 'System Handler',
      operation: 'Get Git Version',
    }
  );
  registeredEvents.push(getGitVersionEvent);

  // Comprehensive app info handler - for About dialog
  const getAppInfoEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'system:getAppInfo',
    () => wrapper.getAppInfo(),
    {
      context: 'System Handler',
      operation: 'Get App Info',
    }
  );
  registeredEvents.push(getAppInfoEvent);

  // Service readiness check handler
  const isServicesReadyEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'system:isServicesReady',
    async () => {
      return getServiceStatus();
    },
    {
      context: 'System Handler',
      operation: 'Check Services Ready',
    }
  );
  registeredEvents.push(isServicesReadyEvent);

  // Logging handler for renderer process
  const logEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'log',
    (level: LogLevel, message: string, data: Record<string, any>) =>
      wrapper.logFromRenderer(level, message, data),
    {
      context: 'System Handler',
      operation: 'Log from Renderer',
      requiredParams: ['level', 'message'],
      validateParams: (args) => {
        const [level, message] = args;
        return typeof level === 'string' && typeof message === 'string';
      },
    }
  );
  registeredEvents.push(logEvent);

  // LinkedIn credentials initialization handler - deprecated (using public scraping only)
  const initLinkedInEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:initialize-credentials-table',
    () => wrapper.initializeLinkedInCredentials(),
    {
      context: 'System Handler',
      operation: 'Initialize LinkedIn Credentials Table (Deprecated)',
    }
  );
  registeredEvents.push(initLinkedInEvent);

  // External URL handler for opening links in the default browser
  const openExternalURLEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'open-external-url',
    (url: string) => wrapper.openExternalURL(url),
    {
      context: 'System Handler',
      operation: 'Open External URL',
      requiredParams: ['url'],
      validateParams: (args) => {
        const [url] = args;
        return typeof url === 'string' && url.trim().length > 0;
      },
    }
  );
  registeredEvents.push(openExternalURLEvent);

  // Add system:openExternal as an alias for backward compatibility
  const openExternalAliasEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'system:openExternal',
    (url: string) => wrapper.openExternalURL(url),
    {
      context: 'System Handler',
      operation: 'Open External URL (Alias)',
      requiredParams: ['url'],
      validateParams: (args) => {
        const [url] = args;
        return typeof url === 'string' && url.trim().length > 0;
      },
    }
  );
  registeredEvents.push(openExternalAliasEvent);

  logger.info('System handlers registered successfully using HandlerFactory:', {
    events: registeredEvents,
  });
  return registeredEvents;
}
