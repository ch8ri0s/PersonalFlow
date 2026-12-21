// SPDX-License-Identifier: EUPL-1.2
/**
 * Public facade for the settings surface. Composes three sub-services
 * (AppSettings, UserPreferences, GdprConsent) and delegates each public
 * method to the right one. Four methods stay on the facade itself
 * because they cross sub-bucket boundaries or have no dependencies:
 *   - exportUserData / deleteUserData: aggregate all three buckets for
 *     GDPR access/erasure flows.
 *   - getDatabaseInfo: pure fs/path inspection, no service deps.
 *   - getEncryptionStatus: needs `appSettings.getSetting(...)` for the
 *     `encryption_enabled_date` lookup, so it lives here to keep the
 *     cross-bucket call explicit.
 *
 * Phase 2.6a split — replaces the monolithic `SettingsService` class
 * (1307 LOC) with a thin facade + per-concern modules. The legacy file
 * `src/services/kg/SettingsService.ts` re-exports this class as
 * `SettingsService` so the 25 existing import sites (production + tests)
 * keep resolving unchanged.
 *
 * The `safeExecute`/telemetry service-name string `'SettingsService'`
 * is preserved at the facade level for continuity; each sub-service uses
 * its own name internally.
 */

import fs from 'node:fs';
import * as path from 'node:path';
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { LaunchRefusal } from '../../../shared/agentSurface/agentSurfaceTypes';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { ValidationError } from '../../../utils/errors';
import { DatabaseEncryptionService } from '../../database/security/DatabaseEncryptionService';
import { paths } from '../../../config/applicationPaths';
import { AppSettingsService } from './appSettings/AppSettingsService';
import { UserPreferencesService } from './preferences/UserPreferencesService';
import { GdprConsentService } from './gdpr/GdprConsentService';
import { extractEntities } from './helpers/extractEntities';
import type {
  SettingEntity,
  SettingOptions,
} from './appSettings/AppSettingsService.types';
import type {
  PreferenceEntity,
  PreferenceOptions,
} from './preferences/UserPreferencesService.types';
import type {
  ConsentEntity,
  ConsentOptions,
} from './gdpr/GdprConsentService.types';

// `entityService` and `transactionManager` stay as `any` until Phase 3.1
// narrows them to the proper facade types — alias indirection removed
// per Sonar typescript:S6564.

/**
 * Entity types `deleteUserData` soft-deletes, in deletion order. Rows written
 * by AppSettingsService, UserPreferencesService and GdprConsentService carry
 * their owner in `properties.user_id`. Rows without one (app defaults,
 * integration consents) are not attributable to a user and are spared.
 */
const USER_DATA_ENTITY_TYPES = ['Setting', 'Preference', 'Consent'] as const;
type UserDataEntityType = (typeof USER_DATA_ENTITY_TYPES)[number];

export interface DatabaseInfo {
  database_path: string;
  file_size_bytes: number;
  last_modified: string;
  mcp_server_path?: string;
  /** Ready-to-paste mcp.json snippet, rendered in the main process (#737). */
  mcp_config_json?: string;
  /** Ready-to-paste Claude Code command (`--host claude-code`, Story 70.5). */
  mcp_claude_code_snippet?: string;
  /** Ready-to-paste Codex `config.toml` table (`--host codex-cli`, 70.5). */
  mcp_codex_snippet?: string;
  /** Claude Desktop `mcpServers` JSON (`--host claude-desktop`, Story 92.6). */
  mcp_claude_desktop_snippet?: string;
  /** "Other assistant" `mcpServers` JSON (`--host other-assistant`, 92.7). */
  mcp_other_snippet?: string;
  /** Skill Pack install command (`--install-skill`, Story 92.6). */
  mcp_skill_install_command?: string;
  /**
   * Why every snippet above is omitted: the app runs from a translocated or
   * toolchain path that an update moves (AD-26, Story 92.1).
   */
  mcp_snippets_refused?: LaunchRefusal;
}

/**
 * The MCP launch details `getDatabaseInfo` echoes back, all rendered in the
 * main process by `mcpLaunchConfig.ts` (#737, Story 70.5).
 */
export interface McpLaunchInfo {
  server_path?: string;
  config_json?: string;
  claude_code_snippet?: string;
  codex_snippet?: string;
  claude_desktop_snippet?: string;
  other_snippet?: string;
  skill_install_command?: string;
  snippets_refused?: LaunchRefusal;
}

export interface EncryptionStatus {
  is_encrypted: boolean;
  encryption_method: string | null;
  cipher_version: string | null;
  enabled_date: string | null;
}

export class SettingsServiceFacade extends BaseService {
  private readonly appSettings: AppSettingsService;
  private readonly userPreferences: UserPreferencesService;
  private readonly gdprConsent: GdprConsentService;
  // Held on the facade as well so cross-bucket flows
  // (`deleteUserData`) can enumerate-and-delete entities directly,
  // matching the monolithic `SettingsService` behavior verbatim.
  private readonly entityService: any;

  constructor(
    db: IDatabaseAccess,
    entityService: any, // Will be injected
    transactionManager?: any // Optional for now to maintain backward compatibility
  ) {
    super('SettingsService', db as any);
    this.entityService = entityService;

    this.appSettings = new AppSettingsService(db, {
      entityService,
      transactionManager,
    });

    this.userPreferences = new UserPreferencesService(db, {
      entityService,
    });

    this.gdprConsent = new GdprConsentService(db, {
      entityService,
    });
  }

  protected async initializeService(): Promise<void> {
    // Defer default-settings seeding to AppSettingsService.initializeService
    await this.appSettings.initialize();
  }

  // -------------------------------------------------------------------
  // App Settings — delegate to AppSettingsService
  // -------------------------------------------------------------------

  /**
   * Get a setting value by key
   */
  getSetting(key: string, userId?: string): Promise<ServiceResult<unknown>> {
    return this.appSettings.getSetting(key, userId);
  }

  /**
   * Set a setting value
   */
  setSetting(options: SettingOptions): Promise<ServiceResult<SettingEntity>> {
    return this.appSettings.setSetting(options);
  }

  /**
   * Get all settings for a category
   */
  getSettingsByCategory(
    category: string,
    userId?: string
  ): Promise<ServiceResult<SettingEntity[]>> {
    return this.appSettings.getSettingsByCategory(category, userId);
  }

  /**
   * Get all settings as a key-value map
   * Filters out internal OAuth state keys
   */
  getAllSettings(userId?: string): Promise<ServiceResult<Record<string, any>>> {
    return this.appSettings.getAllSettings(userId);
  }

  /**
   * Update multiple settings at once (bulk update)
   * Uses Unit of Work pattern for atomicity if TransactionManager is available
   */
  updateSettings(
    settings: Record<string, any>,
    userId?: string
  ): Promise<ServiceResult<Record<string, any>>> {
    return this.appSettings.updateSettings(settings, userId);
  }

  /**
   * Delete a setting
   */
  deleteSetting(key: string, userId?: string): Promise<ServiceResult<void>> {
    return this.appSettings.deleteSetting(key, userId);
  }

  // -------------------------------------------------------------------
  // User Preferences — delegate to UserPreferencesService
  // -------------------------------------------------------------------

  /**
   * Set user preferences for a category
   */
  setPreferences(
    options: PreferenceOptions
  ): Promise<ServiceResult<PreferenceEntity>> {
    return this.userPreferences.setPreferences(options);
  }

  /**
   * Get user preferences for a category
   */
  getPreferences(
    category: string,
    userId: string
  ): Promise<ServiceResult<Record<string, any>>> {
    return this.userPreferences.getPreferences(category, userId);
  }

  /**
   * Get all user preferences
   */
  getAllPreferences(
    userId: string
  ): Promise<ServiceResult<Record<string, Record<string, any>>>> {
    return this.userPreferences.getAllPreferences(userId);
  }

  // -------------------------------------------------------------------
  // GDPR Consent — delegate to GdprConsentService
  // -------------------------------------------------------------------

  /**
   * Record user consent
   */
  recordConsent(
    options: ConsentOptions
  ): Promise<ServiceResult<ConsentEntity>> {
    return this.gdprConsent.recordConsent(options);
  }

  /**
   * Check if user has granted specific consent
   */
  hasConsent(
    consentType: string,
    userId: string
  ): Promise<ServiceResult<boolean>> {
    return this.gdprConsent.hasConsent(consentType, userId);
  }

  /**
   * Get all consent records for a user
   */
  getUserConsents(userId: string): Promise<ServiceResult<ConsentEntity[]>> {
    return this.gdprConsent.getUserConsents(userId);
  }

  /**
   * Revoke consent
   */
  revokeConsent(
    consentType: string,
    userId: string
  ): Promise<ServiceResult<void>> {
    return this.gdprConsent.revokeConsent(consentType, userId);
  }

  // -------------------------------------------------------------------
  // Facade-owned: cross-bucket GDPR aggregation
  // -------------------------------------------------------------------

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
   *
   * DW-180 / #788: scoped to `userId` IN MEMORY, not in SQL. `user_id` is not
   * in EntityQueryBuilder's ALLOWED_JSON_PATHS, so the old
   * `properties: { user_id }` filter was dropped with a warning and the
   * erasure deleted every user's Setting/Preference/Consent rows. Each type is
   * now loaded with `strict_properties: true` (a future re-added unallowlisted
   * key fails the query instead of widening it) and only rows whose
   * `properties.user_id` exactly equals `userId` are deleted; rows with no
   * `user_id` are not attributable to the user and are spared.
   *
   * Fails closed: an empty/non-string `userId`, a failed query or a failed
   * soft-delete (DW-270) returns `success: false` and deletes nothing further.
   *
   * No production caller since `UserService.deleteUser` was removed
   * (2026-10-16); kept as the scoped erasure primitive DW-180 decided on.
   */
  async deleteUserData(userId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        if (typeof userId !== 'string' || userId.length === 0) {
          throw new ValidationError(
            'deleteUserData requires a non-empty string user id — refusing to erase',
            { userId }
          );
        }

        // Sequential on purpose: a failed query must stop the erasure before
        // later types are touched (fail-closed, DW-180), which Promise.all
        // cannot do.
        for (const type of USER_DATA_ENTITY_TYPES) {
          await this.deleteUserEntitiesOfType(type, userId); // NOSONAR S9382
        }
      },
      {
        service: this.serviceName,
        operation: 'deleteUserData',
      }
    );
  }

  /**
   * Soft-delete the `type` rows owned by `userId`. Throws when the query
   * fails, so `deleteUserData` stops before touching later types.
   */
  private async deleteUserEntitiesOfType(
    type: UserDataEntityType,
    userId: string
  ): Promise<void> {
    const result = await this.entityService.queryEntities({
      type,
      strict_properties: true,
    });
    if (!result?.success) {
      throw new Error(
        `deleteUserData: ${type} query failed — ${result?.error ?? 'unknown error'}`
      );
    }

    const owned = extractEntities(result).filter(
      (entity) => entity.properties?.user_id === userId
    );
    // Each delete commits in its own synchronous transaction, so they cannot
    // interleave; one failing no longer stops the rest from being attempted.
    const outcomes: Array<ServiceResult<unknown> | undefined> =
      await Promise.all(
        owned.map((entity) =>
          this.entityService.deleteEntity(entity.id, userId)
        )
      );

    // DW-270: a soft-delete that reports failure fails the erasure and stops
    // later types, exactly like a failed query (fail closed).
    const failed = owned.filter((_entity, index) => !outcomes[index]?.success);
    if (failed.length > 0) {
      const firstError = outcomes.find((outcome) => !outcome?.success)?.error;
      throw new Error(
        `deleteUserData: ${failed.length} of ${owned.length} ${type} row(s) not deleted ` +
          `(${failed.map((entity) => entity.id).join(', ')}) — ${firstError ?? 'unknown error'}`
      );
    }
  }

  // -------------------------------------------------------------------
  // Facade-owned: pure-fs and cross-bucket helpers
  // -------------------------------------------------------------------

  /**
   * Get database file path and size information
   */
  async getDatabaseInfo(
    dbPath: string,
    mcp: McpLaunchInfo = {}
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
          ...(mcp.server_path ? { mcp_server_path: mcp.server_path } : {}),
          // Rendered in the main process so the settings UI never rebuilds a
          // path or command of its own (#737). Flat strings, not a nested
          // object, so the preload key transform cannot drop fields.
          ...(mcp.config_json ? { mcp_config_json: mcp.config_json } : {}),
          ...(mcp.claude_code_snippet
            ? { mcp_claude_code_snippet: mcp.claude_code_snippet }
            : {}),
          ...(mcp.codex_snippet
            ? { mcp_codex_snippet: mcp.codex_snippet }
            : {}),
          ...(mcp.claude_desktop_snippet
            ? { mcp_claude_desktop_snippet: mcp.claude_desktop_snippet }
            : {}),
          ...(mcp.other_snippet
            ? { mcp_other_snippet: mcp.other_snippet }
            : {}),
          ...(mcp.skill_install_command
            ? { mcp_skill_install_command: mcp.skill_install_command }
            : {}),
          ...(mcp.snippets_refused
            ? { mcp_snippets_refused: mcp.snippets_refused }
            : {}),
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
              dateResult.success && typeof dateResult.data === 'string'
                ? dateResult.data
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
