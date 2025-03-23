const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');

/**
 * SettingsService manages user settings and preferences
 */
class SettingsService {
  constructor(db) {
    this.db = db;
    this.settings = null;
    this.userDataPath = app.getPath('userData');
    this.settingsPath = path.join(this.userDataPath, 'settings.json');
    
    // Initialize the service
    this.initialize();
  }

  /**
   * Initialize the settings service
   */
  async initialize() {
    try {
      // Load settings from database or file
      await this.loadSettings();
      
      console.log('Settings service initialized');
    } catch (error) {
      console.error('Error initializing settings service:', error);
      // If settings couldn't be loaded, create default settings
      this.settings = this.getDefaultSettings();
      await this.saveSettings(this.settings);
    }
  }

  /**
   * Load settings from database or file
   */
  async loadSettings() {
    try {
      // Try to load from database first
      if (this.db) {
        const settingsFromDb = await this.loadSettingsFromDb();
        if (settingsFromDb) {
          this.settings = settingsFromDb;
          return;
        }
      }
      
      // Fall back to loading from file
      this.loadSettingsFromFile();
    } catch (error) {
      console.error('Error loading settings:', error);
      this.settings = this.getDefaultSettings();
    }
  }

  /**
   * Load settings from database
   * @returns {Promise<Object|null>} - Settings object or null if not found
   */
  async loadSettingsFromDb() {
    try {
      if (!this.db) {
        return null;
      }
      
      const settingsEntries = await this.db.dbAll('SELECT key, value, encrypted FROM settings');
      
      if (!settingsEntries || settingsEntries.length === 0) {
        return null;
      }
      
      const settings = {};
      
      for (const entry of settingsEntries) {
        // Decrypt value if encrypted
        let value = entry.value;
        if (entry.encrypted && value) {
          value = this.db.decrypt(value);
        }
        
        try {
          // Parse JSON values
          settings[entry.key] = JSON.parse(value);
        } catch (e) {
          // Use as-is if not valid JSON
          settings[entry.key] = value;
        }
      }
      
      return settings;
    } catch (error) {
      console.error('Error loading settings from database:', error);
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
      } else {
        this.settings = this.getDefaultSettings();
        this.saveSettingsToFile();
      }
    } catch (error) {
      console.error('Error loading settings from file:', error);
      this.settings = this.getDefaultSettings();
    }
  }

  /**
   * Save settings to database and file
   * @param {Object} newSettings - New settings to save
   */
  async saveSettings(newSettings = {}) {
    try {
      // Merge with existing settings
      this.settings = { ...this.settings, ...newSettings };
      
      // Save to database if available
      if (this.db) {
        await this.saveSettingsToDb();
      }
      
      // Also save to file as backup
      this.saveSettingsToFile();
      
      return { success: true, message: 'Settings saved successfully' };
    } catch (error) {
      console.error('Error saving settings:', error);
      return { success: false, message: error.message };
    }
  }

  /**
   * Save settings to database
   */
  async saveSettingsToDb() {
    try {
      if (!this.db) {
        throw new Error('Database not available');
      }
      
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
        
        // Check if setting exists
        const existingSetting = await this.db.dbGet(
          'SELECT key FROM settings WHERE key = ?', 
          [key]
        );
        
        if (existingSetting) {
          // Update existing setting
          await this.db.dbRun(
            'UPDATE settings SET value = ?, encrypted = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?',
            [dbValue, shouldEncrypt, key]
          );
        } else {
          // Insert new setting
          await this.db.dbRun(
            'INSERT INTO settings (key, value, encrypted, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
            [key, dbValue, shouldEncrypt]
          );
        }
      }
    } catch (error) {
      console.error('Error saving settings to database:', error);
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
    } catch (error) {
      console.error('Error saving settings to file:', error);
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
      
      // Local AI settings
      localAiEnabled: true,
      preferredLocalModel: 'mistralSmall', // Default to smaller model
      modelDownloadPath: null, // Use default path
      
      // Security settings
      biometricEnabled: true,
      
      // Notification settings
      remindersEnabled: true,
      reminderAdvanceNotice: '24', // hours
      
      // Display settings
      contactsPerPage: 20,
      showCompanyInContacts: true,
      showTitleInContacts: true
    };
  }

  /**
   * Determine if a setting should be encrypted
   * @param {string} key - Setting key
   * @returns {boolean} - Whether the setting should be encrypted
   */
  shouldEncryptSetting(key) {
    // List of settings that should be encrypted
    const sensitiveSettings = [
      'openaiApiKey',
      'anthropicApiKey',
      'mistralApiKey',
      'syncCredentials',
      'syncToken',
      'syncPassword',
      'subscriptionInfo'
    ];
    
    return sensitiveSettings.includes(key);
  }

  /**
   * Get a specific setting
   * @param {string} key - Setting key
   * @param {*} defaultValue - Default value if setting is not found
   * @returns {*} - Setting value
   */
  getSetting(key, defaultValue = null) {
    if (!this.settings) {
      this.loadSettings();
    }
    
    return this.settings[key] !== undefined ? this.settings[key] : defaultValue;
  }

  /**
   * Set a specific setting
   * @param {string} key - Setting key
   * @param {*} value - Setting value
   */
  async setSetting(key, value) {
    const newSettings = { [key]: value };
    return await this.saveSettings(newSettings);
  }

  /**
   * Reset settings to default
   */
  async resetSettings() {
    this.settings = this.getDefaultSettings();
    return await this.saveSettings(this.settings);
  }
}

module.exports = SettingsService; 