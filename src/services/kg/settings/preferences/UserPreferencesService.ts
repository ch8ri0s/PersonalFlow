// SPDX-License-Identifier: EUPL-1.2
/**
 * User Preferences sub-service.
 *
 * Owns the three category-keyed preference methods extracted from the
 * monolithic `SettingsService` in Phase 2.6a:
 *   - setPreferences   (delegates to private create/update helpers)
 *   - getPreferences
 *   - getAllPreferences
 *
 * The four private helpers (`parseEntityProperties`,
 * `extractNestedPreferences`, `updateExistingPreferences`,
 * `createNewPreferences`) are owned here because they are only ever
 * called from `setPreferences`.
 *
 * Behavior, logging, error wrapping, and method signatures are preserved
 * verbatim — this is a structural move only. `entityService` stays as
 * `any` until Phase 3.1.
 */

import { BaseService } from '../../../BaseService';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { logger } from '../../../../utils/logger';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import type { Entity } from '../../EntityService.types';
import { extractEntities } from '../helpers/extractEntities';
import type {
  PreferenceEntity,
  PreferenceOptions,
  UserPreferencesServiceServices,
} from './UserPreferencesService.types';

export class UserPreferencesService extends BaseService {
  private readonly entityService: any;

  constructor(db: IDatabaseAccess, services: UserPreferencesServiceServices) {
    super('UserPreferencesService', db as any);
    this.entityService = services.entityService;
  }

  // No boot-time work — the Facade owns initializeDefaultSettings via
  // AppSettingsService. This stub satisfies BaseService's abstract member.
  protected async initializeService(): Promise<void> {
    /* noop */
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

        const existingEntities = extractEntities(existingResult);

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

        const preferenceEntities = extractEntities(searchResult);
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
        const entities = extractEntities(searchResult);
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
}
