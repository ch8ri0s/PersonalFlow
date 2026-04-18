// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings IPC Operations
 *
 * Type definitions for all settings-related IPC operations.
 * Channel pattern: kg:settings:${methodName}
 *
 * Architecture Correction Step 4.1
 */

import type { ServiceResult } from '../createIPCClient';

/**
 * Database info returned by get-database-info.
 * Uses snake_case because settingsClient has case transformation disabled
 * (setting keys are stored verbatim in mixed case).
 */
export interface DatabaseInfo {
  database_path: string;
  file_size_bytes: number;
  last_modified: string;
  entity_count?: number;
  relation_count?: number;
  observation_count?: number;
  is_encrypted?: boolean;
  mcp_server_path?: string;
  version?: string;
}

/**
 * Encryption status
 */
export interface EncryptionStatus {
  isEncrypted: boolean;
  algorithm?: string;
  keyCreatedAt?: string;
}

/**
 * Settings operations available through IPC.
 * Each method corresponds to an IPC channel: kg:settings:${methodName}
 */
export interface SettingsOperations {
  /** Get a single setting by key. Channel: kg:settings:get */
  get: (params: {
    key: string;
    user_id?: string;
  }) => Promise<ServiceResult<{ value: unknown }>>;

  /** Update a setting (single key-value or bulk object). Channel: kg:settings:update */
  update: (
    params: { key: string; value: unknown } | Record<string, unknown>
  ) => Promise<ServiceResult<void>>;

  /** Batch update multiple settings. Channel: kg:settings:batch-update */
  'batch-update': (params: {
    settings: Array<{ key: string; value: unknown }>;
  }) => Promise<ServiceResult<void>>;

  /** Delete a setting. Channel: kg:settings:delete */
  delete: (params: { key: string }) => Promise<ServiceResult<void>>;

  /** Get all settings. Channel: kg:settings:get-all */
  'get-all': () => Promise<ServiceResult<Record<string, unknown>>>;

  /** Get database info. Channel: kg:settings:get-database-info */
  'get-database-info': () => Promise<ServiceResult<DatabaseInfo>>;

  /** Show database folder in OS file manager. Channel: kg:settings:show-database-folder */
  'show-database-folder': () => Promise<ServiceResult<void>>;

  /** Get encryption status. Channel: kg:settings:get-encryption-status */
  'get-encryption-status': () => Promise<ServiceResult<EncryptionStatus>>;

  /** Export database. Channel: kg:settings:export-database */
  'export-database': () => Promise<ServiceResult<{ path: string }>>;

  /** Get notes storage path. Channel: kg:settings:get-notes-path */
  'get-notes-path': () => Promise<ServiceResult<{ notes_path: string }>>;

  /** Change notes storage path (opens folder picker). Channel: kg:settings:change-notes-path */
  'change-notes-path': () => Promise<ServiceResult<{ notes_path: string }>>;

  /** Show notes folder in OS file manager. Channel: kg:settings:show-notes-folder */
  'show-notes-folder': () => Promise<ServiceResult<void>>;
}

/**
 * Direct settings API operations (window.kg.settings.*)
 * These route through preload's settingsAPI which internally calls
 * ipcRenderer.invoke('kg:settings:*', ...).
 */
export interface SettingsDirectOperations {
  /** Get a setting value. Uses: window.kg.settings.get → kg:settings:get */
  get: (key: string) => Promise<ServiceResult<{ value: unknown }>>;

  /** Set a setting value. Uses: window.kg.settings.set → kg:settings:set */
  set: (key: string, value: unknown) => Promise<ServiceResult<void>>;

  /** Bulk update settings. Uses: window.kg.settings.update → kg:settings:update */
  update: (settings: Record<string, unknown>) => Promise<ServiceResult<void>>;
}
