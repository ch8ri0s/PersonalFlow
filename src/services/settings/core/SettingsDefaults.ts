import { SettingsData, AnalyticsSettings } from './SettingsTypes';

/**
 * Default analytics settings
 */
export const DEFAULT_ANALYTICS_SETTINGS: AnalyticsSettings = {
  enabled: false,
  shareErrorData: false,
  shareUsageData: false,
  posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
  posthogHost: 'https://app.posthog.com',
};

/**
 * Get default settings based on environment
 */
export function getDefaultSettings(): SettingsData {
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
    
    // Integration Settings
    gmailConnected: false,
    gmailEmail: undefined,
    
    // Analytics Settings
    analyticsSettings: { ...DEFAULT_ANALYTICS_SETTINGS },
    analyticsEnabled: false, // Backward compatibility
    analyticsUserId: undefined,
    
    // UI Settings
    aiAssistantPanelWidth: undefined,
    defaultView: undefined,
  };
}

/**
 * Settings value constraints
 */
export const SETTINGS_CONSTRAINTS = {
  contactsPerPage: {
    values: [5, 10, 20, 50, 100] as const,
    default: 20,
  },
  companiesPerPage: {
    values: [5, 10, 20, 50, 100] as const,
    default: 20,
  },
  language: {
    values: ['en', 'fr'] as const,
    default: 'en',
  },
  theme: {
    values: ['light', 'dark', 'system'] as const,
    default: 'system',
  },
  aiModel: {
    values: ['embedded', 'openai'] as const,
    default: 'embedded',
  },
  aiAssistantPanelWidth: {
    min: 200,
    max: 800,
    default: 400,
  },
};

/**
 * Settings that should be migrated from old keys
 */
export const MIGRATION_MAP: Record<string, string> = {
  // Old key -> New key
  'analyticsEnabled': 'analyticsSettings.enabled',
  'posthogApiKey': 'analyticsSettings.posthogApiKey',
  'posthogHost': 'analyticsSettings.posthogHost',
  'aiEnabled': 'aiModel', // If aiEnabled was false, set aiModel to 'embedded'
  'colorScheme': 'theme',
};

/**
 * Settings that require special handling during migration
 */
export const SPECIAL_MIGRATIONS = {
  analyticsSettings: (oldSettings: any): AnalyticsSettings => {
    return {
      enabled: Boolean(oldSettings.analyticsEnabled || oldSettings.debugTraces),
      shareErrorData: Boolean(oldSettings.analyticsEnabled || oldSettings.debugTraces),
      shareUsageData: Boolean(oldSettings.analyticsEnabled || oldSettings.debugTraces),
      posthogApiKey: oldSettings.posthogApiKey || DEFAULT_ANALYTICS_SETTINGS.posthogApiKey,
      posthogHost: oldSettings.posthogHost || DEFAULT_ANALYTICS_SETTINGS.posthogHost,
    };
  },
  
  aiModel: (oldSettings: any): string => {
    if (oldSettings.aiEnabled === false) {
      return 'embedded';
    }
    return oldSettings.aiModel || 'embedded';
  },
};