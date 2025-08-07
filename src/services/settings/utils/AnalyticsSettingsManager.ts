import { SettingsData } from '../core/SettingsTypes';

/**
 * Manages analytics settings integration and backward compatibility
 */
export class AnalyticsSettingsManager {
  /**
   * Ensure analytics settings are properly structured
   */
  static ensureAnalyticsSettings(settings: SettingsData): SettingsData {
    if (!settings) {
      return settings;
    }

    const updatedSettings = { ...settings };

    // Ensure analyticsSettings exists and is properly structured
    if (!updatedSettings.analyticsSettings || typeof updatedSettings.analyticsSettings !== 'object') {
      updatedSettings.analyticsSettings = {
        enabled: Boolean(updatedSettings.debugTraces || updatedSettings.analyticsEnabled),
        shareErrorData: Boolean(updatedSettings.debugTraces || updatedSettings.analyticsEnabled),
        shareUsageData: Boolean(updatedSettings.debugTraces || updatedSettings.analyticsEnabled),
        posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
        posthogHost: 'https://app.posthog.com',
      };
    }

    // Map debugTraces to analytics settings for BDD compliance
    if (updatedSettings.debugTraces !== undefined) {
      updatedSettings.analyticsSettings.enabled = updatedSettings.debugTraces;
      updatedSettings.analyticsSettings.shareErrorData = updatedSettings.debugTraces;
      updatedSettings.analyticsSettings.shareUsageData = updatedSettings.debugTraces;
      updatedSettings.analyticsEnabled = updatedSettings.debugTraces;
    }

    // Ensure backwards compatibility
    if (updatedSettings.analyticsEnabled === undefined) {
      updatedSettings.analyticsEnabled = updatedSettings.analyticsSettings.enabled;
    }

    return updatedSettings;
  }

  /**
   * Extract analytics configuration from settings
   */
  static extractAnalyticsConfig(settings: SettingsData) {
    return {
      enabled: settings.analyticsSettings?.enabled || settings.analyticsEnabled || false,
      shareErrorData: settings.analyticsSettings?.shareErrorData || settings.debugTraces || false,
      shareUsageData: settings.analyticsSettings?.shareUsageData || settings.debugTraces || false,
      posthogApiKey: settings.analyticsSettings?.posthogApiKey || 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
      posthogHost: settings.analyticsSettings?.posthogHost || 'https://app.posthog.com',
    };
  }

  /**
   * Update analytics settings from debug traces
   */
  static syncDebugTracesToAnalytics(settings: SettingsData, debugTraces: boolean): SettingsData {
    const updatedSettings = { ...settings };
    
    if (!updatedSettings.analyticsSettings) {
      updatedSettings.analyticsSettings = {
        enabled: false,
        shareErrorData: false,
        shareUsageData: false
      };
    }

    updatedSettings.debugTraces = debugTraces;
    updatedSettings.analyticsSettings.enabled = debugTraces;
    updatedSettings.analyticsSettings.shareErrorData = debugTraces;
    updatedSettings.analyticsSettings.shareUsageData = debugTraces;
    updatedSettings.analyticsEnabled = debugTraces;

    return updatedSettings;
  }
}