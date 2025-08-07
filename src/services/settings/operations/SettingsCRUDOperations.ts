import { logger, logError } from '../../../utils/logger';
import { ServiceResult } from '../../../types/services';
import { SettingsData, SENSITIVE_KEYS } from '../core/SettingsTypes';
import { DatabaseSettingsStorage } from '../storage/DatabaseSettingsStorage';
import { SettingsEncryption } from '../security/SettingsEncryption';
import { SettingsValidator } from '../validation/SettingsValidator';
import { SettingsSanitizer } from '../validation/SettingsSanitizer';
import { AnalyticsSettingsManager } from '../utils/AnalyticsSettingsManager';

/**
 * Handles CRUD operations for settings
 */
export class SettingsCRUDOperations {
  constructor(
    private storage: DatabaseSettingsStorage,
    private encryption: SettingsEncryption,
    private validator: SettingsValidator,
    private sanitizer: SettingsSanitizer
  ) {}

  /**
   * Get a specific setting
   */
  async get(settings: SettingsData | null, key: string, defaultValue: any = null): Promise<any> {
    if (!settings) return defaultValue;
    return settings && settings[key] !== undefined ? settings[key] : defaultValue;
  }

  /**
   * Set a specific setting
   */
  async set(
    currentSettings: SettingsData | null, 
    key: string, 
    value: any, 
    encrypt: boolean = false
  ): Promise<{ success: boolean; updatedSettings?: SettingsData }> {
    try {
      // Validate single value
      const validation = this.validator.validateSingle(key, value);
      if (!validation.valid) {
        logger.warn(`Validation failed for ${key}:`, validation.errors);
      }

      // Update in memory
      const settings = currentSettings || {} as SettingsData;
      const updatedSettings = { ...settings, [key]: value };

      // Determine if encryption is needed
      const shouldEncrypt = encrypt || this.encryption.shouldEncrypt(key);

      // Save to database immediately for persistence
      await this.storage.set(key, value, shouldEncrypt);

      return { success: true, updatedSettings };
      
    } catch (error) {
      logError(`Error setting ${key}:`, error);
      return { success: false };
    }
  }

  /**
   * Save multiple settings
   */
  async saveSettings(
    currentSettings: SettingsData | null,
    newSettings: Partial<SettingsData>,
    defaultSettings: SettingsData
  ): Promise<ServiceResult<{ updatedSettings: SettingsData }>> {
    try {
      // Log analytics settings for debugging
      if (newSettings.analyticsSettings || newSettings.analyticsEnabled !== undefined) {
        logger.info('Saving analytics settings:', {
          newAnalyticsSettings: newSettings.analyticsSettings,
          newAnalyticsEnabled: newSettings.analyticsEnabled,
        });
      }

      // Validate new settings
      const validation = this.validator.validate(newSettings);
      if (!validation.valid) {
        logger.warn('Settings validation errors:', validation.errors);
      }
      if (validation.warnings) {
        logger.debug('Settings validation warnings:', validation.warnings);
      }

      // Sanitize new settings
      const sanitized = this.sanitizer.sanitize(newSettings);

      // Merge with existing
      const existingSettings = currentSettings || defaultSettings;
      let updatedSettings = { ...existingSettings, ...sanitized };

      // Ensure analytics settings structure
      updatedSettings = AnalyticsSettingsManager.ensureAnalyticsSettings(updatedSettings);

      // Save to database
      const saved = await this.storage.save(updatedSettings);

      if (saved) {
        logger.info('Settings saved successfully to database');
        return { success: true, data: { updatedSettings } };
      } else {
        return { success: false, error: 'Failed to save to database' };
      }
      
    } catch (error: any) {
      logError('Error saving settings:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Delete a setting
   */
  async delete(
    currentSettings: SettingsData | null, 
    key: string
  ): Promise<{ success: boolean; updatedSettings?: SettingsData }> {
    try {
      if (!currentSettings || currentSettings[key] === undefined) {
        return { success: false };
      }

      // Remove from memory
      const updatedSettings = { ...currentSettings };
      delete updatedSettings[key];

      // Remove from database
      const removed = await this.storage.delete(key);

      return { success: removed, updatedSettings: removed ? updatedSettings : currentSettings };
      
    } catch (error) {
      logError(`Error deleting setting ${key}:`, error);
      return { success: false };
    }
  }

  /**
   * Reset settings to defaults
   */
  async resetSettings(defaultSettings: SettingsData): Promise<ServiceResult<{ updatedSettings: SettingsData }>> {
    try {
      // Clear database and save defaults
      await this.storage.clear();
      const saved = await this.storage.save(defaultSettings);

      return { 
        success: saved, 
        data: { updatedSettings: defaultSettings },
        message: saved ? 'Settings reset to defaults' : 'Failed to save defaults to database'
      };
      
    } catch (error: any) {
      logError('Error resetting settings:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Load settings from storage
   */
  async loadSettings(defaultSettings: SettingsData): Promise<SettingsData> {
    try {
      logger.info('Loading settings from database...');

      // Load from database storage
      const loadedSettings = await this.storage.load();
      
      if (loadedSettings && Object.keys(loadedSettings).length > 0) {
        // Validate loaded settings
        const validation = this.validator.validate(loadedSettings);
        if (!validation.valid) {
          logger.warn('Loaded settings have validation errors:', validation.errors);
          if (validation.warnings) {
            logger.info('Settings validation warnings:', validation.warnings);
          }
        }

        // Merge with defaults to ensure all keys exist
        let settings = { ...defaultSettings, ...loadedSettings };
        
        // Ensure analytics settings structure
        settings = AnalyticsSettingsManager.ensureAnalyticsSettings(settings);
        
        logger.info('Settings loaded from database');
        return settings;
      } else {
        // First run - use defaults and save to database
        logger.info('No existing settings found, initializing with defaults');
        
        // Save defaults to database for persistence
        await this.storage.save(defaultSettings);
        logger.info('Default settings saved to database');
        
        return defaultSettings;
      }
      
    } catch (error) {
      logError('Error loading settings from database:', error);
      // Use defaults if database load fails
      return defaultSettings;
    }
  }
}