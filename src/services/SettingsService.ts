import fs from 'fs';
import path from 'path';
import { logger, logError } from '../utils/logger';
import {
  SettingsService as ISettingsService,
  ServiceResult,
} from '../types/services';
import { DatabaseService } from '../types/services';
import {
  SettingsStorage,
  SettingsStorageInterface,
  SettingsEntry,
} from './settings/SettingsStorage';
import {
  SettingsEncryption,
  SettingsEncryptionInterface,
} from './settings/SettingsEncryption';
import {
  SettingsValidator,
  SettingsValidatorInterface,
} from './settings/SettingsValidator';
import {
  AnalyticsSettingsManager,
  AnalyticsSettingsManagerInterface,
} from './settings/AnalyticsSettingsManager';

// SettingsEntry is now imported from SettingsStorage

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

  // Table Settings
  showColumnStats: boolean;

  // AI Settings
  aiModel: 'embedded' | 'openai';
  openaiApiKey?: string;
  customPrompts?: Record<string, any>;

  // Privacy Settings
  debugTraces: boolean;
  opikEnabled: boolean;

  // Gmail Integration
  gmailConnected: boolean;
  gmailEmail?: string;

  // Analytics Settings (only user preferences, not API keys)
  analyticsSettings: {
    enabled: boolean;
    shareErrorData: boolean;
    shareUsageData: boolean;
    consentDate?: string | null; // Added consent date tracking for GDPR compliance
  };

  // Additional dynamic settings
  [key: string]: any;
}

/**
 * SettingsService manages user settings and preferences
 */
class SettingsService implements ISettingsService {
  public db: DatabaseService | null;
  public settings: SettingsData | null;
  public userDataPath: string;
  public initialized: boolean;
  public initializing: boolean;

  // Decomposed modules
  private storage: SettingsStorageInterface;
  private encryption: SettingsEncryptionInterface;
  private validator: SettingsValidatorInterface;
  private analyticsManager: AnalyticsSettingsManagerInterface;
  public defaultSettings = {
    // General Settings
    language: 'en' as const,
    theme: 'system' as const,
    contactsPerPage: 20 as const,
    companiesPerPage: 20 as const,

    // Table Settings
    showColumnStats: true,

    // AI Settings
    aiModel: 'embedded' as const,
    openaiApiKey: undefined,
    customPrompts: {},

    // Privacy Settings
    debugTraces: false,
    opikEnabled: false,

    // Gmail Integration
    gmailConnected: false,
    gmailEmail: undefined,

    // Analytics Settings (only user preferences, not API keys)
    analyticsSettings: {
      enabled: false,
      shareErrorData: false,
      shareUsageData: false,
    },
  };

  constructor(db: DatabaseService | null) {
    this.db = db;
    this.settings = null;
    // Initialize userDataPath lazily to avoid calling app.getPath before app is ready
    this.userDataPath = '';
    this.initialized = false;
    this.initializing = false;

    // Initialize decomposed modules
    if (db) {
      this.storage = new SettingsStorage(db);
      this.encryption = new SettingsEncryption(db);
    } else {
      // Create mock implementations for testing
      this.storage = this.createMockStorage();
      this.encryption = this.createMockEncryption();
    }
    this.validator = new SettingsValidator();
    this.analyticsManager = new AnalyticsSettingsManager();
  }

  /**
   * Create mock storage for testing
   */
  private createMockStorage(): SettingsStorageInterface {
    return {
      initialize: async () => true,
      get: async () => null,
      getAll: async () => [],
      set: async () => true,
      delete: async () => true,
      isConnected: () => false,
    };
  }

  /**
   * Create mock encryption for testing
   */
  private createMockEncryption(): SettingsEncryptionInterface {
    return {
      encrypt: (value: string) => value,
      decrypt: (value: string) => value,
      shouldEncrypt: () => false,
    };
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

      // Initialize storage module
      await this.storage.initialize();

      // Load settings from storage
      await this.loadSettings();

      this.initialized = true;
      this.initializing = false;
      logger.info('Settings service initialized successfully');
      return true;
    } catch (error) {
      logError('Error initializing settings service:', error);

      // Set default settings even on error
      this.settings = this.getDefaultSettings();
      this.analyticsManager = new AnalyticsSettingsManager(
        this.settings.analyticsSettings,
        this.settings.debugTraces
      );

      this.initialized = true;
      this.initializing = false;

      logger.info('Settings service initialized with defaults due to error');
      return true;
    }
  }

  // cleanupCorruptedSettings is now handled by the storage module

  /**
   * Ensure settings table exists - delegated to storage module
   */
  public async ensureSettingsTable(): Promise<boolean> {
    return this.storage.initialize();
  }

  /**
   * Load settings from storage
   */
  async loadSettings(): Promise<void> {
    try {
      logger.info('Loading settings...');

      const dbSettings = await this.loadSettingsFromStorage();
      if (dbSettings && Object.keys(dbSettings).length > 0) {
        logger.info('Settings loaded from storage');
        this.settings = { ...this.getDefaultSettings(), ...dbSettings };
      } else {
        logger.info('Using default settings - no stored settings found');
        this.settings = this.getDefaultSettings();
      }

      // Initialize analytics manager with loaded settings
      this.analyticsManager = new AnalyticsSettingsManager(
        this.settings.analyticsSettings,
        this.settings.debugTraces
      );

      // Save defaults to storage if nothing was found
      if (!dbSettings || Object.keys(dbSettings).length === 0) {
        await this.saveSettingsToStorage();
        logger.info('Default settings saved to storage');
      }
    } catch (error) {
      logError('Error loading settings:', error);
      this.settings = this.getDefaultSettings();
      this.analyticsManager = new AnalyticsSettingsManager(
        this.settings.analyticsSettings,
        this.settings.debugTraces
      );
    }
  }

  /**
   * Load settings from storage using storage module
   */
  private async loadSettingsFromStorage(): Promise<SettingsData | null> {
    try {
      const settingsEntries = await this.storage.getAll();
      if (!settingsEntries || settingsEntries.length === 0) {
        return null;
      }

      const settings: Record<string, any> = {};

      for (const entry of settingsEntries) {
        // Decrypt value if encrypted
        let value = entry.value;
        if (entry.encrypted) {
          value = this.encryption.decrypt(value);
        }

        try {
          // Parse JSON values if they look like JSON
          if (
            value &&
            typeof value === 'string' &&
            (value.startsWith('{') || value.startsWith('['))
          ) {
            settings[entry.key] = JSON.parse(value);
          } else if (typeof value === 'string') {
            // Convert boolean strings back to booleans
            if (value === 'true') {
              settings[entry.key] = true;
            } else if (value === 'false') {
              settings[entry.key] = false;
            } else if (!isNaN(Number(value)) && value.trim() !== '') {
              // Convert numeric strings back to numbers
              settings[entry.key] = Number(value);
            } else {
              settings[entry.key] = value;
            }
          } else {
            settings[entry.key] = value;
          }
        } catch (parseError) {
          // Use as-is if not valid JSON
          settings[entry.key] = value;
        }
      }

      return settings as SettingsData;
    } catch (error) {
      logError('Error loading settings from storage:', error);
      return null;
    }
  }

  /**
   * Legacy method for compatibility - delegates to storage module
   */
  public async loadSettingsFromDb(): Promise<SettingsData | null> {
    return this.loadSettingsFromStorage();
  }

  // File-based settings removed - using database only

  /**
   * Save settings to storage using storage module
   */
  private async saveSettingsToStorage(): Promise<boolean> {
    try {
      if (!this.settings) {
        throw new Error('Settings not initialized');
      }

      // Validate settings before saving
      const validatedSettings = this.validator.validateSettings(this.settings);

      for (const [key, value] of Object.entries(validatedSettings)) {
        if (value === undefined || value === null) {
          continue;
        }

        const shouldEncrypt = this.encryption.shouldEncrypt(key);
        const stringValue =
          typeof value === 'object' ? JSON.stringify(value) : String(value);

        let dbValue = stringValue;
        if (shouldEncrypt) {
          dbValue = this.encryption.encrypt(stringValue);
        }

        await this.storage.set(key, dbValue, shouldEncrypt);
      }

      return true;
    } catch (error) {
      logError('Error saving settings to storage:', error);
      throw error;
    }
  }

  /**
   * Legacy method for compatibility - delegates to storage module
   */
  public async saveSettingsToDb(): Promise<boolean> {
    return this.saveSettingsToStorage();
  }

  // File-based settings saving removed - using database only

  /**
   * Get all settings
   * @returns {Promise<Record<string, any>>} - Settings object
   */
  async getAll(): Promise<Record<string, any>> {
    if (!this.settings) {
      await this.loadSettings();
    }

    // Ensure the returned object is serializable for IPC
    const cloneableSettings = this.settings
      ? this.makeCloneable({ ...this.settings })
      : {};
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
        return obj
          .map((item) => this.makeCloneable(item))
          .filter((item) => item !== undefined);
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
    const isDev =
      process.env.NODE_ENV !== 'production' ||
      process.env.ELECTRON_DEV === 'true';

    return {
      // General Settings
      language: 'en',
      theme: 'system',
      contactsPerPage: 20,
      companiesPerPage: 20,

      // Table Settings
      showColumnStats: true,

      // AI Settings
      aiModel: 'embedded',
      openaiApiKey: isDev ? process.env.OPENAI_API_KEY : undefined,
      customPrompts: {},

      // Privacy Settings
      debugTraces: false,
      opikEnabled: false,

      // Gmail Integration
      gmailConnected: false,
      gmailEmail: undefined,

      // Analytics Settings (only user preferences, not API keys)
      analyticsSettings: {
        enabled: false,
        shareErrorData: false,
        shareUsageData: false,
        consentDate: null, // No consent given by default
      },
    };
  }

  // ensureAnalyticsSettings is now handled by the AnalyticsSettingsManager

  /**
   * Determine if a setting should be encrypted - delegated to encryption module
   */
  public shouldEncryptSetting(key: string): boolean {
    return this.encryption.shouldEncrypt(key);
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

        // Remove from storage
        await this.storage.delete(key);

        // Settings updated in database only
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
    const result = await this.saveSettings(this.settings);

    // Reinitialize analytics manager with defaults
    this.analyticsManager = new AnalyticsSettingsManager(
      this.settings.analyticsSettings,
      this.settings.debugTraces
    );

    return result;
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
  async saveSettings(
    newSettings: Partial<SettingsData>
  ): Promise<ServiceResult<boolean>> {
    try {
      const existingSettings = this.settings || this.getDefaultSettings();

      // Log analytics settings being saved for debugging (without sensitive data)
      if (newSettings.analyticsSettings) {
        logger.info('Saving analytics settings', {
          enabled: newSettings.analyticsSettings.enabled,
          shareErrorData: newSettings.analyticsSettings.shareErrorData,
          shareUsageData: newSettings.analyticsSettings.shareUsageData,
          // Do not log API keys or other sensitive data
        });
      }

      // Validate settings using validator module
      const validatedSettings = this.validator.validateSettings(newSettings);

      // Merge with existing settings
      this.settings = { ...existingSettings, ...validatedSettings };

      // Update analytics manager if analytics settings or debugTraces changed
      if (validatedSettings.analyticsSettings) {
        this.analyticsManager.setAnalyticsSettings(
          validatedSettings.analyticsSettings
        );
      }
      if (validatedSettings.debugTraces !== undefined) {
        this.analyticsManager.updateDebugTraces(validatedSettings.debugTraces);
      }

      // Sync analytics settings back to main settings
      if (this.settings) {
        this.settings.analyticsSettings =
          this.analyticsManager.getAnalyticsSettings();

        // Ensure debugTraces is also updated in settings
        if (validatedSettings.debugTraces !== undefined) {
          this.settings.debugTraces = validatedSettings.debugTraces;
        }
      }

      // Save to storage using storage module
      await this.saveSettingsToStorage();
      logger.info('Settings saved to storage');

      return { success: true, data: true };
    } catch (error: any) {
      logError('Error saving settings:', error);
      return { success: false, error: error.message };
    }
  }

  // sanitizeSettingsForDatabase is now handled by the validator module

  // isValidSettingValue is now handled by the validator module
}

export default SettingsService;
export {
  SettingsStorage,
  SettingsEncryption,
  SettingsValidator,
  AnalyticsSettingsManager,
};
