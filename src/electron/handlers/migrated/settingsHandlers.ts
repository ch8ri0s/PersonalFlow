// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { app, shell, dialog } from 'electron';
import * as fs from 'node:fs';
import {
  buildClaudeCodeSnippet,
  buildCodexSnippet,
  buildMcpClientConfigJson,
  buildSkillInstallCommand,
  resolveMcpServerPath,
  resolveSnippetRefusal,
  SNIPPET_PROFILE,
} from '../../mcp/mcpLaunchConfig';
import { codexTomlRow } from '../../mcp/assistantHostTable';
import { listAssistantPickerRows } from '../../mcp/assistantPickerRows';
import { HIDDEN_SOURCES } from '../../../shared/hiddenSources';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { SettingsHandlerServices } from './settings-services.types';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { paths } from '../../appSetup';
import { getSharedAuditLogService } from './privacyHandlers';
import { notifyMcpEnabledChanged } from '../../main/agentLedger';
import {
  coerceMcpConsentValue,
  isMcpConsentKey,
  mcpConsentDefault,
} from '../../../services/kg/settings/appSettings/mcpConsentDefaults';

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

/**
 * Story 69.9 — consent audit for the `mcp_enabled` key (Story 71.3 retired
 * the `mcp_*` category keys: they are ordinary settings now, never audited).
 *
 * Every settings writer (update single/bulk, batchUpdate, set, delete) goes
 * through `writeSettingWithConsentAudit`, so no channel can change agent
 * access without leaving a `consent_change` row. A row is written only when
 * the value the MCP gate will enforce actually changes: values are coerced
 * exactly like `src/mcp/consent.ts` (shared `coerceMcpConsentValue`), so a
 * re-save of the current value — or `"false"` vs `false` for a key whose gate
 * reads both as off — is not recorded as a change. An audit failure never
 * blocks the setting write.
 */
type ConsentAuditStatus = 'recorded' | 'unchanged' | 'failed';

interface ConsentAuditOutcome {
  audit_entry_id: string | null;
  audit_status: ConsentAuditStatus;
}

/** One key a channel is about to write; `next: undefined` means deleted. */
interface PendingSettingWrite {
  key: string;
  next: unknown;
}

type ServiceResultLike = { success: boolean };

interface ConsentAuditedWrite<R extends ServiceResultLike> {
  services: SettingsHandlerServices;
  userId?: string;
  writes: PendingSettingWrite[];
  write: () => Promise<R | undefined>;
  /** Did this key's write persist? Defaults to the overall result. */
  persisted?: (result: R, index: number) => boolean;
  /**
   * Turning `mcp_enabled` on creates the `legacy-unnamed` grant (71.3,
   * decision A). Default true; the guided connect (Story 92.5) passes false,
   * since it grants one named assistant instead.
   */
  createLegacyGrant?: boolean;
}

/** The enforced value of a consent key, or null when it cannot be read. */
async function readEnforcedConsent(
  services: SettingsHandlerServices,
  key: string,
  userId?: string
): Promise<boolean | null> {
  try {
    const result = await services.kgSettingsService?.getSetting(key, userId);
    if (!result?.success) return null;
    return coerceMcpConsentValue(result.data, mcpConsentDefault(key));
  } catch (readError) {
    logger.warn('Could not read MCP consent setting before write', {
      readError,
      key,
    });
    return null;
  }
}

async function recordConsentChange(change: {
  key: string;
  previous: boolean | null;
  next: boolean;
}): Promise<ConsentAuditOutcome> {
  const { key, previous, next } = change;
  if (previous === next) {
    return { audit_entry_id: null, audit_status: 'unchanged' };
  }
  try {
    const auditService = getSharedAuditLogService()();
    const auditResult = await auditService.logEvent(
      'consent_change',
      `AI agent access setting "${key}" ${next ? 'enabled' : 'disabled'} by user`,
      {
        integration: 'mcp',
        processed_locally: true,
        metadata_json: JSON.stringify({ key, previous, next }),
      }
    );
    if (auditResult?.success && auditResult.data?.id) {
      return { audit_entry_id: auditResult.data.id, audit_status: 'recorded' };
    }
    logger.warn('MCP consent audit entry not recorded', {
      key,
      error: auditResult?.error,
    });
  } catch (auditError) {
    logger.warn('Failed to log MCP consent audit entry', { auditError, key });
  }
  return { audit_entry_id: null, audit_status: 'failed' };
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
 * Story 71.3 (decision A) — agent access was turned on: when no
 * `legacy-unnamed` grant exists, create it with the enabled-host defaults
 * (the service audits it `consent_change`). An existing row, whatever its
 * state, is never touched. A failure is logged and never fails the setting
 * write: the next on-write retries.
 */
async function onAgentAccessTurnedOn(
  services: SettingsHandlerServices
): Promise<void> {
  const grants = services.agentHostGrantService;
  if (!grants) {
    logger.warn('Legacy agent host grant not created: service unavailable');
    return;
  }
  try {
    const result = await grants.enableLegacyOnAgentAccess();
    if (!result?.success) {
      logger.warn('Legacy agent host grant not created', {
        error: result?.error,
      });
    }
  } catch (error) {
    logger.warn('Legacy agent host grant not created', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
/**
 * Run a settings write and audit every `mcp_*` key whose enforced value it
 * changed. Previous values are read before the write; keys whose write did not
 * persist are not audited. Returns the write's own result untouched plus one
 * audit outcome per persisted consent key.
 */
export async function writeSettingWithConsentAudit<R extends ServiceResultLike>(
  options: ConsentAuditedWrite<R>
): Promise<{
  result: R | undefined;
  audits: Map<string, ConsentAuditOutcome>;
}> {
  const {
    services,
    userId,
    writes,
    write,
    persisted,
    createLegacyGrant = true,
  } = options;
  const consentWrites = writes
    .map((pending, index) => ({ ...pending, index }))
    .filter((pending) => isMcpConsentKey(pending.key));

  const previous = new Map<number, boolean | null>(
    await Promise.all(
      consentWrites.map(
        async (pending) =>
          [
            pending.index,
            await readEnforcedConsent(services, pending.key, userId),
          ] as const
      )
    )
  );

  const result = await write();
  const audits = new Map<string, ConsentAuditOutcome>();
  if (!result) return { result, audits };

  const persistedWrites = consentWrites.filter((pending) =>
    persisted ? persisted(result, pending.index) : result.success
  );
  const turnedOn = persistedWrites.some(
    (pending) =>
      pending.key === 'mcp_enabled' &&
      coerceMcpConsentValue(pending.next, mcpConsentDefault(pending.key))
  );
  if (turnedOn && createLegacyGrant) await onAgentAccessTurnedOn(services);
  onMcpConsentWritten(persistedWrites.map((pending) => pending.key));
  const outcomes = await Promise.all(
    persistedWrites.map((pending) =>
      recordConsentChange({
        key: pending.key,
        previous: previous.get(pending.index) ?? null,
        next: coerceMcpConsentValue(
          pending.next,
          mcpConsentDefault(pending.key)
        ),
      })
    )
  );
  persistedWrites.forEach((pending, i) => audits.set(pending.key, outcomes[i]));
  return { result, audits };
}

/** What {@link ensureAgentAccessOn} did with the global switch. */
export type AgentAccessSwitchOutcome = 'already_on' | 'turned_on' | 'failed';

/**
 * Story 92.5: the guided connect's global-switch step. Reads the value the
 * MCP gate enforces and writes `mcp_enabled: true` only when it is off,
 * through the audited path (`consent_change`, ledger notify) with the
 * legacy grant step skipped. An unreadable value is `failed` (fail closed:
 * the caller does not run the writer).
 */
export async function ensureAgentAccessOn(
  services: SettingsHandlerServices
): Promise<AgentAccessSwitchOutcome> {
  const key = 'mcp_enabled';
  const enforced = await readEnforcedConsent(services, key);
  if (enforced === null) return 'failed';
  if (enforced) return 'already_on';
  try {
    const { result } = await writeSettingWithConsentAudit({
      services,
      writes: [{ key, next: true }],
      write: async () =>
        services.kgSettingsService?.setSetting({ key, value: true }),
      createLegacyGrant: false,
    });
    return result?.success ? 'turned_on' : 'failed';
  } catch (error) {
    logger.warn('Could not turn agent access on', {
      error: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}

const SERVICE_UNAVAILABLE_RESULT = {
  success: false,
  error: 'Settings service not available',
  code: 'SERVICE_UNAVAILABLE' as const,
};

/**
 * Single key write shared by `kg:settings:update` and `kg:settings:set`.
 * For an `mcp_*` key the data is `{ setting, audit_entry_id, audit_status }`
 * so the panel can link the entry, or say plainly that none was recorded.
 */
async function writeSingleSetting(
  services: SettingsHandlerServices,
  params: SingleSettingUpdateParams
): Promise<ServiceResult<unknown>> {
  const { result, audits } = await writeSettingWithConsentAudit({
    services,
    userId: params.user_id,
    writes: [{ key: params.key, next: params.value }],
    write: async () =>
      services.kgSettingsService?.setSetting({
        key: params.key,
        value: params.value,
        user_id: params.user_id,
      }),
  });
  if (!result) return SERVICE_UNAVAILABLE_RESULT;
  const audit = audits.get(params.key);
  if (!result.success || !audit) return result;
  return {
    success: true,
    data: { setting: result.data, ...audit },
  };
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
  const requiresSettingsService = {
    service: () => services.kgSettingsService,
    error: 'Settings service not available',
  };

  const requiresNoteFileService = {
    service: () => services.noteFileService,
    error: 'NoteFileService not available',
  };

  // Get Setting
  factory.register({
    channel: 'kg:settings:get',
    schema: schemas.settings.get,
    rateLimit: { maxRequests: 500, windowMs: 60000 },
    requires: requiresSettingsService,
    handler: async (params, _event, _context, kgSettingsService) => {
      logger.debug('Getting setting', params);
      return await kgSettingsService.getSetting(params.key, params.user_id);
    },
  });

  // Update Setting (supports both single key-value and bulk updates)
  factory.register({
    channel: 'kg:settings:update',
    schema: schemas.settings.update,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresSettingsService,
    handler: async (params, _event, _context, kgSettingsService) => {
      // Check if it's a single key-value update or bulk update
      if (isSingleSettingUpdate(params)) {
        logger.debug('Settings update (single key)', { key: params.key });
        return writeSingleSetting(services, params);
      }

      // Bulk update - params is an object with multiple settings
      const bulkParams = params as Record<string, unknown>;
      logger.debug('Settings update (bulk)', {
        keys: Object.keys(bulkParams),
      });
      const { result, audits } = await writeSettingWithConsentAudit({
        services,
        writes: Object.entries(bulkParams).map(([key, next]) => ({
          key,
          next,
        })),
        write: async () => kgSettingsService.updateSettings(params),
      });
      if (!result) return SERVICE_UNAVAILABLE_RESULT;
      if (!result.success) return result;

      // mcp_* keys are audited the same way as single updates. A key left at
      // its current value is not reported: null here means the audit FAILED.
      const auditEntryIds: Record<string, string | null> = {};
      for (const [key, audit] of audits) {
        if (audit.audit_status === 'unchanged') continue;
        auditEntryIds[key] = audit.audit_entry_id;
      }
      if (Object.keys(auditEntryIds).length === 0) return result;
      return {
        success: true,
        data: {
          settings: result.data,
          audit_entry_ids: auditEntryIds,
        },
      };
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
      const { result } = await writeSettingWithConsentAudit({
        services,
        userId: params.user_id,
        writes: params.settings.map((setting) => ({
          key: setting.key,
          next: setting.value,
        })),
        write: async () => {
          const results = await Promise.all(
            params.settings.map((setting) =>
              services.kgSettingsService?.setSetting({
                key: setting.key,
                value: setting.value,
                user_id: params.user_id,
              })
            )
          );
          return {
            success: results.every((r) => r?.success),
            data: results,
          };
        },
        persisted: (batch, index) => batch.data[index]?.success === true,
      });
      return result ?? SERVICE_UNAVAILABLE_RESULT;
    },
  });

  // Delete Setting
  factory.register({
    channel: 'kg:settings:delete',
    schema: schemas.settings.get, // Reuse get schema (key + user_id)
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    requires: requiresSettingsService,
    handler: async (params, _event, _context, kgSettingsService) => {
      logger.debug('Deleting setting', params);
      // A deleted mcp_* key falls back to its default — audited as a change
      // when that default differs from what was enforced before.
      const { result } = await writeSettingWithConsentAudit({
        services,
        userId: params.user_id,
        writes: [{ key: params.key, next: undefined }],
        write: async () =>
          kgSettingsService.deleteSetting(params.key, params.user_id),
      });
      return result ?? SERVICE_UNAVAILABLE_RESULT;
    },
  });

  // Get All Settings
  factory.register({
    channel: 'kg:settings:getAll',
    schema: schemas.settings.getAll,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    requires: requiresSettingsService,
    handler: async (params, _event, _context, kgSettingsService) => {
      logger.debug('Getting all settings', params);
      return await kgSettingsService.getAllSettings(params?.user_id);
    },
  });

  // Get Database Info (path, size, last modified)
  factory.register({
    channel: 'kg:settings:getDatabaseInfo',
    schema: schemas.settings.getAll, // No params needed, reuse empty-ish schema
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    requires: requiresSettingsService,
    handler: async (_params, _event, _context, kgSettingsService) => {
      // Path, command and env all come from one resolver so the settings UI
      // cannot drift from reality again (#737).
      // Story 70.5: the snippets launch the proxy, so none carries the db.
      // Story 92.1 (AD-26): a translocated or toolchain launch path is
      // refused — every snippet is omitted and the reason goes to Settings.
      const snippetsRefused = resolveSnippetRefusal();
      if (snippetsRefused) {
        logger.info('MCP setup snippets refused', { reason: snippetsRefused });
      }
      return await kgSettingsService.getDatabaseInfo(
        paths.dbPath,
        snippetsRefused
          ? { snippets_refused: snippetsRefused }
          : {
              server_path: resolveMcpServerPath(),
              config_json: buildMcpClientConfigJson() ?? undefined,
              claude_code_snippet: buildClaudeCodeSnippet() ?? undefined,
              codex_snippet:
                buildCodexSnippet(codexTomlRow().hostId) ?? undefined,
              // Story 92.6: the copyable setup's Claude Desktop entry and
              // Skill Pack install command, rendered here like the rest.
              claude_desktop_snippet:
                buildMcpClientConfigJson({
                  host: 'claude-desktop',
                  profile: SNIPPET_PROFILE,
                }) ?? undefined,
              // Story 92.7: "Other assistant" connects as `other-assistant`,
              // so its first call waits for approval (DW-1030).
              other_snippet:
                buildMcpClientConfigJson({
                  host: 'other-assistant',
                  profile: SNIPPET_PROFILE,
                }) ?? undefined,
              skill_install_command:
                buildSkillInstallCommand(app.getPath('home')) ?? undefined,
            }
      );
    },
  });

  // Story 92.4 (FR-L24): the assistant picker's rows for this platform,
  // straight from the AD-26 host table. Read-only: no file is read or written.
  factory.register({
    channel: 'kg:settings:listAssistants',
    schema: schemas.settings.listAssistants,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => ({
      success: true,
      data: listAssistantPickerRows(process.platform),
    }),
  });

  // Story 89.2 (AD-31): the renderer reads the one hidden-sources list here,
  // never from a list of its own. Read-only, no service needed.
  factory.register({
    channel: 'kg:settings:getHiddenSources',
    schema: schemas.settings.getHiddenSources,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: () =>
      Promise.resolve({ success: true, data: [...HIDDEN_SOURCES] }),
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
    requires: requiresSettingsService,
    handler: async (_params, _event, _context, kgSettingsService) => {
      return await kgSettingsService.getEncryptionStatus();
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
    requires: requiresNoteFileService,
    handler: (_params, _event, _context, noteFileService) => {
      return Promise.resolve({
        success: true,
        data: { notes_path: noteFileService.getNotesDir() },
      });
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
    requires: requiresNoteFileService,
    handler: (_params, _event, _context, noteFileService) => {
      const notesPath = noteFileService.getNotesDir();
      logger.info('Opening notes folder', { notesPath });
      shell.openPath(notesPath);
      return Promise.resolve({ success: true, data: true });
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
      return writeSingleSetting(services, params);
    },
  });

  logger.info('Settings handlers registered with factory');
}
