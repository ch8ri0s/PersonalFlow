/**
 * Settings validation module
 * Handles validation of setting keys and values before storage
 */

export interface SettingsValidatorInterface {
  isValidKey(key: string): boolean;
  isValidValue(value: any): boolean;
  sanitizeValue(value: any): any;
  getValidKeys(): string[];
  validateSettings(settings: Record<string, any>): Record<string, any>;
}

/**
 * Validates settings data before storage
 * Ensures only allowed keys and valid values are persisted
 */
export class SettingsValidator implements SettingsValidatorInterface {
  private validKeys = new Set([
    // General Settings
    'language',
    'theme',
    'contactsPerPage',
    'companiesPerPage',
    'showColumnStats',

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
    'analyticsUserId',

    // Additional settings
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
    'googleApiKey',
    'googleSearchEngineId',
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
    'aiAssistantPanelWidth',
  ]);

  /**
   * Check if a setting key is valid/allowed
   */
  isValidKey(key: string): boolean {
    return this.validKeys.has(key);
  }

  /**
   * Check if a setting value can be safely stored
   */
  isValidValue(value: any): boolean {
    // Allow null and undefined
    if (value === null || value === undefined) {
      return true;
    }

    // Allow primitive types
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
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

  /**
   * Sanitize a value for database storage
   */
  sanitizeValue(value: any): any {
    if (!this.isValidValue(value)) {
      return undefined;
    }

    // For objects and arrays, ensure they can be JSON stringified
    if (typeof value === 'object' && value !== null) {
      try {
        JSON.stringify(value);
        return value;
      } catch {
        return undefined;
      }
    }

    return value;
  }

  /**
   * Get list of all valid setting keys
   */
  getValidKeys(): string[] {
    return Array.from(this.validKeys);
  }

  /**
   * Add a key to the valid keys set
   */
  addValidKey(key: string): void {
    this.validKeys.add(key);
  }

  /**
   * Remove a key from the valid keys set
   */
  removeValidKey(key: string): void {
    this.validKeys.delete(key);
  }

  /**
   * Validate and sanitize a complete settings object
   */
  validateSettings(settings: Record<string, any>): Record<string, any> {
    const validated: Record<string, any> = {};

    for (const [key, value] of Object.entries(settings)) {
      if (this.isValidKey(key)) {
        const sanitizedValue = this.sanitizeValue(value);
        if (sanitizedValue !== undefined) {
          validated[key] = sanitizedValue;
        }
      }
    }

    return validated;
  }
}
