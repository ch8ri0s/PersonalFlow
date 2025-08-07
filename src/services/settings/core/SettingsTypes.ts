/**
 * Core types and interfaces for the Settings service
 */

/**
 * Main settings data structure matching BDD specification
 */
export interface SettingsData {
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
  
  // Integration Settings
  gmailConnected: boolean;
  gmailEmail?: string;
  
  // Analytics Settings
  analyticsSettings: AnalyticsSettings;
  analyticsEnabled: boolean; // Backward compatibility
  analyticsUserId?: string;
  
  // UI Settings
  aiAssistantPanelWidth?: number;
  defaultView?: string;
  
  // Legacy settings for backward compatibility
  [key: string]: any;
}

/**
 * Analytics-specific settings
 */
export interface AnalyticsSettings {
  enabled: boolean;
  shareErrorData: boolean;
  shareUsageData: boolean;
  posthogApiKey?: string;
  posthogHost?: string;
}

/**
 * Settings entry in database
 */
export interface SettingsEntry {
  key: string;
  value: string;
  encrypted: number;
  created_at?: string;
  updated_at?: string;
}

/**
 * Service result wrapper for consistent error handling
 */
export interface ServiceResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

/**
 * Validation result for settings
 */
export interface ValidationResult {
  valid: boolean;
  errors?: ValidationError[];
  warnings?: ValidationWarning[];
}

/**
 * Validation error details
 */
export interface ValidationError {
  key: string;
  message: string;
  value?: any;
}

/**
 * Validation warning details
 */
export interface ValidationWarning {
  key: string;
  message: string;
  suggestion?: string;
}

/**
 * Settings change event
 */
export interface SettingsChangeEvent {
  key: string;
  oldValue: any;
  newValue: any;
  timestamp: Date;
}

/**
 * Settings metadata
 */
export interface SettingsMetadata {
  version: string;
  lastModified: Date;
  source: 'database' | 'file' | 'default';
}

/**
 * Allowed setting keys enum for type safety
 */
export enum SettingKey {
  // General
  LANGUAGE = 'language',
  THEME = 'theme',
  CONTACTS_PER_PAGE = 'contactsPerPage',
  COMPANIES_PER_PAGE = 'companiesPerPage',
  
  // AI
  AI_MODEL = 'aiModel',
  OPENAI_API_KEY = 'openaiApiKey',
  CUSTOM_PROMPTS = 'customPrompts',
  
  // Privacy
  DEBUG_TRACES = 'debugTraces',
  
  // Integrations
  GMAIL_CONNECTED = 'gmailConnected',
  GMAIL_EMAIL = 'gmailEmail',
  
  // Analytics
  ANALYTICS_SETTINGS = 'analyticsSettings',
  ANALYTICS_ENABLED = 'analyticsEnabled',
  ANALYTICS_USER_ID = 'analyticsUserId',
  
  // UI
  AI_ASSISTANT_PANEL_WIDTH = 'aiAssistantPanelWidth',
  DEFAULT_VIEW = 'defaultView',
}

/**
 * Sensitive keys that require encryption
 */
export const SENSITIVE_KEYS: string[] = [
  SettingKey.OPENAI_API_KEY,
  SettingKey.GMAIL_EMAIL,
  SettingKey.ANALYTICS_USER_ID,
  'mistralApiKey',
  'anthropicApiKey',
  'syncPassword',
  'emailPassword',
  'databasePassword',
  'linkedinApiKey',
  'posthogApiKey',
];

/**
 * Legacy keys for backward compatibility
 */
export const LEGACY_KEYS: string[] = [
  'syncEnabled',
  'syncFrequency',
  'syncLastRun',
  'aiEnabled',
  'notificationsEnabled',
  'reminderNotifications',
  'startMinimized',
  'minimizeToTray',
  'devMode',
  'verboseLogging',
  'syncCredentials',
  'contactTableSort',
  'contactTableCalculations',
  'aiSettings',
  'syncSettings',
  'linkedInSettings',
  'colorScheme',
  'remindersEnabled',
  'reminderAdvanceNotice',
];