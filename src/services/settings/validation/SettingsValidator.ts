import {
  SettingsData,
  ValidationResult,
  ValidationError,
  ValidationWarning,
  SettingKey,
  LEGACY_KEYS,
} from '../core/SettingsTypes';
import { SETTINGS_CONSTRAINTS } from '../core/SettingsDefaults';
import { logger } from '../../../utils/logger';

/**
 * Validates settings data
 */
export class SettingsValidator {
  private allowedKeys: Set<string>;
  private requiredKeys: Set<string>;

  constructor() {
    // Build allowed keys from enum and legacy keys
    this.allowedKeys = new Set([...Object.values(SettingKey), ...LEGACY_KEYS]);

    // Define required keys
    this.requiredKeys = new Set([
      SettingKey.LANGUAGE,
      SettingKey.THEME,
      SettingKey.CONTACTS_PER_PAGE,
      SettingKey.COMPANIES_PER_PAGE,
    ]);
  }

  /**
   * Validate settings data
   */
  validate(settings: Partial<SettingsData>): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Handle null/undefined settings
    if (!settings || typeof settings !== 'object') {
      errors.push({
        key: '_root',
        message: 'Settings must be a valid object',
        value: settings,
      });
      return {
        valid: false,
        errors,
        warnings,
      };
    }

    // Check for unknown keys
    for (const key of Object.keys(settings)) {
      if (!this.allowedKeys.has(key)) {
        warnings.push({
          key,
          message: `Unknown setting key: ${key}`,
          suggestion: 'This key will be ignored',
        });
      }
    }

    // Validate specific fields
    this.validateLanguage(settings.language, errors);
    this.validateTheme(settings.theme, errors);
    this.validatePagination(
      settings.contactsPerPage,
      'contactsPerPage',
      errors
    );
    this.validatePagination(
      settings.companiesPerPage,
      'companiesPerPage',
      errors
    );
    this.validateAIModel(settings.aiModel, errors);
    this.validateAPIKeys(settings, errors, warnings);
    this.validateAnalyticsSettings(settings.analyticsSettings, errors);

    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }

  /**
   * Validate a single setting value
   */
  validateSingle(key: string, value: any): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    if (!this.allowedKeys.has(key)) {
      warnings.push({
        key,
        message: `Unknown setting key: ${key}`,
      });
    }

    // Validate based on key
    switch (key) {
      case SettingKey.LANGUAGE:
        this.validateLanguage(value, errors);
        break;
      case SettingKey.THEME:
        this.validateTheme(value, errors);
        break;
      case SettingKey.CONTACTS_PER_PAGE:
      case SettingKey.COMPANIES_PER_PAGE:
        this.validatePagination(value, key, errors);
        break;
      case SettingKey.AI_MODEL:
        this.validateAIModel(value, errors);
        break;
      case SettingKey.OPENAI_API_KEY:
        this.validateAPIKey(value, key, errors);
        break;
    }

    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }

  private validateLanguage(value: any, errors: ValidationError[]): void {
    if (value === undefined) return;

    const allowed = SETTINGS_CONSTRAINTS.language.values;
    if (!allowed.includes(value)) {
      errors.push({
        key: 'language',
        message: `Invalid language: ${value}. Must be one of: ${allowed.join(', ')}`,
        value,
      });
    }
  }

  private validateTheme(value: any, errors: ValidationError[]): void {
    if (value === undefined) return;

    const allowed = SETTINGS_CONSTRAINTS.theme.values;
    if (!allowed.includes(value)) {
      errors.push({
        key: 'theme',
        message: `Invalid theme: ${value}. Must be one of: ${allowed.join(', ')}`,
        value,
      });
    }
  }

  private validatePagination(
    value: any,
    key: string,
    errors: ValidationError[]
  ): void {
    if (value === undefined) return;

    const constraint =
      key === 'contactsPerPage'
        ? SETTINGS_CONSTRAINTS.contactsPerPage
        : SETTINGS_CONSTRAINTS.companiesPerPage;

    if (!constraint.values.includes(value)) {
      errors.push({
        key,
        message: `Invalid ${key}: ${value}. Must be one of: ${constraint.values.join(', ')}`,
        value,
      });
    }
  }

  private validateAIModel(value: any, errors: ValidationError[]): void {
    if (value === undefined) return;

    const allowed = SETTINGS_CONSTRAINTS.aiModel.values;
    if (!allowed.includes(value)) {
      errors.push({
        key: 'aiModel',
        message: `Invalid AI model: ${value}. Must be one of: ${allowed.join(', ')}`,
        value,
      });
    }
  }

  private validateAPIKey(
    value: any,
    key: string,
    errors: ValidationError[]
  ): void {
    if (value === undefined || value === null) return;

    if (typeof value !== 'string') {
      errors.push({
        key,
        message: `API key must be a string`,
        value,
      });
      return;
    }

    // Basic API key format validation
    if (value.length < 20) {
      errors.push({
        key,
        message: `API key appears to be too short`,
        value: '***' + value.slice(-4), // Only show last 4 chars
      });
    }

    // Check for common placeholder values
    if (
      value === 'your-api-key-here' ||
      value === 'sk-...' ||
      value === 'xxx'
    ) {
      errors.push({
        key,
        message: `API key appears to be a placeholder`,
        value: '***',
      });
    }
  }

  private validateAPIKeys(
    settings: Partial<SettingsData>,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Validate OpenAI API key if OpenAI model is selected
    if (settings.aiModel === 'openai' && !settings.openaiApiKey) {
      warnings.push({
        key: 'openaiApiKey',
        message: 'OpenAI model selected but no API key provided',
        suggestion: 'Add an OpenAI API key to use OpenAI models',
      });
    }

    // Validate individual API keys
    if (settings.openaiApiKey) {
      this.validateAPIKey(settings.openaiApiKey, 'openaiApiKey', errors);
    }
  }

  private validateAnalyticsSettings(
    value: any,
    errors: ValidationError[]
  ): void {
    if (!value) return;

    if (typeof value !== 'object') {
      errors.push({
        key: 'analyticsSettings',
        message: 'Analytics settings must be an object',
        value,
      });
      return;
    }

    // Validate boolean fields
    const booleanFields = ['enabled', 'shareErrorData', 'shareUsageData'];
    for (const field of booleanFields) {
      if (value[field] !== undefined && typeof value[field] !== 'boolean') {
        errors.push({
          key: `analyticsSettings.${field}`,
          message: `${field} must be a boolean`,
          value: value[field],
        });
      }
    }
  }

  /**
   * Check if a value is valid for storage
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

    // Allow plain objects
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
   * Add a custom validation rule
   */
  addRule(
    key: string,
    validator: (value: any) => ValidationError | null
  ): void {
    // This could be extended to support custom validation rules
    logger.info(`Custom validation rule added for key: ${key}`);
  }
}
