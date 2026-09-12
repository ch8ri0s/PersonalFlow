// SPDX-License-Identifier: EUPL-1.2
/**
 * App Settings sub-service.
 *
 * Owns the six setting CRUD/query methods extracted from the monolithic
 * `SettingsService` in Phase 2.6a:
 *   - getSetting
 *   - setSetting
 *   - getSettingsByCategory
 *   - getAllSettings
 *   - updateSettings (uses TransactionManager when available)
 *   - deleteSetting
 *
 * Also owns the seed-defaults pipeline (`initializeDefaultSettings` +
 * the three `default*Settings` getters) which the facade kicks off via
 * its own `initializeService()`.
 *
 * Behavior, logging, error wrapping, and method signatures are preserved
 * verbatim — this is a structural move only. `entityService` and
 * `transactionManager` stay as `any` until Phase 3.1.
 */

import { BaseService } from '../../../BaseService';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { logger } from '../../../../utils/logger';
import {
  safeExecute,
  unwrapResult,
} from '../../../../utils/modernErrorHandling';
import { extractEntities } from '../helpers/extractEntities';
import { MCP_CONSENT_DEFAULT_SETTINGS } from './mcpConsentDefaults';
import type {
  AppSettingsServiceServices,
  SettingEntity,
  SettingOptions,
} from './AppSettingsService.types';

export class AppSettingsService extends BaseService {
  private readonly entityService: any;
  private readonly transactionManager?: any;

  constructor(db: IDatabaseAccess, services: AppSettingsServiceServices) {
    super('AppSettingsService', db as any);
    this.entityService = services.entityService;
    this.transactionManager = services.transactionManager;
  }

  protected async initializeService(): Promise<void> {
    await this.initializeDefaultSettings();
  }

  /**
   * Get a setting value by key
   */
  async getSetting(
    key: string,
    userId?: string
  ): Promise<ServiceResult<unknown>> {
    return safeExecute(
      async () => {
        // Build properties filter - only include user_id if provided
        const properties: Record<string, any> = { key };
        if (userId) {
          properties.user_id = userId;
        }

        const searchResult = await this.entityService.queryEntities({
          type: 'Setting',
          properties,
          limit: 1,
        });

        unwrapResult(searchResult);
        const entities = extractEntities(searchResult);
        if (entities.length > 0) {
          const setting = entities[0] as SettingEntity;
          return setting.properties.value;
        }

        // Try to get global setting if user setting not found
        if (userId) {
          const globalSearchResult = await this.entityService.queryEntities({
            type: 'Setting',
            properties: { key },
            limit: 1,
          });

          unwrapResult(globalSearchResult);
          const globalEntities = extractEntities(globalSearchResult);
          if (globalEntities.length > 0) {
            const setting = globalEntities[0] as SettingEntity;
            return setting.properties.value;
          }
        }

        return null;
      },
      {
        service: this.serviceName,
        operation: 'getSetting',
      }
    );
  }

  /**
   * Set a setting value
   */
  async setSetting(
    options: SettingOptions
  ): Promise<ServiceResult<SettingEntity>> {
    return safeExecute(
      async () => {
        const {
          key,
          value,
          category,
          description,
          user_id,
          is_sensitive = false,
        } = options;

        // Check if setting already exists
        // IMPORTANT: For global settings (no user_id), we need to filter properly
        const searchProperties: Record<string, any> = { key };
        if (user_id !== undefined) {
          searchProperties.user_id = user_id;
        }

        const existingResult = await this.entityService.queryEntities(
          {
            type: 'Setting',
            properties: searchProperties,
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'setSetting',
          }
        );
        unwrapResult(existingResult);

        // Extract entities from EntityQueryResult structure
        const entities =
          existingResult.data?.entities || existingResult.data || [];

        if (entities.length > 0) {
          // Update existing setting
          const existing = entities[0];

          // Defensive check: detect corrupted properties (numeric keys from string spread)
          // Valid Setting properties should have semantic keys like 'key', 'value', etc.
          // Corrupted data has sequential numeric keys like '0', '1', '2', etc.
          const propertyKeys = Object.keys(existing.properties || {});
          const hasNumericKeys =
            propertyKeys.length > 10 &&
            propertyKeys.slice(0, 5).every((k) => /^\d+$/.test(k));

          if (hasNumericKeys) {
            logger.warn(
              `Detected corrupted Setting entity, recreating: ${key}`,
              {
                entityId: existing.id,
                propertyKeysCount: propertyKeys.length,
              }
            );
            // Delete corrupted entity and create fresh
            const deleteResult = await this.entityService.deleteEntity(
              existing.id,
              user_id
            );
            unwrapResult(deleteResult);
            const createResult = await this.entityService.createEntity({
              type: 'Setting',
              name: key,
              data: {
                key,
                value,
                category: category || 'general',
                description,
                user_id,
                is_sensitive,
                created_at: new Date().toISOString(),
                last_modified: new Date().toISOString(),
              },
              userId: user_id,
            });
            return unwrapResult(createResult) as SettingEntity;
          }

          const updateResult = await this.entityService.updateEntity({
            id: existing.id,
            data: {
              ...existing.properties,
              value,
              description,
              last_modified: new Date().toISOString(),
            },
            userId: user_id,
          });

          return unwrapResult(updateResult) as SettingEntity;
        } else {
          // Create new setting
          const createResult = await this.entityService.createEntity({
            type: 'Setting',
            name: `Setting: ${key}`,
            data: {
              key,
              value,
              category: category || 'general',
              description,
              user_id,
              is_sensitive,
              created_at: new Date().toISOString(),
              last_modified: new Date().toISOString(),
            },
            userId: user_id,
          });

          return unwrapResult(createResult) as SettingEntity;
        }
      },
      { context: 'SettingsService.setSetting' }
    );
  }

  /**
   * Get all settings for a category
   */
  async getSettingsByCategory(
    category: string,
    userId?: string
  ): Promise<ServiceResult<SettingEntity[]>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Setting',
            properties: { category, user_id: userId },
          },
          {
            service: this.serviceName,
            operation: 'getSettingsByCategory',
          }
        );

        return extractEntities(searchResult) as SettingEntity[];
      },
      { context: 'SettingsService.getSettingsByCategory' }
    );
  }

  /**
   * Get all settings as a key-value map
   * Filters out internal OAuth state keys
   */
  async getAllSettings(
    userId?: string
  ): Promise<ServiceResult<Record<string, any>>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Setting',
            properties: userId ? { user_id: userId } : {},
          },
          {
            service: this.serviceName,
            operation: 'getAllSettings',
          }
        );

        const settings: Record<string, any> = {};

        // Use extractEntities helper to properly handle EntityQueryResult structure
        const entities = extractEntities(searchResult);
        for (const entity of entities) {
          const setting = entity as SettingEntity;
          const key = setting.properties?.key;

          // Skip settings without a key
          if (!key) {
            continue;
          }

          // Filter out internal OAuth state keys - these should never be exposed to the UI
          if (key.startsWith('oauth_state_')) {
            continue;
          }

          settings[key] = setting.properties.value;
        }

        return settings;
      },
      {
        service: 'SettingsService',
        operation: 'getAllSettings',
      }
    );
  }

  /**
   * Update multiple settings at once (bulk update)
   * Uses Unit of Work pattern for atomicity if TransactionManager is available
   */
  async updateSettings(
    settings: Record<string, any>,
    userId?: string
  ): Promise<ServiceResult<Record<string, any>>> {
    return safeExecute(
      async () => {
        const results: Record<string, any> = {};

        // If TransactionManager is available, use it for atomic updates
        if (this.transactionManager) {
          return await this.transactionManager.executeWithRetry(async () => {
            // All updates happen within a single transaction
            for (const [key, value] of Object.entries(settings)) {
              const result = await this.setSetting({
                key,
                value,
                user_id: userId,
              });

              if (result.success) {
                results[key] = value;
              } else {
                // Transaction will automatically rollback on error
                throw new Error(
                  `Failed to update setting ${key}: ${result.error}`
                );
              }
            }
            return results;
          });
        }

        // Fallback: Update each setting individually (non-atomic, for backward compatibility)
        for (const [key, value] of Object.entries(settings)) {
          const result = await this.setSetting({
            key,
            value,
            user_id: userId,
          });

          if (result.success) {
            results[key] = value;
          } else {
            throw new Error(`Failed to update setting ${key}: ${result.error}`);
          }
        }

        return results;
      },
      {
        service: this.serviceName,
        operation: 'updateSettings',
      }
    );
  }

  /**
   * Delete a setting
   */
  async deleteSetting(
    key: string,
    userId?: string
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Setting',
            properties: { key, user_id: userId },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'operation',
          }
        );

        const deleteEntities = extractEntities(searchResult);
        if (searchResult.success && deleteEntities.length > 0) {
          await this.entityService.deleteEntity(deleteEntities[0].id, userId);
        }
      },
      {
        service: this.serviceName,
        operation: 'deleteSetting',
      }
    );
  }

  // Private helper methods

  private get defaultSettingsConfig() {
    return [
      ...this.defaultUiSettings,
      ...this.defaultPrivacySettings,
      {
        key: 'contacts.auto_deduplicate',
        value: true,
        category: 'contacts',
        description: 'Automatically detect and merge duplicate contacts',
        is_user_configurable: true,
      },
      {
        key: 'contacts.auto_extract_companies',
        value: true,
        category: 'contacts',
        description: 'Automatically extract company information from contacts',
        is_user_configurable: true,
      },
      {
        key: 'ai.enable_intelligence_features',
        value: true,
        category: 'ai',
        description: 'Enable AI-powered intelligence features',
        is_user_configurable: true,
      },
      {
        key: 'ai.model',
        value: 'embedded',
        category: 'ai',
        description: 'AI model to use (embedded or openai)',
        is_user_configurable: true,
      },
      {
        key: 'ai.mode',
        value: 'local',
        category: 'ai',
        description:
          'User-selected AI mode: local (in-app SLM), cloud (Anthropic/OpenAI/Mistral), or ollama. Embeddings, entity extraction, and duplicate detection always run locally regardless of this setting.',
        is_user_configurable: true,
      },
      {
        key: 'ai.cloudProvider',
        value: 'anthropic',
        category: 'ai',
        description:
          'Active cloud LLM provider when ai.mode=cloud (anthropic, openai, or mistral). Exactly one provider is active at a time.',
        is_user_configurable: true,
      },
      {
        key: 'ai.modeBannerDismissed',
        value: false,
        category: 'ai',
        description:
          'One-time dismissal flag for the AI mode migration banner shown to users with saved cloud keys.',
        is_user_configurable: true,
      },
      {
        key: 'sync.auto_backup',
        value: true,
        category: 'sync',
        description: 'Enable automatic data backup',
        is_user_configurable: true,
      },
      {
        key: 'macContacts.writeBackEnabled',
        value: false,
        category: 'integrations',
        description:
          'Enable write-back of changes to Mac Contacts (requires user consent)',
        is_user_configurable: true,
      },
      {
        key: 'macContacts.conflictResolutionPolicy',
        value: 'always_ask',
        category: 'integrations',
        description:
          'Conflict resolution policy for Mac Contacts sync (always_ask, prefer_local, prefer_remote)',
        is_user_configurable: true,
      },
      {
        key: 'macContacts.syncIntervalMinutes',
        value: 30,
        category: 'integrations',
        description: 'Interval in minutes between Mac Contacts sync checks',
        is_user_configurable: true,
      },
      {
        key: 'macContacts.connected',
        value: false,
        category: 'integrations',
        description:
          'Whether user has previously connected Apple Contacts (for auto-reconnect)',
        is_user_configurable: false,
      },
      ...MCP_CONSENT_DEFAULT_SETTINGS,
      {
        key: 'app.autoUpdate',
        value: true,
        category: 'ui',
        description: 'Enable automatic update downloads',
        is_user_configurable: true,
      },
    ];
  }

  private get defaultUiSettings() {
    return [
      {
        key: 'app.theme',
        value: 'light',
        category: 'ui',
        description: 'Application theme (light/dark)',
        is_user_configurable: true,
      },
      {
        key: 'app.language',
        value: 'en',
        category: 'ui',
        description: 'Application language',
        is_user_configurable: true,
      },
      {
        key: 'app.contactsPerPage',
        value: 20,
        category: 'ui',
        description: 'Number of contacts per page',
        is_user_configurable: true,
      },
      {
        key: 'app.companiesPerPage',
        value: 20,
        category: 'ui',
        description: 'Number of companies per page',
        is_user_configurable: true,
      },
      {
        key: 'app.displayDensity',
        value: 'comfortable',
        category: 'ui',
        description: 'Display density (comfortable/compact)',
        is_user_configurable: true,
      },
      {
        key: 'app.showColumnStats',
        value: true,
        category: 'ui',
        description: 'Show column statistics in tables',
        is_user_configurable: true,
      },
    ];
  }

  private get defaultPrivacySettings() {
    return [
      {
        key: 'privacy.analytics_enabled',
        value: false,
        category: 'privacy',
        description: 'Enable analytics tracking',
        is_user_configurable: true,
        is_sensitive: true,
      },
      {
        key: 'privacy.crash_reporting_enabled',
        // Off by default like every other outbound path (Story 6-10). No crash
        // reporter is wired up today; if one is added it must stay opt-in.
        value: false,
        category: 'privacy',
        description: 'Enable crash reporting',
        is_user_configurable: true,
        is_sensitive: true,
      },
      {
        key: 'privacy.debugTraces',
        value: false,
        category: 'privacy',
        description: 'Enable debug traces',
        is_user_configurable: true,
        is_sensitive: true,
      },
      {
        key: 'privacy.opikEnabled',
        value: false,
        category: 'privacy',
        description: 'Enable Opik tracing',
        is_user_configurable: true,
        is_sensitive: true,
      },
    ];
  }

  private async initializeDefaultSettings(): Promise<void> {
    for (const defaultSetting of this.defaultSettingsConfig) {
      const existsResult = await this.getSetting(defaultSetting.key);

      if (existsResult.data === null) {
        await this.setSetting({
          key: defaultSetting.key,
          value: defaultSetting.value,
          category: defaultSetting.category,
          description: defaultSetting.description,
          is_sensitive:
            'is_sensitive' in defaultSetting
              ? (defaultSetting as { is_sensitive: boolean }).is_sensitive
              : undefined,
        });
      }
    }
  }
}
