import { logger } from '../../utils/logger';

export interface AnalyticsSettings {
  enabled: boolean;
  shareErrorData: boolean;
  shareUsageData: boolean;
}

export interface AnalyticsSettingsManagerInterface {
  getAnalyticsSettings(): AnalyticsSettings;
  setAnalyticsSettings(settings: Partial<AnalyticsSettings>): void;
  isAnalyticsEnabled(): boolean;
  shouldShareErrorData(): boolean;
  shouldShareUsageData(): boolean;
  ensureAnalyticsSettings(): void;
  updateDebugTraces(debugTraces: boolean): void;
}

/**
 * Manages analytics-specific settings with proper defaults and validation
 */
export class AnalyticsSettingsManager
  implements AnalyticsSettingsManagerInterface
{
  private analyticsSettings: AnalyticsSettings;
  private debugTraces: boolean;

  constructor(
    analyticsSettings?: Partial<AnalyticsSettings>,
    debugTraces = false
  ) {
    this.debugTraces = debugTraces;
    this.analyticsSettings = this.createDefaultAnalyticsSettings();

    if (analyticsSettings) {
      this.setAnalyticsSettings(analyticsSettings);
    }

    this.ensureAnalyticsSettings();
  }

  private createDefaultAnalyticsSettings(): AnalyticsSettings {
    return {
      enabled: false,
      shareErrorData: false,
      shareUsageData: false,
    };
  }

  /**
   * Get current analytics settings
   */
  getAnalyticsSettings(): AnalyticsSettings {
    return { ...this.analyticsSettings };
  }

  /**
   * Update analytics settings with validation
   */
  setAnalyticsSettings(settings: Partial<AnalyticsSettings>): void {
    const validatedSettings = this.validateAnalyticsSettings(settings);
    this.analyticsSettings = {
      ...this.analyticsSettings,
      ...validatedSettings,
    };

    logger.debug('Analytics settings updated', {
      enabled: this.analyticsSettings.enabled,
      shareErrorData: this.analyticsSettings.shareErrorData,
      shareUsageData: this.analyticsSettings.shareUsageData,
    });
  }

  /**
   * Check if analytics is enabled
   */
  isAnalyticsEnabled(): boolean {
    return this.analyticsSettings.enabled;
  }

  /**
   * Check if error data sharing is enabled
   */
  shouldShareErrorData(): boolean {
    return (
      this.analyticsSettings.enabled && this.analyticsSettings.shareErrorData
    );
  }

  /**
   * Check if usage data sharing is enabled
   */
  shouldShareUsageData(): boolean {
    return (
      this.analyticsSettings.enabled && this.analyticsSettings.shareUsageData
    );
  }

  /**
   * Ensure analytics settings are properly structured with debugTraces mapping
   */
  ensureAnalyticsSettings(): void {
    // Map debugTraces to analytics settings for backward compatibility
    if (this.debugTraces !== undefined) {
      this.analyticsSettings.enabled = this.debugTraces;
      this.analyticsSettings.shareErrorData = this.debugTraces;
      this.analyticsSettings.shareUsageData = this.debugTraces;

      logger.debug('Analytics settings synchronized with debugTraces', {
        debugTraces: this.debugTraces,
        analyticsEnabled: this.analyticsSettings.enabled,
      });
    }
  }

  /**
   * Update debug traces and sync with analytics settings
   */
  updateDebugTraces(debugTraces: boolean): void {
    this.debugTraces = debugTraces;
    this.ensureAnalyticsSettings();
  }

  /**
   * Validate analytics settings before applying
   */
  private validateAnalyticsSettings(
    settings: Partial<AnalyticsSettings>
  ): Partial<AnalyticsSettings> {
    const validated: Partial<AnalyticsSettings> = {};

    if (typeof settings.enabled === 'boolean') {
      validated.enabled = settings.enabled;
    }

    if (typeof settings.shareErrorData === 'boolean') {
      validated.shareErrorData = settings.shareErrorData;
    }

    if (typeof settings.shareUsageData === 'boolean') {
      validated.shareUsageData = settings.shareUsageData;
    }

    return validated;
  }

  /**
   * Get analytics settings for database storage
   */
  getStorageValue(): AnalyticsSettings {
    return this.getAnalyticsSettings();
  }

  /**
   * Load analytics settings from stored value
   */
  loadFromStorageValue(storedValue: any): void {
    if (storedValue && typeof storedValue === 'object') {
      this.setAnalyticsSettings(storedValue);
    }
  }

  /**
   * Create analytics settings from legacy format
   */
  static fromLegacySettings(debugTraces?: boolean): AnalyticsSettingsManager {
    return new AnalyticsSettingsManager(undefined, debugTraces);
  }
}
