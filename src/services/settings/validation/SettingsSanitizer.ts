import { 
  SettingsData, 
  SettingKey,
  LEGACY_KEYS
} from '../core/SettingsTypes';
import { logger } from '../../../utils/logger';

/**
 * Sanitizes settings data before storage
 */
export class SettingsSanitizer {
  private allowedKeys: Set<string>;

  constructor() {
    // Build allowed keys from enum and legacy keys
    this.allowedKeys = new Set([
      ...Object.values(SettingKey),
      ...LEGACY_KEYS,
    ]);
  }

  /**
   * Sanitize settings data for storage
   */
  sanitize(settings: Partial<SettingsData>): Partial<SettingsData> {
    const sanitized: Partial<SettingsData> = {};

    for (const [key, value] of Object.entries(settings)) {
      // Skip unknown keys
      if (!this.allowedKeys.has(key)) {
        logger.warn(`Skipping unknown setting key: ${key}`);
        continue;
      }

      // Skip invalid values
      if (!this.isValidValue(value)) {
        logger.warn(`Skipping invalid value for key ${key}:`, { 
          type: typeof value, 
          value 
        });
        continue;
      }

      // Sanitize specific values
      const sanitizedValue = this.sanitizeValue(key, value);
      if (sanitizedValue !== undefined) {
        sanitized[key] = sanitizedValue;
      }
    }

    return sanitized;
  }

  /**
   * Sanitize a single value based on its key
   */
  private sanitizeValue(key: string, value: any): any {
    // Handle null/undefined
    if (value === null || value === undefined) {
      return value;
    }

    switch (key) {
      case SettingKey.LANGUAGE:
        return this.sanitizeEnum(value, ['en', 'fr'], 'en');
        
      case SettingKey.THEME:
        return this.sanitizeEnum(value, ['light', 'dark', 'system'], 'system');
        
      case SettingKey.CONTACTS_PER_PAGE:
      case SettingKey.COMPANIES_PER_PAGE:
        return this.sanitizeEnum(value, [5, 10, 20, 50, 100], 20);
        
      case SettingKey.AI_MODEL:
        return this.sanitizeEnum(value, ['embedded', 'openai', 'local', 'mistral'], 'embedded');
        
      case SettingKey.DEBUG_TRACES:
      case SettingKey.GMAIL_CONNECTED:
      case SettingKey.ANALYTICS_ENABLED:
        return this.sanitizeBoolean(value);
        
      case SettingKey.OPENAI_API_KEY:
      case SettingKey.GMAIL_EMAIL:
      case SettingKey.ANALYTICS_USER_ID:
        return this.sanitizeString(value);
        
      case SettingKey.CUSTOM_PROMPTS:
        return this.sanitizeObject(value);
        
      case SettingKey.ANALYTICS_SETTINGS:
        return this.sanitizeAnalyticsSettings(value);
        
      case SettingKey.AI_ASSISTANT_PANEL_WIDTH:
        return this.sanitizeNumber(value, 200, 800, 400);
        
      default:
        // For unknown keys, apply basic sanitization
        return this.sanitizeGeneric(value);
    }
  }

  /**
   * Sanitize enum values
   */
  private sanitizeEnum<T>(value: any, allowed: T[], defaultValue: T): T {
    if (allowed.includes(value)) {
      return value;
    }
    logger.warn(`Invalid enum value: ${value}. Using default: ${defaultValue}`);
    return defaultValue;
  }

  /**
   * Sanitize boolean values
   */
  private sanitizeBoolean(value: any): boolean {
    if (typeof value === 'boolean') {
      return value;
    }
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (value === 1) return true;
    if (value === 0) return false;
    
    logger.warn(`Invalid boolean value: ${value}. Using false`);
    return false;
  }

  /**
   * Sanitize string values
   */
  private sanitizeString(value: any, maxLength: number = 1000): string | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }
    
    const str = String(value);
    
    // Remove control characters
    const sanitized = str.replace(/[\x00-\x1F\x7F]/g, '');
    
    // Truncate if too long
    if (sanitized.length > maxLength) {
      logger.warn(`String truncated from ${sanitized.length} to ${maxLength} characters`);
      return sanitized.substring(0, maxLength);
    }
    
    return sanitized;
  }

  /**
   * Sanitize number values
   */
  private sanitizeNumber(value: any, min?: number, max?: number, defaultValue?: number): number | undefined {
    const num = Number(value);
    
    if (isNaN(num)) {
      logger.warn(`Invalid number value: ${value}`);
      return defaultValue;
    }
    
    if (min !== undefined && num < min) {
      logger.warn(`Number ${num} below minimum ${min}`);
      return min;
    }
    
    if (max !== undefined && num > max) {
      logger.warn(`Number ${num} above maximum ${max}`);
      return max;
    }
    
    return num;
  }

  /**
   * Sanitize object values
   */
  private sanitizeObject(value: any): object | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }
    
    if (typeof value !== 'object') {
      logger.warn(`Expected object but got ${typeof value}`);
      return {};
    }
    
    // Remove functions and undefined values
    const sanitized: any = {};
    for (const [key, val] of Object.entries(value)) {
      if (typeof val !== 'function' && val !== undefined) {
        sanitized[key] = val;
      }
    }
    
    return sanitized;
  }

  /**
   * Sanitize analytics settings
   */
  private sanitizeAnalyticsSettings(value: any): any {
    if (!value || typeof value !== 'object') {
      return {
        enabled: false,
        shareErrorData: false,
        shareUsageData: false,
      };
    }
    
    return {
      enabled: this.sanitizeBoolean(value.enabled || false),
      shareErrorData: this.sanitizeBoolean(value.shareErrorData || false),
      shareUsageData: this.sanitizeBoolean(value.shareUsageData || false),
      posthogApiKey: this.sanitizeString(value.posthogApiKey),
      posthogHost: this.sanitizeString(value.posthogHost),
    };
  }

  /**
   * Generic sanitization for unknown types
   */
  private sanitizeGeneric(value: any): any {
    // Handle primitives
    if (typeof value === 'string') {
      return this.sanitizeString(value);
    }
    if (typeof value === 'number') {
      return this.sanitizeNumber(value);
    }
    if (typeof value === 'boolean') {
      return value;
    }
    
    // Handle objects and arrays
    if (typeof value === 'object') {
      return this.sanitizeObject(value);
    }
    
    // Skip functions and symbols
    if (typeof value === 'function' || typeof value === 'symbol') {
      logger.warn(`Skipping unsupported type: ${typeof value}`);
      return undefined;
    }
    
    return value;
  }

  /**
   * Check if a value is valid for storage
   */
  private isValidValue(value: any): boolean {
    // Allow null and undefined
    if (value === null || value === undefined) {
      return true;
    }
    
    // Skip functions and symbols
    if (typeof value === 'function' || typeof value === 'symbol') {
      return false;
    }
    
    return true;
  }

  /**
   * Add a key to the allowed list
   */
  addAllowedKey(key: string): void {
    this.allowedKeys.add(key);
  }

  /**
   * Remove a key from the allowed list
   */
  removeAllowedKey(key: string): void {
    this.allowedKeys.delete(key);
  }
}