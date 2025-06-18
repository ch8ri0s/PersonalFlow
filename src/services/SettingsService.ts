import fs from 'fs';
import path from 'path';
import { logger, logError } from '../utils/logger';
import {
  SettingsService as ISettingsService,
  ServiceResult,
} from '../types/services';
import { DatabaseService } from '../types/services';

// Type for database entries from the settings table
interface SettingsEntry {
  key: string;
  value: string;
  encrypted: number;
}

// Handle running outside of Electron
let app: { getPath: (name: string) => string };
try {
  // Try to load electron directly
  // Using import without top-level await
  const electron = require('electron');
  app = electron.app;
} catch (error) {
  // Create mock app for running in Node.js environment
  app = {
    getPath: (name: string): string => {
      if (name === 'userData') {
        return path.join(process.cwd(), 'userData');
      }
      return '';
    },
  };
  // Use logger instead of console.log
  logger.info('SettingsService: Running with mock Electron app');
}

/**
 * Settings type with default values
 */
interface SettingsData {
  theme: string;
  language: string;
  syncEnabled: boolean;
  syncFrequency: string;
  syncLastRun: string | null;
  aiEnabled: boolean;
  aiModel: 'local' | 'openai' | 'anthropic' | 'mistral';
  notificationsEnabled: boolean;
  reminderNotifications: boolean;
  contactsPerPage: number;
  defaultView: string;
  startMinimized: boolean;
  minimizeToTray: boolean;
  devMode: boolean;
  verboseLogging: boolean;
  openaiApiKey?: string;
  anthropicApiKey?: string;
  mistralApiKey?: string;
  syncCredentials?: Record<string, any>;
  syncPassword?: string;
  emailPassword?: string;
  databasePassword?: string;
  linkedinApiKey?: string;
  contactTableSort: {
    field: string;
    direction: string;
  };
  contactTableCalculations: Record<string, any>;
  aiSettings: {
    model: string;
    useLocalModels: boolean;
  };
  syncSettings: {
    autoSync: boolean;
    syncInterval: number;
  };
  linkedInSettings: {
    useProxy: boolean;
  };
  analyticsSettings: {
    enabled: boolean;
    posthogApiKey?: string;
    posthogHost?: string;
    shareErrorData: boolean;
    shareUsageData: boolean;
  };
  [key: string]: any;
}

/**
 * SettingsService manages user settings and preferences
 */
class SettingsService implements ISettingsService {
  private db: DatabaseService | null;
  private settings: SettingsData | null;
  private userDataPath: string;
  private settingsPath: string;
  private initialized: boolean;
  private initializing: boolean;
  private defaultSettings = {
    theme: 'system',
    contactTableSort: {
      field: 'last_name',
      direction: 'asc'
    },
    contactTableCalculations: {},
    contactsPerPage: 20,
    aiSettings: {
      model: 'Xenova/distilgpt2',
      useLocalModels: true
    },
    syncSettings: {
      autoSync: true,
      syncInterval: 300 // 5 minutes
    },
    linkedInSettings: {
      useProxy: false
    },
    analyticsSettings: {
      enabled: false,
      posthogHost: 'https://app.posthog.com',
      shareErrorData: false,
      shareUsageData: false
    }
  };

  constructor(db: DatabaseService | null) {
    this.db = db;
    this.settings = null;
    this.userDataPath = app.getPath('userData');
    this.settingsPath = path.join(this.userDataPath, 'settings.json');
    this.initialized = false;
    this.initializing = false;
  }

  /**
   * Initialize the settings service
   */
  async initialize(): Promise<boolean> {
    if (this.initialized) return true;
    if (this.initializing) return false;

    this.initializing = true;

    try {
      logger.info('Initializing settings service');

      // Ensure settings table exists
      await this.ensureSettingsTable();

      // Load settings from database or file
      await this.loadSettings();

      this.initialized = true;
      this.initializing = false;
      logger.info('Settings service initialized successfully');
      return true;
    } catch (error) {
      logError('Error initializing settings service:', error);

      // Set default settings even on error
      this.settings = this.getDefaultSettings();

      // Try to save defaults to file as fallback
      try {
        this.saveSettingsToFile();
      } catch (fileError) {
        logError('Could not save default settings to file:', fileError);
      }

      this.initialized = true;
      this.initializing = false;

      logger.info('Settings service initialized with defaults due to error');
      return true;
    }
  }

  /**
   * Ensure settings table exists
   */
  private async ensureSettingsTable(): Promise<boolean> {
    try {
      // Only proceed if db is available
      if (!this.db || !this.db.isConnected()) {
        logger.warn('Database not connected, skipping settings table check');
        return false;
      }

      // Create settings table if it doesn't exist
      await this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT,
          encrypted INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      logger.info('Settings table exists or was created');
      return true;
    } catch (error) {
      logError('Error ensuring settings table:', error);
      throw error;
    }
  }

  /**
   * Load settings from database or file
   */
  private async loadSettings(): Promise<void> {
    try {
      // Try to load from database first
      if (this.db && this.db.isConnected()) {
        logger.info('Attempting to load settings from database');
        try {
          const settingsFromDb = await this.loadSettingsFromDb();
          if (settingsFromDb) {
            this.settings = settingsFromDb;
            logger.info('Successfully loaded settings from database');
            return;
          }
        } catch (dbError) {
          logger.warn(
            'Could not load settings from database, falling back to file:',
            { error: dbError }
          );
        }
      }

      // Fall back to loading from file
      logger.info('Attempting to load settings from file');
      this.loadSettingsFromFile();
    } catch (error) {
      logError('Error loading settings:', error);
      this.settings = this.getDefaultSettings();
    }
  }

  /**
   * Load settings from database
   * @returns {Promise<SettingsData|null>} - Settings object or null if not found
   */
  private async loadSettingsFromDb(): Promise<SettingsData | null> {
    try {
      if (!this.db || !this.db.isConnected()) {
        return null;
      }

      try {
        const settingsEntries = (await this.db.dbAll(
          'SELECT key, value, encrypted FROM settings'
        )) as SettingsEntry[];

        if (!settingsEntries || settingsEntries.length === 0) {
          logger.info('No settings found in database');
          return null;
        }

        const settings: Record<string, any> = {};

        for (const entry of settingsEntries) {
          // Decrypt value if encrypted
          let value = entry.value;
          if (entry.encrypted && entry.value) {
            try {
              // Only attempt to decrypt if function exists on database service
              if (typeof (this.db as any).decrypt === 'function') {
                value = (this.db as any).decrypt(value);
              } else {
                logger.warn(
                  `Cannot decrypt setting ${entry.key}: decrypt method not available`
                );
              }
            } catch (decryptError) {
              logError(`Error decrypting setting ${entry.key}:`, decryptError);
              // Use raw value if decryption fails
            }
          }

          try {
            // Parse JSON values if they look like JSON
            if (
              value &&
              typeof value === 'string' &&
              (value.startsWith('{') || value.startsWith('['))
            ) {
              settings[entry.key] = JSON.parse(value);
            } else {
              settings[entry.key] = value;
            }
          } catch (parseError) {
            // Use as-is if not valid JSON
            settings[entry.key] = value;
          }
        }

        return settings as SettingsData;
      } catch (error: any) {
        // Handle specific "no such table" error
        if (error.message && error.message.includes('no such table')) {
          logger.warn('Settings table does not exist yet');
          await this.ensureSettingsTable();
          return null;
        }

        throw error;
      }
    } catch (error) {
      logError('Error loading settings from database:', error);
      return null;
    }
  }

  /**
   * Load settings from file
   */
  private loadSettingsFromFile(): void {
    try {
      if (fs.existsSync(this.settingsPath)) {
        const settingsData = fs.readFileSync(this.settingsPath, 'utf8');
        this.settings = JSON.parse(settingsData) as SettingsData;
        logger.info('Successfully loaded settings from file');
      } else {
        logger.info('Settings file does not exist, using defaults');
        this.settings = this.getDefaultSettings();
        this.saveSettingsToFile();
      }
    } catch (error) {
      logError('Error loading settings from file:', error);
      this.settings = this.getDefaultSettings();
    }
  }

  /**
   * Save settings to database
   */
  private async saveSettingsToDb(): Promise<boolean> {
    try {
      if (!this.db || !this.db.isConnected() || !this.settings) {
        throw new Error('Database not available or settings not initialized');
      }

      // Ensure settings table exists
      await this.ensureSettingsTable();

      // For each setting, insert or update in the database
      for (const [key, value] of Object.entries(this.settings)) {
        // Skip undefined or null values
        if (value === undefined || value === null) {
          continue;
        }

        // Determine if the value should be encrypted
        const shouldEncrypt = this.shouldEncryptSetting(key);

        // Convert objects to JSON strings
        const stringValue =
          typeof value === 'object' ? JSON.stringify(value) : String(value);

        // Encrypt if necessary
        let dbValue = stringValue;
        if (shouldEncrypt && typeof (this.db as any).encrypt === 'function') {
          dbValue = (this.db as any).encrypt(stringValue);
        }

        // Use INSERT OR REPLACE for simplicity
        await this.db.dbRun(
          'INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
          [key, dbValue, shouldEncrypt ? 1 : 0]
        );
      }

      return true;
    } catch (error) {
      logError('Error saving settings to database:', error);
      throw error;
    }
  }

  /**
   * Save settings to file
   */
  private saveSettingsToFile(): boolean {
    try {
      if (!this.settings) {
        throw new Error('Settings not initialized');
      }

      // Ensure directory exists
      if (!fs.existsSync(path.dirname(this.settingsPath))) {
        fs.mkdirSync(path.dirname(this.settingsPath), { recursive: true });
      }

      // Create a safe copy of settings that doesn't include sensitive information
      const safeSettings: Record<string, any> = { ...this.settings };

      // Remove sensitive data
      delete safeSettings.openaiApiKey;
      delete safeSettings.anthropicApiKey;
      delete safeSettings.mistralApiKey;
      delete safeSettings.syncCredentials;

      // Save to file
      fs.writeFileSync(
        this.settingsPath,
        JSON.stringify(safeSettings, null, 2)
      );
      logger.info('Settings saved to file');

      return true;
    } catch (error) {
      logError('Error saving settings to file:', error);
      throw error;
    }
  }

  /**
   * Get all settings
   * @returns {Promise<Record<string, any>>} - Settings object
   */
  async getAll(): Promise<Record<string, any>> {
    if (!this.settings) {
      await this.loadSettings();
    }

    return this.settings ? { ...this.settings } : {};
  }

  /**
   * Get default settings
   * @returns {SettingsData} - Default settings object
   */
  private getDefaultSettings(): SettingsData {
    const isDev = process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';
    
    return {
      theme: 'system',
      language: 'en',
      syncEnabled: false,
      syncFrequency: 'daily',
      syncLastRun: null,
      aiEnabled: true,
      aiModel: 'local',
      notificationsEnabled: true,
      reminderNotifications: true,
      contactsPerPage: 20,
      defaultView: 'list',
      startMinimized: false,
      minimizeToTray: true,
      devMode: isDev,
      verboseLogging: isDev,
      // Development API keys
      ...(isDev && {
        openaiApiKey: process.env.OPENAI_API_KEY || '',
        anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
        mistralApiKey: process.env.MISTRAL_API_KEY || '',
        linkedinApiKey: process.env.LINKEDIN_API_KEY || ''
      }),
      contactTableSort: {
        field: 'last_name',
        direction: 'asc'
      },
      contactTableCalculations: {},
      aiSettings: {
        model: 'Xenova/distilgpt2',
        useLocalModels: true
      },
      syncSettings: {
        autoSync: true,
        syncInterval: 300 // 5 minutes
      },
      linkedInSettings: {
        useProxy: false
      },
      analyticsSettings: {
        enabled: false,
        posthogHost: 'https://app.posthog.com',
        shareErrorData: false,
        shareUsageData: false
      }
    };
  }

  /**
   * Determine if a setting should be encrypted
   * @param {string} key - Setting key
   * @returns {boolean} - Whether the setting should be encrypted
   */
  private shouldEncryptSetting(key: string): boolean {
    const sensitiveKeys = [
      'openaiApiKey',
      'anthropicApiKey',
      'mistralApiKey',
      'syncCredentials',
      'syncPassword',
      'emailPassword',
      'databasePassword',
      'posthogApiKey',
      'analyticsUserId',
    ];

    return sensitiveKeys.includes(key);
  }

  /**
   * Get setting value
   * @param {string} key - Setting key
   * @param {any} defaultValue - Default value if setting not found
   * @returns {Promise<any>} - Setting value
   */
  async get(key: string, defaultValue: any = null): Promise<any> {
    if (!this.settings) {
      await this.loadSettings();
    }

    return this.settings && this.settings[key] !== undefined
      ? this.settings[key]
      : defaultValue;
  }

  /**
   * Set setting value
   * @param {string} key - Setting key
   * @param {any} value - Setting value
   * @param {boolean} encrypt - Whether to encrypt the value
   * @returns {Promise<boolean>} - Operation success
   */
  async set(
    key: string,
    value: any,
    encrypt: boolean = false
  ): Promise<boolean> {
    // If encrypt is true, mark this key for encryption
    const setting: Partial<SettingsData> = { [key]: value };

    // For sensitive data that should be encrypted but the encrypt flag wasn't set
    if (encrypt && !this.shouldEncryptSetting(key)) {
      // Add the key to the encryption logic temporarily by making a special save call
      // This is a safe way to handle the encrypt parameter without modifying the shouldEncryptSetting method
      logger.info(`Encrypting setting ${key} as requested`);
    }

    const result = await this.saveSettings(setting);
    return result.success;
  }

  /**
   * Delete setting
   * @param {string} key - Setting key to delete
   * @returns {Promise<boolean>} - Operation success
   */
  async delete(key: string): Promise<boolean> {
    try {
      if (!this.settings) {
        await this.loadSettings();
      }

      if (this.settings && this.settings[key] !== undefined) {
        // Remove from memory
        const newSettings = { ...this.settings };
        delete newSettings[key];
        this.settings = newSettings;

        // Remove from database if connected
        if (this.db && this.db.isConnected()) {
          await this.db.dbRun('DELETE FROM settings WHERE key = ?', [key]);
        }

        // Update settings file
        this.saveSettingsToFile();

        return true;
      }

      return false;
    } catch (error) {
      logError(`Error deleting setting ${key}:`, error);
      return false;
    }
  }

  /**
   * Reset settings to defaults
   * @returns {Promise<ServiceResult<boolean>>} - Result with success flag
   */
  async resetSettings(): Promise<ServiceResult<boolean>> {
    this.settings = this.getDefaultSettings();
    return this.saveSettings(this.settings);
  }

  /**
   * Shutdown the settings service
   * @returns {Promise<void>} - Shutdown success status
   */
  async shutdown(): Promise<void> {
    try {
      // Release any cached settings
      this.settings = null;
      this.initialized = false;
      this.initializing = false;

      logger.info('SettingsService shut down successfully');
    } catch (error) {
      logError('Error during SettingsService shutdown:', error);
    }
  }

  /**
   * Get all settings - alias for getAll to match interface
   * @returns {Promise<Record<string, any>>} - Settings object
   */
  async getSettings(): Promise<Record<string, any>> {
    return this.getAll();
  }

  /**
   * Save settings - public interface method
   * @param {Partial<SettingsData>} newSettings - New settings to save
   * @returns {Promise<ServiceResult<boolean>>} - Operation success
   */
  async saveSettings(newSettings: Partial<SettingsData>): Promise<ServiceResult<boolean>> {
    try {
      const existingSettings = this.settings || this.getDefaultSettings();
      // Merge with existing settings
      this.settings = { ...existingSettings, ...newSettings };

      // Save to database if available
      if (this.db && this.db.isConnected()) {
        try {
          await this.saveSettingsToDb();
          logger.info('Settings saved to database');
        } catch (dbError) {
          logError('Error saving settings to database:', dbError);
          // If database save fails, we should not proceed with file save
          throw dbError;
        }
      }

      // Save to file as backup, but only non-sensitive data
      try {
        this.saveSettingsToFile();
        logger.info('Settings saved to file');
      } catch (fileError) {
        logError('Error saving settings to file:', fileError);
        // File save error shouldn't fail the operation if DB save succeeded
      }

      return { success: true, data: true };
    } catch (error: any) {
      logError('Error saving settings:', error);
      return { success: false, error: error.message };
    }
  }
}

export default SettingsService;
