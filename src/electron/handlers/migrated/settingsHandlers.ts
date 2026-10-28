// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { shell, dialog } from 'electron';
import * as fs from 'node:fs';
import {
  buildMcpClientConfigJson,
  resolveMcpLaunchConfig,
} from '../../mcp/mcpLaunchConfig';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SettingsHandlerServices } from './settings-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { paths } from '../../appSetup';
import { getSharedAuditLogService } from './privacyHandlers';
import { notifyMcpEnabledChanged } from '../../main/agentLedger';

/**
 * Single key/value branch of the `settings.update` union schema. The union's
 * `z.object({}).passthrough()` bulk branch leaves every field `unknown` after
 * an `in` check, so narrow explicitly before calling the typed SettingsService.
 */
interface SingleSettingUpdateParams {
  key: string;
  value: unknown;
  user_id?: string;
}

function isSingleSettingUpdate(
  params: unknown
): params is SingleSettingUpdateParams {
  if (typeof params !== 'object' || params === null) return false;
  const p = params as Record<string, unknown>;
  return (
    typeof p.key === 'string' &&
    'value' in p &&
    (p.user_id === undefined || typeof p.user_id === 'string')
  );
}

/** MCP consent keys that must leave an audit trail (Story 32.6 / 69.9). */
const MCP_CONSENT_KEYS = [
  'mcp_enabled',
  'mcp_allow_read',
  'mcp_allow_write',
  'mcp_allow_delete',
] as const;

function isMcpConsentKey(key: string): boolean {
  return (MCP_CONSENT_KEYS as readonly string[]).includes(key);
}

/**
 * Story 70.1 — `mcp_enabled` was written: bind or unbind the agent ledger
 * without a restart. The ledger re-reads the stored value itself (fail
 * closed), so the raw value written here is never trusted. Fire-and-forget:
 * the settings answer never waits on the socket.
 */
function onMcpConsentWritten(keys: readonly string[]): void {
  if (!keys.includes('mcp_enabled')) return;
  void notifyMcpEnabledChanged();
}

/**
 * Write a consent_change audit row for an MCP setting. Returns the entry id
 * on success, or null when the audit write fails (setting change still stands).
 * Story 69.9: handler must surface audit_entry_id without claiming one on failure.
 */
async function auditMcpConsentChange(
  key: string,
  value: unknown
): Promise<string | null> {
  try {
    const auditService = getSharedAuditLogService()();
    const description = `MCP consent setting "${key}" ${value ? 'enabled' : 'disabled'} by user`;
    const auditResult = await auditService.logEvent(
      'consent_change',
      description,
      {
        integration: 'mcp',
        processed_locally: true,
      }
    );
    if (auditResult.success && auditResult.data?.id) {
      return auditResult.data.id;
    }
    logger.warn('MCP consent audit entry missing id', { key });
    return null;
  } catch (auditError) {
    logger.warn('Failed to log MCP consent audit entry', { auditError, key });
    return null;
  }
}

async function exportEncryptedDatabase(
  services: SettingsHandlerServices
): Promise<{ success: boolean; data?: { path: string }; error?: string }> {
  const dbPath = paths.dbPath;

  // Note: @types/electron@1.4.38 types showSaveDialog as returning string;
  // the real Electron 38+ API returns SaveDialogReturnValue. Cast to any to work around.
  const dialogResult = (await (dialog.showSaveDialog as any)({
    title: 'Export Encrypted Database',
    defaultPath: `personalflow-backup-${new Date().toISOString().slice(0, 10)}.db`,
    filters: [{ name: 'SQLite Database', extensions: ['db'] }],
  })) as { canceled: boolean; filePath?: string };

  if (dialogResult.canceled || !dialogResult.filePath) {
    return { success: false, error: 'Export cancelled by user' };
  }

  const exportPath = dialogResult.filePath;

  try {
    // Checkpoint WAL to ensure consistent backup
    try {
      const rawDb =
        typeof (services.db as any)?.getDb === 'function'
          ? (services.db as any).getDb()
          : (services.db as any)?.db;
      if (rawDb) {
        rawDb.pragma('wal_checkpoint(TRUNCATE)');
      }
    } catch (walError) {
      logger.warn('WAL checkpoint failed, proceeding with export', {
        walError,
      });
    }

    // Copy database file — encryption is preserved since the file is encrypted at rest
    fs.copyFileSync(dbPath, exportPath);

    logger.info('Encrypted database exported', { destination: exportPath });

    return { success: true, data: { path: exportPath } };
  } catch (error) {
    logger.error('Failed to export database', error as Error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Export failed',
    };
  }
}

export function registerSettingsHandlers(
  factory: IPCHandlerFactory,
  services: SettingsHandlerServices
): void {
  // Get Setting
  factory.register({
    channel: 'kg:settings:get',
    schema: schemas.settings.get,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting setting', params);
      const result = await services.kgSettingsService?.getSetting(
        params.key,
        params.user_id
      );
      if (!result) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Update Setting (supports both single key-value and bulk updates)
  factory.register({
    channel: 'kg:settings:update',
    schema: schemas.settings.update,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      // Check if it's a single key-value update or bulk update
      if (isSingleSettingUpdate(params)) {
        logger.debug('Settings update (single key)', { key: params.key });
        const result = await services.kgSettingsService?.setSetting({
          key: params.key,
          value: params.value,
          user_id: params.user_id,
        });
        if (!result) {
          return {
            success: false,
            error: 'Settings service not available',
            code: 'SERVICE_UNAVAILABLE' as const,
          };
        }

        if (!result.success || !isMcpConsentKey(params.key)) {
          return result;
        }
        onMcpConsentWritten([params.key]);

        // Story 69.9: always return { setting, audit_entry_id } for mcp_* keys
        // so the panel can name/link the entry or admit the audit failed.
        const auditEntryId = await auditMcpConsentChange(
          params.key,
          params.value
        );
        return {
          success: true,
          data: {
            setting: result.data,
            audit_entry_id: auditEntryId,
          },
        };
      } else {
        // Bulk update - params is an object with multiple settings
        const bulkParams = params as Record<string, unknown>;
        const mcpKeys = Object.keys(bulkParams).filter(isMcpConsentKey);
        logger.debug('Settings update (bulk)', {
          keys: Object.keys(bulkParams),
        });
        const result = await services.kgSettingsService?.updateSettings(params);
        if (!result) {
          return {
            success: false,
            error: 'Settings service not available',
            code: 'SERVICE_UNAVAILABLE' as const,
          };
        }

        if (!result.success || mcpKeys.length === 0) {
          return result;
        }
        onMcpConsentWritten(mcpKeys);

        // Story 69.9: bulk path audits mcp_* keys the same way as single updates
        const auditEntryIds: Record<string, string | null> = {};
        for (const key of mcpKeys) {
          auditEntryIds[key] = await auditMcpConsentChange(
            key,
            bulkParams[key]
          );
        }
        return {
          success: true,
          data: {
            settings: result.data,
            audit_entry_ids: auditEntryIds,
          },
        };
      }
    },
  });

  // Batch Update Settings
  factory.register({
    channel: 'kg:settings:batchUpdate',
    schema: schemas.settings.batchUpdate,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Batch updating settings', {
        count: params.settings.length,
      });
      const results = await Promise.all(
        params.settings.map((setting) =>
          services.kgSettingsService?.setSetting({
            key: setting.key,
            value: setting.value,
            user_id: params.user_id,
          })
        )
      );
      onMcpConsentWritten(
        params.settings
          .filter((_setting, index) => results[index]?.success)
          .map((setting) => setting.key)
      );
      return {
        success: results.every((r) => r?.success),
        data: results,
      };
    },
  });

  // Delete Setting
  factory.register({
    channel: 'kg:settings:delete',
    schema: schemas.settings.get, // Reuse get schema (key + user_id)
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Deleting setting', params);
      const result = await services.kgSettingsService?.deleteSetting(
        params.key,
        params.user_id
      );
      if (!result) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      // A deleted `mcp_enabled` reads as the default (off): unbind.
      if (result.success) onMcpConsentWritten([params.key]);
      return result;
    },
  });

  // Get All Settings
  factory.register({
    channel: 'kg:settings:getAll',
    schema: schemas.settings.getAll,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting all settings', params);
      const result = await services.kgSettingsService?.getAllSettings(
        params?.user_id
      );
      if (!result) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Get Database Info (path, size, last modified)
  factory.register({
    channel: 'kg:settings:getDatabaseInfo',
    schema: schemas.settings.getAll, // No params needed, reuse empty-ish schema
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      // Path, command and env all come from one resolver so the settings UI
      // cannot drift from reality again (#737).
      const { serverPath } = resolveMcpLaunchConfig(paths.dbPath);
      const result = await services.kgSettingsService?.getDatabaseInfo(
        paths.dbPath,
        serverPath,
        buildMcpClientConfigJson(paths.dbPath)
      );
      if (!result) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Show Database Folder in System File Manager
  factory.register({
    channel: 'kg:settings:showDatabaseFolder',
    schema: schemas.settings.getAll,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      const dbPath = paths.dbPath;
      logger.info('Opening database folder', { dbPath });
      shell.showItemInFolder(dbPath);
      return { success: true, data: true };
    },
  });

  // Get Encryption Status
  // Note: Returns raw snake_case from service. Transformation to camelCase
  // happens in useEncryption hook (frontend) per PersonalFlow pattern:
  // - Simple data: transform in hook for flexibility
  // - Complex nested data: transform in handler for consistency
  // See: DataStoragePanel (handler transform) vs EncryptionStatusPanel (hook transform)
  factory.register({
    channel: 'kg:settings:getEncryptionStatus',
    schema: schemas.settings.getAll, // No params needed
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const result = await services.kgSettingsService?.getEncryptionStatus();
      if (!result) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return result;
    },
  });

  // Export Encrypted Database Backup (AC4)
  factory.register({
    channel: 'kg:settings:exportDatabase',
    schema: schemas.settings.getAll, // No params needed
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => exportEncryptedDatabase(services),
  });

  // Get Notes Storage Path (Story 17.1)
  factory.register({
    channel: 'kg:settings:getNotesPath',
    schema: schemas.settings.getAll, // No params needed
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      if (!services.noteFileService) {
        return {
          success: false,
          error: 'NoteFileService not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      return {
        success: true,
        data: { notes_path: services.noteFileService.getNotesDir() },
      };
    },
  });

  // Change Notes Storage Path (Story 17.1)
  factory.register({
    channel: 'kg:settings:changeNotesPath',
    schema: schemas.settings.getAll, // No params needed — dialog is opened server-side
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      const dialogResult = (await (dialog.showOpenDialog as any)({
        title: 'Select Notes Storage Folder',
        properties: ['openDirectory', 'createDirectory'],
      })) as { canceled: boolean; filePaths?: string[] };

      if (dialogResult.canceled || !dialogResult.filePaths?.[0]) {
        return { success: false, error: 'Selection cancelled by user' };
      }

      const newPath = dialogResult.filePaths[0];

      // Persist as KG setting
      await services.kgSettingsService?.setSetting({
        key: 'storage.notesPath',
        value: newPath,
      });

      // Update running service
      services.noteFileService?.updateNotesDir(newPath);

      logger.info('Notes storage path changed', { notesPath: newPath });
      return { success: true, data: { notes_path: newPath } };
    },
  });

  // Show Notes Folder in System File Manager (Story 17.1)
  factory.register({
    channel: 'kg:settings:showNotesFolder',
    schema: schemas.settings.getAll, // No params needed
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async () => {
      if (!services.noteFileService) {
        return {
          success: false,
          error: 'NoteFileService not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      const notesPath = services.noteFileService.getNotesDir();
      logger.info('Opening notes folder', { notesPath });
      shell.openPath(notesPath);
      return { success: true, data: true };
    },
  });

  // Set Setting
  factory.register({
    channel: 'kg:settings:set',
    schema: schemas.settings.update,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Setting setting', params);
      if (!isSingleSettingUpdate(params)) {
        return {
          success: false,
          error: 'Invalid params: expected { key, value, user_id? }',
          code: 'VALIDATION_ERROR' as const,
        };
      }
      const result = await services.kgSettingsService?.setSetting({
        key: params.key,
        value: params.value,
        user_id: params.user_id,
      });
      if (!result) {
        return {
          success: false,
          error: 'Settings service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      if (result.success) onMcpConsentWritten([params.key]);
      return result;
    },
  });

  logger.info('Settings handlers registered with factory');
}
