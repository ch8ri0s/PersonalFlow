// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines -- Settings service requires comprehensive settings, preferences, and consent management */
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { logger } from '../../utils/logger';
import { safeExecute } from '../../utils/modernErrorHandling';
import type { Entity } from './EntityService.types';
import { extractEntitiesFromResult } from '../../utils/extractEntities';
import fs from 'fs';
import * as path from 'path';
import { DatabaseEncryptionService } from '../database/security/DatabaseEncryptionService';
import { paths } from '../../electron/appSetup';

export interface DatabaseInfo {
  database_path: string;
  file_size_bytes: number;
  last_modified: string;
  mcp_server_path?: string;
}

export interface EncryptionStatus {
  is_encrypted: boolean;
  encryption_method: string | null;
  cipher_version: string | null;
  enabled_date: string | null;
}

export interface SettingOptions {
  key: string;
  value: any;
  category?: string;
  description?: string;
  user_id?: string;
  is_sensitive?: boolean;
  validation_schema?: Record<string, any>;
}

export interface PreferenceOptions {
  category: string;
  preferences: Record<string, any>;
  user_id?: string;
  description?: string;
}

export interface ConsentOptions {
  consent_type: string;
  granted: boolean;
  purpose: string;
  user_id?: string;
  expires_at?: Date;
  metadata?: Record<string, any>;
}

export interface SettingEntity extends Entity {
  properties: {
    key: string;
    value: any;
    category?: string;
    description?: string;
    user_id?: string;
    is_sensitive?: boolean;
    validation_schema?: Record<string, any>;
    default_value?: any;
    is_user_configurable?: boolean;
    requires_restart?: boolean;
    version?: string;
  };
}

export interface PreferenceEntity extends Entity {
  properties: {
    user_id: string;
    category: string;
    preferences: Record<string, any>;
    description?: string;
    last_modified?: Date;
    sync_across_devices?: boolean;
  };
}

export interface ConsentEntity extends Entity {
  properties: {
    user_id?: string;
    consent_type: string;
    granted: boolean;
    purpose: string;
    granted_at?: Date;
    revoked_at?: Date;
    expires_at?: Date;
    metadata?: Record<string, any>;
    legal_basis?: string;
    data_retention_period?: number;
  };
}

export class SettingsService extends BaseService {
  private transactionManager?: any;

  constructor(
    db: IDatabaseAccess,
    private entityService: any, // Will be injected
    transactionManager?: any // Optional for now to maintain backward compatibility
  ) {
    super('SettingsService', db as any);
    this.transactionManager = transactionManager;
  }

  protected async initializeService(): Promise<void> {
    // Initialize default settings
    await this.initializeDefaultSettings();
  }

  /**
   * Helper method to extract entities from EntityQueryResult
   * Handles both EntityQueryResult format and direct array format
   */
  private extractEntities(result: any): any[] {
    return extractEntitiesFromResult(result);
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

        const entities = this.extractEntities(searchResult);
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

          const globalEntities = this.extractEntities(globalSearchResult);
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
            await this.entityService.deleteEntity(existing.id, user_id);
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
            return createResult.data as SettingEntity;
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

          return updateResult.data as SettingEntity;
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

          return createResult.data as SettingEntity;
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

        return this.extractEntities(searchResult) as SettingEntity[];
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
        const entities = this.extractEntities(searchResult);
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

        const deleteEntities = this.extractEntities(searchResult);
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

  /**
   * Parse properties from an entity, handling corrupted data gracefully
   * @private
   */
  private parseEntityProperties(
    properties: unknown,
    category: string,
    user_id: string
  ): Record<string, unknown> {
    if (!properties) {
      return {};
    }

    // If properties is a string, parse it
    if (typeof properties === 'string') {
      try {
        return JSON.parse(properties);
      } catch {
        return {};
      }
    }

    if (typeof properties !== 'object' || Array.isArray(properties)) {
      return {};
    }

    // Check for corrupted indexed-character objects (e.g., {"0":"{","1":"\""})
    const keys = Object.keys(properties);
    const isCorrupted = keys.length > 0 && keys.every((k) => /^\d+$/.test(k));

    if (isCorrupted) {
      logger.warn(
        'Detected corrupted entity properties (numeric keys), returning minimal safe object',
        { category }
      );
      return { category, user_id };
    }

    return properties as Record<string, unknown>;
  }

  /**
   * Extract nested preferences from properties object
   * @private
   */
  private extractNestedPreferences(
    props: Record<string, unknown>
  ): Record<string, unknown> {
    const { preferences } = props;

    if (
      !preferences ||
      typeof preferences !== 'object' ||
      Array.isArray(preferences)
    ) {
      return {};
    }

    return preferences as Record<string, unknown>;
  }

  /**
   * Set user preferences for a category
   */
  async setPreferences(
    options: PreferenceOptions
  ): Promise<ServiceResult<PreferenceEntity>> {
    return safeExecute(
      async () => {
        const { category, preferences, user_id, description } = options;

        if (!user_id) {
          throw new Error('User ID is required for preferences');
        }

        // Check if preferences already exist for this category
        const existingResult = await this.entityService.queryEntities(
          {
            type: 'Preference',
            properties: { category, user_id },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'operation',
          }
        );

        const existingEntities = this.extractEntities(existingResult);

        if (existingEntities.length > 0) {
          return this.updateExistingPreferences(
            existingEntities[0],
            category,
            user_id,
            preferences
          );
        }

        return this.createNewPreferences(
          category,
          user_id,
          preferences,
          description
        );
      },
      {
        service: this.serviceName,
        operation: 'setPreferences',
      }
    );
  }

  /**
   * Update existing preferences entity
   * @private
   */
  private async updateExistingPreferences(
    existing: Entity,
    category: string,
    user_id: string,
    preferences: Record<string, unknown>
  ): Promise<PreferenceEntity> {
    const existingProps = this.parseEntityProperties(
      existing.properties,
      category,
      user_id
    );
    const existingPrefs = this.extractNestedPreferences(existingProps);

    const updateResult = await this.entityService.updateEntity({
      id: existing.id,
      data: {
        category,
        user_id,
        preferences: {
          ...existingPrefs,
          ...preferences,
        },
        last_modified: new Date().toISOString(),
      },
      userId: user_id,
    });

    return updateResult.data as PreferenceEntity;
  }

  /**
   * Create new preferences entity
   * @private
   */
  private async createNewPreferences(
    category: string,
    user_id: string,
    preferences: Record<string, unknown>,
    description?: string
  ): Promise<PreferenceEntity> {
    const createResult = await this.entityService.createEntity({
      type: 'Preference',
      name: `${user_id} preferences: ${category}`,
      data: {
        user_id,
        category,
        preferences,
        description,
        last_modified: new Date().toISOString(),
        sync_across_devices: true,
      },
      userId: user_id,
    });

    return createResult.data as PreferenceEntity;
  }

  /**
   * Get user preferences for a category
   */
  async getPreferences(
    category: string,
    userId: string
  ): Promise<ServiceResult<Record<string, any>>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Preference',
            properties: { category, user_id: userId },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'operation',
          }
        );

        const preferenceEntities = this.extractEntities(searchResult);
        if (searchResult.success && preferenceEntities.length > 0) {
          const preference = preferenceEntities[0] as PreferenceEntity;
          return preference.properties.preferences;
        }

        return {};
      },
      {
        service: this.serviceName,
        operation: 'getPreferences',
      }
    );
  }

  /**
   * Get all user preferences
   */
  async getAllPreferences(
    userId: string
  ): Promise<ServiceResult<Record<string, Record<string, any>>>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Preference',
            properties: { user_id: userId },
          },
          {
            service: this.serviceName,
            operation: 'operation',
          }
        );

        const allPreferences: Record<string, Record<string, any>> = {};

        // Use extractEntities helper to properly handle EntityQueryResult structure
        const entities = this.extractEntities(searchResult);
        for (const entity of entities) {
          const preference = entity as PreferenceEntity;
          allPreferences[preference.properties.category] =
            preference.properties.preferences;
        }

        return allPreferences;
      },
      {
        service: this.serviceName,
        operation: 'getAllPreferences',
      }
    );
  }

  /**
   * Record user consent
   */
  async recordConsent(
    options: ConsentOptions
  ): Promise<ServiceResult<ConsentEntity>> {
    return safeExecute(
      async () => {
        const {
          consent_type,
          granted,
          purpose,
          user_id,
          expires_at,
          metadata,
        } = options;

        // Check if consent already exists
        const existingResult = await this.entityService.queryEntities(
          {
            type: 'Consent',
            properties: { consent_type, user_id },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'recordConsent',
          }
        );

        const now = new Date();
        const consentData = {
          user_id,
          consent_type,
          granted,
          purpose,
          granted_at: granted ? now.toISOString() : undefined,
          revoked_at: !granted ? now.toISOString() : undefined,
          expires_at: expires_at?.toISOString(),
          metadata,
          legal_basis: 'explicit_consent',
          last_updated: now.toISOString(),
        };

        const existingConsentEntities = this.extractEntities(existingResult);
        if (existingConsentEntities.length > 0) {
          // Update existing consent
          const existing = existingConsentEntities[0];
          const updateResult = await this.entityService.updateEntity({
            id: existing.id,
            data: consentData,
            userId: user_id,
          });

          return updateResult.data as ConsentEntity;
        } else {
          // Create new consent record
          const createResult = await this.entityService.createEntity({
            type: 'Consent',
            name: `${user_id} consent: ${consent_type}`,
            data: consentData,
            userId: user_id,
          });

          return createResult.data as ConsentEntity;
        }
      },
      {
        service: this.serviceName,
        operation: 'recordConsent',
      }
    );
  }

  /**
   * Check if user has granted specific consent
   */
  async hasConsent(
    consentType: string,
    userId: string
  ): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Consent',
            properties: { consent_type: consentType, user_id: userId },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'hasConsent',
          }
        );

        const entities = this.extractEntities(searchResult);
        if (entities.length > 0) {
          const consent = entities[0] as ConsentEntity;
          const now = new Date();

          // Check if consent is granted and not expired
          return (
            consent.properties.granted &&
            (!consent.properties.expires_at ||
              new Date(consent.properties.expires_at) > now)
          );
        }

        return false;
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Get all consent records for a user
   */
  async getUserConsents(
    userId: string
  ): Promise<ServiceResult<ConsentEntity[]>> {
    return safeExecute(
      async () => {
        const searchResult = await this.entityService.queryEntities(
          {
            type: 'Consent',
            properties: { user_id: userId },
          },
          {
            service: this.serviceName,
            operation: 'getUserConsents',
          }
        );

        return this.extractEntities(searchResult) as ConsentEntity[];
      },
      {
        service: this.serviceName,
        operation: 'operation',
      }
    );
  }

  /**
   * Revoke consent
   */
  async revokeConsent(
    consentType: string,
    userId: string
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const existingResult = await this.entityService.queryEntities(
          {
            type: 'Consent',
            properties: { consent_type: consentType, user_id: userId },
            limit: 1,
          },
          {
            service: this.serviceName,
            operation: 'revokeConsent',
          }
        );

        const existingRevokeEntities = this.extractEntities(existingResult);
        if (existingRevokeEntities.length > 0) {
          const existing = existingRevokeEntities[0];
          await this.entityService.updateEntity(
            {
              id: existing.id,
              data: {
                ...existing.properties,
                granted: false,
                revoked_at: new Date().toISOString(),
                last_updated: new Date().toISOString(),
              },
              userId: userId,
            },
            {
              service: this.serviceName,
              operation: 'operation',
            }
          );
        }
      },
      {
        service: this.serviceName,
        operation: 'revokeConsent',
      }
    );
  }

  /**
   * Export all user data (for GDPR compliance)
   */
  async exportUserData(
    userId: string
  ): Promise<ServiceResult<Record<string, any>>> {
    return safeExecute(
      async () => {
        const userData: Record<string, any> = {};

        // Get all settings for user
        const settingsResult = await this.getAllSettings(userId);
        userData.settings = settingsResult.data || {};

        // Get all preferences for user
        const preferencesResult = await this.getAllPreferences(userId);
        userData.preferences = preferencesResult.data || {};

        // Get all consent records
        const consentsResult = await this.getUserConsents(userId);
        userData.consents = consentsResult.data || [];

        return userData;
      },
      {
        service: this.serviceName,
        operation: 'exportUserData',
      }
    );
  }

  /**
   * Delete all user data (for GDPR compliance)
   */
  async deleteUserData(userId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Delete all user settings
        const settingsResult = await this.entityService.queryEntities(
          {
            type: 'Setting',
            properties: { user_id: userId },
          },
          {
            service: this.serviceName,
            operation: 'deleteUserData',
          }
        );

        // Use extractEntities helper to properly handle EntityQueryResult structure
        const settingsEntities = this.extractEntities(settingsResult);
        for (const setting of settingsEntities) {
          await this.entityService.deleteEntity(setting.id, userId);
        }

        // Delete all user preferences
        const preferencesResult = await this.entityService.queryEntities(
          {
            type: 'Preference',
            properties: { user_id: userId },
          },
          {
            service: this.serviceName,
            operation: 'operation',
          }
        );

        // Use extractEntities helper to properly handle EntityQueryResult structure
        const preferencesEntities = this.extractEntities(preferencesResult);
        for (const preference of preferencesEntities) {
          await this.entityService.deleteEntity(preference.id, userId);
        }

        // Delete all user consent records
        const consentsResult = await this.entityService.queryEntities({
          type: 'Consent',
          properties: { user_id: userId },
        });

        // Use extractEntities helper to properly handle EntityQueryResult structure
        const consentsEntities = this.extractEntities(consentsResult);
        for (const consent of consentsEntities) {
          await this.entityService.deleteEntity(consent.id, userId);
        }
      },
      {
        service: this.serviceName,
        operation: 'deleteUserData',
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
      {
        key: 'mcp_enabled',
        value: false,
        category: 'integrations',
        description:
          'Enable AI agent access via MCP (Model Context Protocol) server',
        is_user_configurable: true,
      },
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
        value: true,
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

  /**
   * Get database file path and size information
   */
  async getDatabaseInfo(
    dbPath: string,
    mcpServerPath?: string
  ): Promise<ServiceResult<DatabaseInfo>> {
    return safeExecute(
      async () => {
        // Validate path to prevent path traversal
        const resolvedPath = path.resolve(dbPath);
        if (
          !resolvedPath.endsWith('.db') &&
          !resolvedPath.endsWith('.sqlite')
        ) {
          throw new Error(
            'Invalid database path: must be a .db or .sqlite file'
          );
        }
        const stats = await fs.promises.stat(resolvedPath);
        return {
          database_path: resolvedPath,
          file_size_bytes: stats.size,
          last_modified: stats.mtime.toISOString(),
          ...(mcpServerPath ? { mcp_server_path: mcpServerPath } : {}),
        };
      },
      { service: this.serviceName, operation: 'getDatabaseInfo' }
    );
  }

  /**
   * Get encryption status of the database
   * Uses DatabaseEncryptionService header-based detection (cipher-agnostic)
   */
  async getEncryptionStatus(): Promise<ServiceResult<EncryptionStatus>> {
    return safeExecute(
      async () => {
        try {
          const encryptionEnabled =
            DatabaseEncryptionService.isEncryptionEnabled();

          if (!encryptionEnabled) {
            return {
              is_encrypted: false,
              encryption_method: null,
              cipher_version: null,
              enabled_date: null,
            };
          }

          // Check actual file header to determine encryption status
          const encryptionService = DatabaseEncryptionService.getInstance();
          const isEncrypted = await encryptionService.isDatabaseEncrypted(
            paths.dbPath
          );

          if (isEncrypted) {
            const dateResult = await this.getSetting('encryption_enabled_date');
            const enabledDate =
              dateResult.success && dateResult.data
                ? String(dateResult.data)
                : null;
            return {
              is_encrypted: true,
              encryption_method: 'AES-256-CBC (SQLite3MultipleCiphers)',
              cipher_version: null,
              enabled_date: enabledDate,
            };
          }

          return {
            is_encrypted: false,
            encryption_method: null,
            cipher_version: null,
            enabled_date: null,
          };
        } catch (error) {
          logger.debug('Encryption status check failed', { error });
          return {
            is_encrypted: false,
            encryption_method: null,
            cipher_version: null,
            enabled_date: null,
          };
        }
      },
      { service: this.serviceName, operation: 'getEncryptionStatus' }
    );
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
