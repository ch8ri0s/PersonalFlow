import { SettingsData } from '../core/SettingsTypes';
import { DatabaseSettingsStorage } from '../storage/DatabaseSettingsStorage';
import { SettingsEncryption } from '../security/SettingsEncryption';
import { getDefaultSettings } from '../core/SettingsDefaults';
import { logger } from '../../../utils/logger';

/**
 * Provides backward compatibility methods for legacy SettingsService usage
 */
export class BackwardCompatibilityAdapter {
  constructor(
    private storage: DatabaseSettingsStorage,
    private encryption: SettingsEncryption
  ) {}

  /**
   * Get default settings (backward compatibility)
   */
  getDefaultSettings(): SettingsData {
    return getDefaultSettings();
  }

  /**
   * Check if setting should be encrypted (backward compatibility)
   */
  shouldEncryptSetting(key: string): boolean {
    return this.encryption.shouldEncrypt(key);
  }

  /**
   * Ensure settings table exists (backward compatibility)
   */
  async ensureSettingsTable(): Promise<boolean> {
    return this.storage.initialize();
  }

  /**
   * Load settings from database (backward compatibility)
   */
  async loadSettingsFromDb(): Promise<SettingsData | null> {
    return this.storage.load();
  }

  /**
   * Save settings to database (backward compatibility)
   */
  async saveSettingsToDb(settings: SettingsData): Promise<boolean> {
    return this.storage.save(settings);
  }

  /**
   * Load settings from file (backward compatibility - no-op)
   */
  loadSettingsFromFile(): void {
    logger.debug('loadSettingsFromFile called but settings are database-only');
  }

  /**
   * Save settings to file (backward compatibility - no-op)
   */
  saveSettingsToFile(): boolean {
    logger.debug('saveSettingsToFile called but settings are database-only');
    return true;
  }

  /**
   * Migrate old settings format to new format
   */
  migrateOldSettings(oldSettings: any): SettingsData {
    const defaults = getDefaultSettings();
    const migrated = { ...defaults };

    // Map old property names to new ones
    const propertyMappings: Record<string, string> = {
      'analytics_enabled': 'analyticsEnabled',
      'debug_traces': 'debugTraces',
      'ai_model': 'aiModel',
      'openai_api_key': 'openaiApiKey',
      'contacts_per_page': 'contactsPerPage',
      'companies_per_page': 'companiesPerPage',
      'gmail_connected': 'gmailConnected',
      'gmail_email': 'gmailEmail',
    };

    // Apply mappings
    Object.entries(propertyMappings).forEach(([oldKey, newKey]) => {
      if (oldSettings[oldKey] !== undefined) {
        migrated[newKey] = oldSettings[oldKey];
      }
    });

    // Copy direct mappings
    const directMappings = [
      'theme', 'language', 'aiEnabled', 'notificationsEnabled',
      'customPrompts', 'analyticsSettings', 'contactTableSort'
    ];

    directMappings.forEach(key => {
      if (oldSettings[key] !== undefined) {
        migrated[key] = oldSettings[key];
      }
    });

    return migrated;
  }

  /**
   * Validate that all required methods exist for backward compatibility
   */
  validateCompatibility(): boolean {
    const requiredMethods = [
      'getDefaultSettings',
      'shouldEncryptSetting', 
      'ensureSettingsTable',
      'loadSettingsFromDb',
      'saveSettingsToDb',
      'loadSettingsFromFile',
      'saveSettingsToFile'
    ];

    return requiredMethods.every(method => 
      typeof (this as any)[method] === 'function'
    );
  }

  /**
   * Get compatibility information
   */
  getCompatibilityInfo() {
    return {
      version: '2.0.0',
      databaseOnly: true,
      backwardCompatible: true,
      supportedMethods: [
        'getDefaultSettings',
        'shouldEncryptSetting',
        'ensureSettingsTable', 
        'loadSettingsFromDb',
        'saveSettingsToDb'
      ],
      deprecatedMethods: [
        'loadSettingsFromFile',
        'saveSettingsToFile'
      ],
      migratedProperties: {
        'analytics_enabled': 'analyticsEnabled',
        'debug_traces': 'debugTraces',
        'ai_model': 'aiModel',
        'openai_api_key': 'openaiApiKey',
        'contacts_per_page': 'contactsPerPage',
        'companies_per_page': 'companiesPerPage',
        'gmail_connected': 'gmailConnected',
        'gmail_email': 'gmailEmail',
      }
    };
  }
}