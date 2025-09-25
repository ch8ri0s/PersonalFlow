import { ipcMain } from 'electron';
import type {
  SettingsService,
  SettingOptions,
  PreferenceOptions,
  ConsentOptions,
} from '../../../services/kg/SettingsService';
import { logger } from '../../../utils/logger';

/**
 * Register all settings-related IPC handlers
 * Unified handler for all settings, preferences, and consent operations
 */
export function registerSettingsHandlers(settingsService: SettingsService) {
  logger.info('Registering settings IPC handlers...');

  /**
   * Get a setting value by key (or all settings if no key provided)
   */
  ipcMain.handle(
    'settings:get',
    async (event, key?: string, userId?: string) => {
      try {
        logger.debug('IPC settings:get called', { key, userId });

        // If no key provided, return all settings (UI compatibility)
        if (!key) {
          const result = await settingsService.getAllSettings(userId);

          if (result.success && result.data) {
            // Transform KG settings to UI format
            const uiSettings: Record<string, any> = {};
            result.data.forEach((setting: any) => {
              uiSettings[setting.key] = setting.value;
            });

            return {
              success: true,
              data: uiSettings,
              error: null,
            };
          }

          return result;
        }

        // If key is provided, get specific setting
        const result = await settingsService.getSetting(key, userId);

        if (result.success) {
          logger.debug('Setting retrieved', {
            key,
            hasValue: result.data !== null,
          });
        } else {
          logger.error('Failed to get setting', { error: result.error, key });
        }

        return result;
      } catch (error) {
        logger.error('Error in settings:get handler', {
          error: (error as Error).message,
          key,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Set a setting value
   */
  ipcMain.handle('settings:set', async (event, options: SettingOptions) => {
    try {
      logger.debug('IPC settings:set called', {
        key: options.key,
        category: options.category,
        userId: options.user_id,
        isSensitive: options.is_sensitive,
      });

      const result = await settingsService.setSetting(options);

      if (result.success) {
        logger.debug('Setting saved', { key: options.key });
      } else {
        logger.error('Failed to set setting', {
          error: result.error,
          key: options.key,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in settings:set handler', {
        error: (error as Error).message,
        key: options.key,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Get settings by category
   */
  ipcMain.handle(
    'settings:getByCategory',
    async (event, category: string, userId?: string) => {
      try {
        logger.debug('IPC settings:getByCategory called', { category, userId });

        const result = await settingsService.getSettingsByCategory(
          category,
          userId
        );

        if (result.success) {
          logger.debug('Settings retrieved by category', {
            category,
            count: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to get settings by category', {
            error: result.error,
            category,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in settings:getByCategory handler', {
          error: (error as Error).message,
          category,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get all settings
   */
  ipcMain.handle('settings:getAll', async (event, userId?: string) => {
    try {
      logger.debug('IPC settings:getAll called', { userId });

      const result = await settingsService.getAllSettings(userId);

      if (result.success) {
        logger.debug('All settings retrieved', {
          count: Object.keys(result.data || {}).length,
        });
      } else {
        logger.error('Failed to get all settings', { error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error in settings:getAll handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Delete a setting
   */
  ipcMain.handle(
    'settings:delete',
    async (event, key: string, userId?: string) => {
      try {
        logger.debug('IPC settings:delete called', { key, userId });

        const result = await settingsService.deleteSetting(key, userId);

        if (result.success) {
          logger.debug('Setting deleted', { key });
        } else {
          logger.error('Failed to delete setting', {
            error: result.error,
            key,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in settings:delete handler', {
          error: (error as Error).message,
          key,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  // Preferences handlers

  /**
   * Set user preferences
   */
  ipcMain.handle(
    'settings:setPreferences',
    async (event, options: PreferenceOptions) => {
      try {
        logger.debug('IPC settings:setPreferences called', {
          category: options.category,
          userId: options.user_id,
          preferencesCount: Object.keys(options.preferences).length,
        });

        const result = await settingsService.setPreferences(options);

        if (result.success) {
          logger.debug('Preferences saved', { category: options.category });
        } else {
          logger.error('Failed to set preferences', {
            error: result.error,
            category: options.category,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in settings:setPreferences handler', {
          error: (error as Error).message,
          category: options.category,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get user preferences by category
   */
  ipcMain.handle(
    'settings:getPreferences',
    async (event, category: string, userId: string) => {
      try {
        logger.debug('IPC settings:getPreferences called', {
          category,
          userId,
        });

        const result = await settingsService.getPreferences(category, userId);

        if (result.success) {
          logger.debug('Preferences retrieved', {
            category,
            preferencesCount: Object.keys(result.data || {}).length,
          });
        } else {
          logger.error('Failed to get preferences', {
            error: result.error,
            category,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in settings:getPreferences handler', {
          error: (error as Error).message,
          category,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get all user preferences
   */
  ipcMain.handle(
    'settings:getAllPreferences',
    async (event, userId: string) => {
      try {
        logger.debug('IPC settings:getAllPreferences called', { userId });

        const result = await settingsService.getAllPreferences(userId);

        if (result.success) {
          logger.debug('All preferences retrieved', {
            categoriesCount: Object.keys(result.data || {}).length,
          });
        } else {
          logger.error('Failed to get all preferences', {
            error: result.error,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in settings:getAllPreferences handler', {
          error: (error as Error).message,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  // Consent management handlers

  /**
   * Record user consent
   */
  ipcMain.handle(
    'settings:recordConsent',
    async (event, options: ConsentOptions) => {
      try {
        logger.debug('IPC settings:recordConsent called', {
          consentType: options.consent_type,
          granted: options.granted,
          userId: options.user_id,
        });

        const result = await settingsService.recordConsent(options);

        if (result.success) {
          logger.debug('Consent recorded', {
            consentType: options.consent_type,
            granted: options.granted,
          });
        } else {
          logger.error('Failed to record consent', {
            error: result.error,
            consentType: options.consent_type,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in settings:recordConsent handler', {
          error: (error as Error).message,
          consentType: options.consent_type,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Check if user has given consent
   */
  ipcMain.handle(
    'settings:hasConsent',
    async (event, consentType: string, userId: string) => {
      try {
        logger.debug('IPC settings:hasConsent called', { consentType, userId });

        const result = await settingsService.hasConsent(consentType, userId);

        logger.debug('Consent check completed', {
          consentType,
          hasConsent: result.data,
        });

        return result;
      } catch (error) {
        logger.error('Error in settings:hasConsent handler', {
          error: (error as Error).message,
          consentType,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: false,
        };
      }
    }
  );

  /**
   * Get all user consent records
   */
  ipcMain.handle('settings:getUserConsents', async (event, userId: string) => {
    try {
      logger.debug('IPC settings:getUserConsents called', { userId });

      const result = await settingsService.getUserConsents(userId);

      if (result.success) {
        logger.debug('User consents retrieved', {
          consentsCount: result.data?.length || 0,
        });
      } else {
        logger.error('Failed to get user consents', { error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error in settings:getUserConsents handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Revoke user consent
   */
  ipcMain.handle(
    'settings:revokeConsent',
    async (event, consentType: string, userId: string) => {
      try {
        logger.debug('IPC settings:revokeConsent called', {
          consentType,
          userId,
        });

        const result = await settingsService.revokeConsent(consentType, userId);

        if (result.success) {
          logger.debug('Consent revoked', { consentType });
        } else {
          logger.error('Failed to revoke consent', {
            error: result.error,
            consentType,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in settings:revokeConsent handler', {
          error: (error as Error).message,
          consentType,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  // Data export/import for GDPR compliance

  /**
   * Export all user data
   */
  ipcMain.handle('settings:exportUserData', async (event, userId: string) => {
    try {
      logger.debug('IPC settings:exportUserData called', { userId });

      const result = await settingsService.exportUserData(userId);

      if (result.success) {
        logger.debug('User data exported', {
          settingsCount: Object.keys(result.data?.settings || {}).length,
          preferencesCount: Object.keys(result.data?.preferences || {}).length,
          consentsCount: result.data?.consents?.length || 0,
        });
      } else {
        logger.error('Failed to export user data', { error: result.error });
      }

      return result;
    } catch (error) {
      logger.error('Error in settings:exportUserData handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Delete all user data (GDPR right to be forgotten)
   */
  ipcMain.handle('settings:deleteUserData', async (event, userId: string) => {
    try {
      logger.debug('IPC settings:deleteUserData called', { userId });

      const result = await settingsService.deleteUserData(userId);

      if (result.success) {
        logger.debug('User data deleted', { userId });
      } else {
        logger.error('Failed to delete user data', {
          error: result.error,
          userId,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in settings:deleteUserData handler', {
        error: (error as Error).message,
        userId,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  // Bulk operations for settings management

  /**
   * Import settings from backup
   */
  ipcMain.handle(
    'settings:importSettings',
    async (event, settingsData: Record<string, any>, userId?: string) => {
      try {
        logger.debug('IPC settings:importSettings called', {
          settingsCount: Object.keys(settingsData).length,
          userId,
        });

        const results: Array<{
          key: string;
          success: boolean;
          error?: string;
        }> = [];
        let successCount = 0;
        let errorCount = 0;

        for (const [key, value] of Object.entries(settingsData)) {
          try {
            const result = await settingsService.setSetting({
              key,
              value: value.value || value,
              category: value.category || 'imported',
              description: value.description,
              user_id: userId,
              is_sensitive: value.is_sensitive || false,
            });

            if (result.success) {
              successCount++;
            } else {
              errorCount++;
            }

            results.push({ key, success: result.success, error: result.error });
          } catch (error) {
            errorCount++;
            results.push({
              key,
              success: false,
              error: (error as Error).message,
            });
          }
        }

        logger.debug('Settings import completed', {
          total: Object.keys(settingsData).length,
          successful: successCount,
          errors: errorCount,
        });

        return {
          success: true,
          data: {
            total: Object.keys(settingsData).length,
            successful: successCount,
            errors: errorCount,
            results,
          },
          error: null,
        };
      } catch (error) {
        logger.error('Error in settings:importSettings handler', {
          error: (error as Error).message,
          settingsCount: Object.keys(settingsData).length,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Reset settings to defaults
   */
  ipcMain.handle(
    'settings:resetToDefaults',
    async (event, category?: string, userId?: string) => {
      try {
        logger.debug('IPC settings:resetToDefaults called', {
          category,
          userId,
        });

        // Get current settings to identify what to reset
        const currentSettings = category
          ? await settingsService.getSettingsByCategory(category, userId)
          : await settingsService.getAllSettings(userId);

        if (!currentSettings.success) {
          return currentSettings;
        }

        // Delete current settings (the service will recreate defaults on next access)
        let resetCount = 0;
        if (Array.isArray(currentSettings.data)) {
          // Category-specific settings
          for (const setting of currentSettings.data) {
            await settingsService.deleteSetting(setting.properties.key, userId);
            resetCount++;
          }
        } else {
          // All settings
          for (const key of Object.keys(currentSettings.data || {})) {
            await settingsService.deleteSetting(key, userId);
            resetCount++;
          }
        }

        logger.debug('Settings reset completed', { resetCount, category });

        return {
          success: true,
          data: { reset_count: resetCount },
          error: null,
        };
      } catch (error) {
        logger.error('Error in settings:resetToDefaults handler', {
          error: (error as Error).message,
          category,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  // ============================================
  // Compatibility Handlers for UI
  // These bridge the gap between UI expectations and KG implementation
  // ============================================

  /**
   * Legacy settings:save handler for UI compatibility
   * Maps to settings:set under the hood
   */
  ipcMain.handle('settings:save', async (event, settings: any) => {
    try {
      logger.debug('IPC settings:save (compatibility) called', {
        keys: Object.keys(settings),
      });

      // Save each setting individually
      const results: any[] = [];
      for (const [key, value] of Object.entries(settings)) {
        const result = await settingsService.setSetting({
          key,
          value,
          category: 'general', // Default category
          user_id: 'default', // Default user
        });
        results.push(result);
      }

      // Return true if all saves succeeded (UI expects boolean)
      const allSuccess = results.every((r: any) => r.success);

      if (allSuccess) {
        logger.debug('All settings saved successfully');
        return true;
      } else {
        logger.error('Some settings failed to save');
        return {
          success: false,
          error: 'Failed to save some settings',
        };
      }
    } catch (error) {
      logger.error('Error in settings:save compatibility handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  });

  /**
   * Settings update handler (alias for save)
   */
  ipcMain.handle('settings:update', async (event, settings: any) => {
    return ipcMain.emit('settings:save', event, settings);
  });

  logger.info('Settings IPC handlers registered successfully');
}
