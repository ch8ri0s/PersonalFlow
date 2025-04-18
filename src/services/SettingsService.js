const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const logger = require('../utils/logger');

// Handle running outside of Electron
let app;
try {
  // Try to load electron directly
  const { app: electronApp } = require('electron');
  app = electronApp;
} catch (error) {
  // Create mock app for running in Node.js environment
  app = {
    getPath: (name) => {
      if (name === 'userData') {
        return path.join(process.cwd(), 'userData');
      }
      return '';
    }
  };
  console.log('SettingsService: Running with mock Electron app');
}

/**
 * SettingsService manages user settings and preferences
 */
class SettingsService {
  constructor(db) {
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
  async initialize() {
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
      logger.error('Error initializing settings service:', error);
      
      // Set default settings even on error
      this.settings = this.getDefaultSettings();
      
      // Try to save defaults to file as fallback
      try {
        this.saveSettingsToFile();
      } catch (fileError) {
        logger.error('Could not save default settings to file:', fileError);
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
  async ensureSettingsTable() {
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
      logger.error('Error ensuring settings table:', error);
      throw error;
    }
  }

  /**
   * Load settings from database or file
   */
  async loadSettings() {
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
          logger.warn('Could not load settings from database, falling back to file:', dbError);
        }
      }
      
      // Fall back to loading from file
      logger.info('Attempting to load settings from file');
      this.loadSettingsFromFile();
    } catch (error) {
      logger.error('Error loading settings:', error);
      this.settings = this.getDefaultSettings();
    }
  }

  /**
   * Load settings from database
   * @returns {Promise<Object|null>} - Settings object or null if not found
   */
  async loadSettingsFromDb() {
    try {
      if (!this.db || !this.db.isConnected()) {
        return null;
      }
      
      try {
        const settingsEntries = await this.db.dbAll('SELECT key, value, encrypted FROM settings');
        
        if (!settingsEntries || settingsEntries.length === 0) {
          logger.info('No settings found in database');
          return null;
        }
        
        const settings = {};
        
        for (const entry of settingsEntries) {
          // Decrypt value if encrypted
          let value = entry.value;
          if (entry.encrypted && entry.value) {
            try {
              value = this.db.decrypt(value);
            } catch (decryptError) {
              logger.error(`Error decrypting setting ${entry.key}:`, decryptError);
              // Use raw value if decryption fails
            }
          }
          
          try {
            // Parse JSON values if they look like JSON
            if (value && (value.startsWith('{') || value.startsWith('['))) {
              settings[entry.key] = JSON.parse(value);
            } else {
              settings[entry.key] = value;
            }
          } catch (parseError) {
            // Use as-is if not valid JSON
            settings[entry.key] = value;
          }
        }
        
        return settings;
      } catch (error) {
        // Handle specific "no such table" error
        if (error.message && error.message.includes('no such table')) {
          logger.warn('Settings table does not exist yet');
          await this.ensureSettingsTable();
          return null;
        }
        
        throw error;
      }
    } catch (error) {
      logger.error('Error loading settings from database:', error);
      return null;
    }
  }

  /**
   * Load settings from file
   */
  loadSettingsFromFile() {
    try {
      if (fs.existsSync(this.settingsPath)) {
        const settingsData = fs.readFileSync(this.settingsPath, 'utf8');
        this.settings = JSON.parse(settingsData);
        logger.info('Successfully loaded settings from file');
      } else {
        logger.info('Settings file does not exist, using defaults');
        this.settings = this.getDefaultSettings();
        this.saveSettingsToFile();
      }
    } catch (error) {
      logger.error('Error loading settings from file:', error);
      this.settings = this.getDefaultSettings();
    }
  }

  /**
   * Save settings to database and file
   * @param {Object} newSettings - New settings to save
   * @returns {Promise<Object>} - Result with success flag
   */
  async saveSettings(newSettings = {}) {
    try {
      // Merge with existing settings
      this.settings = { ...this.settings || this.getDefaultSettings(), ...newSettings };
      
      // Save to database if available
      if (this.db && this.db.isConnected()) {
        try {
          await this.saveSettingsToDb();
          logger.info('Settings saved to database');
        } catch (dbError) {
          logger.error('Error saving settings to database:', dbError);
        }
      }
      
      // Also save to file as backup
      this.saveSettingsToFile();
      
      return { success: true, message: 'Settings saved successfully' };
    } catch (error) {
      logger.error('Error saving settings:', error);
      return { success: false, message: error.message };
    }
  }

  /**
   * Save settings to database
   */
  async saveSettingsToDb() {
    try {
      if (!this.db || !this.db.isConnected()) {
        throw new Error('Database not available');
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
        const stringValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
        
        // Encrypt if necessary
        const dbValue = shouldEncrypt ? this.db.encrypt(stringValue) : stringValue;
        
        // Use INSERT OR REPLACE for simplicity
        await this.db.dbRun(
          'INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
          [key, dbValue, shouldEncrypt ? 1 : 0]
        );
      }
      
      return true;
    } catch (error) {
      logger.error('Error saving settings to database:', error);
      throw error;
    }
  }

  /**
   * Save settings to file
   */
  saveSettingsToFile() {
    try {
      // Ensure directory exists
      if (!fs.existsSync(path.dirname(this.settingsPath))) {
        fs.mkdirSync(path.dirname(this.settingsPath), { recursive: true });
      }
      
      // Create a safe copy of settings that doesn't include sensitive information
      const safeSettings = { ...this.settings };
      
      // Remove sensitive data
      delete safeSettings.openaiApiKey;
      delete safeSettings.anthropicApiKey;
      delete safeSettings.mistralApiKey;
      delete safeSettings.syncCredentials;
      
      // Save to file
      fs.writeFileSync(this.settingsPath, JSON.stringify(safeSettings, null, 2));
      logger.info('Settings saved to file');
      
      return true;
    } catch (error) {
      logger.error('Error saving settings to file:', error);
      throw error;
    }
  }

  /**
   * Get settings
   * @returns {Promise<Object>} - Settings object
   */
  async getSettings() {
    if (!this.settings) {
      await this.loadSettings();
    }
    
    return { ...this.settings };
  }

  /**
   * Get default settings
   * @returns {Object} - Default settings
   */
  getDefaultSettings() {
    return {
      // General settings
      theme: 'light',
      language: 'en',
      
      // Sync settings
      syncEnabled: false,
      syncFrequency: '60', // minutes
      syncLastRun: null,
      
      // AI settings
      aiEnabled: false,
      aiModel: 'local', // local, openai, anthropic, mistral
      
      // Notification settings
      notificationsEnabled: true,
      reminderNotifications: true,
      
      // Display settings
      contactsPerPage: 10,
      defaultView: 'cards',
      
      // App behavior
      startMinimized: false,
      minimizeToTray: true,
      
      // Developer settings
      devMode: false,
      verboseLogging: false
    };
  }

  /**
   * Determine if a setting should be encrypted
   * @param {string} key - Setting key
   * @returns {boolean} - Whether the setting should be encrypted
   */
  shouldEncryptSetting(key) {
    const sensitiveKeys = [
      'openaiApiKey', 
      'anthropicApiKey', 
      'mistralApiKey',
      'syncCredentials',
      'syncPassword',
      'emailPassword',
      'databasePassword'
    ];
    
    return sensitiveKeys.includes(key);
  }

  /**
   * Get setting value
   * @param {string} key - Setting key
   * @param {any} defaultValue - Default value if setting not found
   * @returns {any} - Setting value
   */
  getSetting(key, defaultValue = null) {
    if (!this.settings) {
      return defaultValue;
    }
    
    return this.settings[key] !== undefined ? this.settings[key] : defaultValue;
  }

  /**
   * Set setting value
   * @param {string} key - Setting key
   * @param {any} value - Setting value
   * @returns {Promise<Object>} - Result with success flag
   */
  async setSetting(key, value) {
    return this.saveSettings({ [key]: value });
  }

  /**
   * Reset settings to defaults
   * @returns {Promise<Object>} - Result with success flag
   */
  async resetSettings() {
    this.settings = this.getDefaultSettings();
    return this.saveSettings(this.settings);
  }
}

module.exports = SettingsService; 