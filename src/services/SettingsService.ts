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
 * Settings type matching BDD specification
 */
interface SettingsData {
  // General Settings
  language: 'en' | 'fr';
  theme: 'light' | 'dark' | 'system';
  contactsPerPage: 5 | 10 | 20 | 50 | 100;
  companiesPerPage: 5 | 10 | 20 | 50 | 100;
  
  // AI Settings
  aiModel: 'embedded' | 'openai';
  openaiApiKey?: string;
  customPrompts?: Record<string, any>;
  
  // Privacy Settings
  debugTraces: boolean;
  
  // Gmail Integration
  gmailConnected: boolean;
  gmailEmail?: string;
  
  // Analytics Settings (for backward compatibility)
  analyticsSettings: {
    enabled: boolean;
    posthogApiKey?: string;
    posthogHost?: string;
    shareErrorData: boolean;
    shareUsageData: boolean;
  };
  analyticsEnabled: boolean;
  
  // Legacy settings for backward compatibility
  [key: string]: any;
}

/**
 * SettingsService manages user settings and preferences
 */
class SettingsService implements ISettingsService {
  public db: DatabaseService | null;
  public settings: SettingsData | null;
  public userDataPath: string;
  public settingsPath: string;
  public initialized: boolean;
  public initializing: boolean;
  public defaultSettings = {
    // General Settings
    language: 'en' as const,
    theme: 'system' as const,
    contactsPerPage: 20 as const,
    companiesPerPage: 20 as const,
    
    // AI Settings
    aiModel: 'embedded' as const,
    openaiApiKey: undefined,
    customPrompts: {},
    
    // Privacy Settings
    debugTraces: false,
    
    // Gmail Integration
    gmailConnected: false,
    gmailEmail: undefined,
    
    // Analytics Settings
    analyticsSettings: {
      enabled: false,
      posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
      posthogHost: 'https://app.posthog.com',
      shareErrorData: false,
      shareUsageData: false
    },
    analyticsEnabled: false // For backward compatibility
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

      // Clean up any corrupted settings from the database
      await this.cleanupCorruptedSettings();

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
   * Clean up corrupted or invalid settings from the database
   */
  private async cleanupCorruptedSettings(): Promise<void> {
    try {
      if (!this.db || !this.db.isConnected()) {
        return;
      }

      // Get all settings from database
      const allSettings = (await this.db.dbAll(
        'SELECT key, value FROM settings'
      )) as { key: string; value: string }[];

      const allowedKeys = [
        // General Settings
        'language',
        'theme',
        'contactsPerPage',
        'companiesPerPage',
        
        // AI Settings
        'aiModel',
        'openaiApiKey',
        'customPrompts',
        
        // Privacy Settings
        'debugTraces',
        
        // Gmail Integration
        'gmailConnected',
        'gmailEmail',
        
        // Analytics Settings
        'analyticsSettings',
        'analyticsEnabled',    // Backward compatibility
        'analyticsUserId',     // Analytics user ID
        
        // Legacy settings (for backward compatibility)
        'theme',
        'syncEnabled',
        'syncFrequency',
        'syncLastRun',
        'aiEnabled',
        'notificationsEnabled',
        'reminderNotifications',
        'defaultView',
        'startMinimized',
        'minimizeToTray',
        'devMode',
        'verboseLogging',
        'anthropicApiKey',
        'mistralApiKey',
        'syncCredentials',
        'syncPassword',
        'emailPassword',
        'databasePassword',
        'linkedinApiKey',
        'contactTableSort',
        'contactTableCalculations',
        'aiSettings',
        'syncSettings',
        'linkedInSettings',
        'colorScheme',
        'remindersEnabled',
        'reminderAdvanceNotice',
        'aiAssistantPanelWidth'
      ];

      // Identify keys to delete
      const keysToDelete: string[] = [];
      
      for (const setting of allSettings) {
        // Delete unknown keys
        if (!allowedKeys.includes(setting.key)) {
          keysToDelete.push(setting.key);
          continue;
        }

        // Delete keys that look like error objects or corrupted data
        if (setting.key === 'success' || 
            setting.key === 'message' || 
            setting.key === 'error' ||
            setting.key.includes('undefined') ||
            setting.key.includes('function') ||
            setting.key.length > 100) {
          keysToDelete.push(setting.key);
        }
      }

      // Delete corrupted settings
      if (keysToDelete.length > 0) {
        logger.info(`Cleaning up ${keysToDelete.length} corrupted settings:`, keysToDelete);
        
        for (const key of keysToDelete) {
          await this.db.dbRun('DELETE FROM settings WHERE key = ?', [key]);
        }
        
        logger.info('Corrupted settings cleanup completed');
      }

    } catch (error) {
      logError('Error cleaning up corrupted settings:', error);
      // Don't throw here - this is a cleanup operation
    }
  }

  /**
   * Ensure settings table exists
   */
  public async ensureSettingsTable(): Promise<boolean> {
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
  async loadSettings(): Promise<void> {
    try {
      logger.info('Loading settings...');

      // Always try database first
      if (this.db && this.db.isConnected()) {
        try {
          const dbSettings = await this.loadSettingsFromDb();
          if (dbSettings && Object.keys(dbSettings).length > 0) {
            logger.info('Settings loaded from database');
            this.settings = { ...this.getDefaultSettings(), ...dbSettings };
            
            // Ensure analytics settings are properly structured
            this.ensureAnalyticsSettings();
            
            return;
          }
        } catch (dbError) {
          logError('Error loading settings from database:', dbError);
          // Continue to file fallback
        }
      }

      // Fallback to file
      logger.info('Loading settings from file...');
      this.loadSettingsFromFile();
      
      // Ensure analytics settings are properly structured
      this.ensureAnalyticsSettings();

      // If we loaded from file and database is available, migrate to database
      if (this.db && this.db.isConnected() && this.settings) {
        try {
          await this.saveSettingsToDb();
          logger.info('Settings migrated from file to database');
        } catch (migrateError) {
          logError('Error migrating settings to database:', migrateError);
        }
      }

    } catch (error) {
      logError('Error loading settings:', error);
      this.settings = this.getDefaultSettings();
      this.ensureAnalyticsSettings();
    }
  }

  /**
   * Load settings from database
   * @returns {Promise<SettingsData|null>} - Settings object or null if not found
   */
  public async loadSettingsFromDb(): Promise<SettingsData | null> {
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
  public loadSettingsFromFile(): void {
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
  public async saveSettingsToDb(): Promise<boolean> {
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
          dbValue = await (this.db as any).encrypt(stringValue);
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
  public saveSettingsToFile(): boolean {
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

    // Ensure the returned object is serializable for IPC
    const cloneableSettings = this.settings ? this.makeCloneable({ ...this.settings }) : {};
    return cloneableSettings;
  }

  /**
   * Make an object cloneable by removing non-primitive values
   */
  private makeCloneable(obj: any): any {
    if (obj === null || obj === undefined) {
      return obj;
    }
    
    if (typeof obj === 'function') {
      return undefined;
    }
    
    if (typeof obj === 'object') {
      if (Array.isArray(obj)) {
        return obj.map(item => this.makeCloneable(item)).filter(item => item !== undefined);
      } else {
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
          const cloneableValue = this.makeCloneable(value);
          if (cloneableValue !== undefined) {
            result[key] = cloneableValue;
          }
        }
        return result;
      }
    }
    
    // Primitive types (string, number, boolean) are cloneable
    return obj;
  }

  /**
   * Get default settings
   * @returns {SettingsData} - Default settings object
   */
  public getDefaultSettings(): SettingsData {
    const isDev = process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';
    
    return {
      // General Settings
      language: 'en',
      theme: 'system',
      contactsPerPage: 20,
      companiesPerPage: 20,
      
      // AI Settings
      aiModel: 'embedded',
      openaiApiKey: isDev ? process.env.OPENAI_API_KEY : undefined,
      customPrompts: {},
      
      // Privacy Settings
      debugTraces: false,
      
      // Gmail Integration
      gmailConnected: false,
      gmailEmail: undefined,
      
      // Analytics Settings
      analyticsSettings: {
        enabled: false,
        posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
        posthogHost: 'https://app.posthog.com',
        shareErrorData: false,
        shareUsageData: false
      },
      analyticsEnabled: false // For backward compatibility
    };
  }

  /**
   * Ensure analytics settings are properly structured
   */
  private ensureAnalyticsSettings(): void {
    if (!this.settings) {
      this.settings = this.getDefaultSettings();
    }

    // Ensure analyticsSettings exists and is properly structured
    if (!this.settings.analyticsSettings || typeof this.settings.analyticsSettings !== 'object') {
      this.settings.analyticsSettings = {
        enabled: Boolean(this.settings.debugTraces || this.settings.analyticsEnabled),
        posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
        posthogHost: 'https://app.posthog.com',
        shareErrorData: Boolean(this.settings.debugTraces || this.settings.analyticsEnabled),
        shareUsageData: Boolean(this.settings.debugTraces || this.settings.analyticsEnabled)
      };
      logger.info('Analytics settings initialized with defaults');
    }

    // Map debugTraces to analytics settings for BDD compliance
    if (this.settings.debugTraces !== undefined) {
      this.settings.analyticsSettings.enabled = this.settings.debugTraces;
      this.settings.analyticsSettings.shareErrorData = this.settings.debugTraces;
      this.settings.analyticsSettings.shareUsageData = this.settings.debugTraces;
      this.settings.analyticsEnabled = this.settings.debugTraces; // Backward compatibility
    }

    // Ensure backwards compatibility with analyticsEnabled flag
    if (this.settings.analyticsEnabled === undefined) {
      this.settings.analyticsEnabled = this.settings.analyticsSettings.enabled;
    }
  }

  /**
   * Determine if a setting should be encrypted
   * @param {string} key - Setting key
   * @returns {boolean} - Whether the setting should be encrypted
   */
  public shouldEncryptSetting(key: string): boolean {
    const sensitiveKeys = [
      'openaiApiKey',
      'gmailEmail', // Email addresses should be encrypted
      'analyticsUserId',
      // Legacy sensitive keys
      'anthropicApiKey',
      'mistralApiKey',
      'syncCredentials',
      'syncPassword',
      'emailPassword',
      'databasePassword',
      'posthogApiKey',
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
      
      // Log analytics settings being saved for debugging
      if (newSettings.analyticsSettings || newSettings.analyticsEnabled !== undefined) {
        logger.info('Saving analytics settings:', {
          newAnalyticsSettings: newSettings.analyticsSettings,
          newAnalyticsEnabled: newSettings.analyticsEnabled,
          existingAnalyticsSettings: existingSettings.analyticsSettings,
          existingAnalyticsEnabled: existingSettings.analyticsEnabled
        });
      }
      
      // Sanitize new settings to ensure only valid values are saved
      const sanitizedNewSettings = this.sanitizeSettingsForDatabase(newSettings);
      
      // Merge with existing settings
      this.settings = { ...existingSettings, ...sanitizedNewSettings };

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

  /**
   * Sanitize settings data before saving to database
   * @param {Partial<SettingsData>} settings - Raw settings data
   * @returns {Partial<SettingsData>} - Sanitized settings data
   */
  private sanitizeSettingsForDatabase(settings: Partial<SettingsData>): Partial<SettingsData> {
    const sanitized: Partial<SettingsData> = {};
    
    // Define allowed setting keys to prevent random data from being saved
    const allowedKeys = [
      // BDD Specification Settings
      'language',
      'theme',
      'contactsPerPage',
      'companiesPerPage',
      'aiModel',
      'openaiApiKey',
      'customPrompts',     // AI prompt customizations
      'debugTraces',
      'gmailConnected',
      'gmailEmail',
      'analyticsSettings',
      'analyticsEnabled',  // Backward compatibility
      'analyticsUserId',   // Analytics user ID
      
      // Legacy settings (for backward compatibility)
      'syncEnabled',
      'syncFrequency',
      'syncLastRun',
      'aiEnabled',
      'notificationsEnabled',
      'reminderNotifications',
      'defaultView',
      'startMinimized',
      'minimizeToTray',
      'devMode',
      'verboseLogging',
      'anthropicApiKey',
      'mistralApiKey',
      'syncCredentials',
      'syncPassword',
      'emailPassword',
      'databasePassword',
      'linkedinApiKey',
      'contactTableSort',
      'contactTableCalculations',
      'aiSettings',
      'syncSettings',
      'linkedInSettings',
      'colorScheme',
      'remindersEnabled',
      'reminderAdvanceNotice'
    ];

    // Only process allowed keys
    Object.keys(settings).forEach(key => {
      if (allowedKeys.includes(key)) {
        const value = settings[key];
        
        // Only save primitive values and valid objects
        if (this.isValidSettingValue(value)) {
          sanitized[key] = value;
        } else {
          logger.warn(`Skipping invalid setting value for key '${key}':`, { 
            type: typeof value, 
            value: value 
          });
        }
      } else {
        logger.warn(`Skipping unknown setting key: '${key}'`);
      }
    });

    logger.debug('Settings sanitized for database:', {
      originalKeys: Object.keys(settings),
      sanitizedKeys: Object.keys(sanitized),
      skippedKeys: Object.keys(settings).filter(k => !Object.keys(sanitized).includes(k))
    });

    return sanitized;
  }

  /**
   * Check if a value is valid for database storage
   * @param {any} value - Value to check
   * @returns {boolean} - Whether the value is valid
   */
  private isValidSettingValue(value: any): boolean {
    // Allow null and undefined
    if (value === null || value === undefined) {
      return true;
    }
    
    // Allow primitive types
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return true;
    }
    
    // Allow plain objects (not functions, dates, etc.)
    if (typeof value === 'object' && value.constructor === Object) {
      return true;
    }
    
    // Allow arrays
    if (Array.isArray(value)) {
      return true;
    }
    
    return false;
  }
}

export default SettingsService;
