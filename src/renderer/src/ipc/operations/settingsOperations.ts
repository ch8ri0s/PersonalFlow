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
import type {
  AssistantHostId,
  AssistantPickerRow,
  LaunchRefusal,
} from '../../../../shared/agentSurface/agentSurfaceTypes';
import type { OpenAtLoginState } from '../../../../shared/appLaunch';

/** The OS login item (snake_case: settingsClient does not transform keys). */
export type { OpenAtLoginState };

/**
 * Database info returned by getDatabaseInfo.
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
  /** Ready-to-paste mcp.json snippet, rendered in the main process (#737). */
  mcp_config_json?: string;
  /** Claude Code command, `--host claude-code` (Story 70.5). */
  mcp_claude_code_snippet?: string;
  /** Codex `config.toml` table, `--host codex-cli` (Story 70.5). */
  mcp_codex_snippet?: string;
  /** Claude Desktop `mcpServers` JSON, `--host claude-desktop` (Story 92.6). */
  mcp_claude_desktop_snippet?: string;
  /** "Other assistant" `mcpServers` JSON, `--host other-assistant` (92.7). */
  mcp_other_snippet?: string;
  /** Skill Pack install command, `--install-skill` (Story 92.6). */
  mcp_skill_install_command?: string;
  /** Why the snippets are omitted: an unstable launch path (Story 92.1). */
  mcp_snippets_refused?: LaunchRefusal;
  version?: string;
}

/**
 * The rendered agent skill (Story 92.2), returned by getAgentSkill.
 * snake_case: settingsClient does not transform keys.
 */
export interface AgentSkill {
  /** The rendered `use-personalflow/SKILL.md`, shown as raw text. */
  skill_md: string;
  /** The skill's folder name, `use-personalflow`. */
  skill_name: string;
}

/** One assistant picker row (Story 92.4): the shared shape, snake_case. */
export type { AssistantPickerRow };

/** How a consent write was audited: a new entry, a no-op, or a failed write. */
export type ConsentAuditStatus = 'recorded' | 'unchanged' | 'failed';

/** `kg:settings:update` data for a single `mcp_*` key. */
export interface McpSettingUpdateData {
  setting: unknown;
  /** Null when nothing was recorded — see `audit_status` for why. */
  audit_entry_id: string | null;
  audit_status: ConsentAuditStatus;
}

/** `kg:settings:update` data for a bulk write that included `mcp_*` keys. */
export interface McpBulkSettingsUpdateData {
  settings: unknown;
  audit_entry_ids: Record<string, string | null>;
}

export type SettingUpdateData =
  McpSettingUpdateData | McpBulkSettingsUpdateData | Record<string, unknown>;

/** Why a registration step failed (Story 92.3). Codes only. */
export type AssistantRegistrationFailureCode =
  | 'CONFIG_MALFORMED'
  | 'CONFIG_SYMLINK'
  | 'CONFIG_READ_ONLY'
  | 'CONFIG_UNSUPPORTED_LAYOUT'
  | 'WRITE_FAILED'
  | 'ENTRY_LOST_RESTART'
  | 'LAUNCH_REFUSED'
  | 'UNSUPPORTED_PLATFORM';

export interface AssistantRegistrationFailure {
  status: 'failed';
  code: AssistantRegistrationFailureCode;
  retryable: boolean;
  path: string | null;
}

/** The config-file step of `kg:settings:registerAssistant`. */
export type AssistantServerStep =
  | { status: 'registered'; path: string; backup_path: string | null }
  | { status: 'up_to_date'; path: string }
  | { status: 'already_present'; path: string; existing_key: string }
  | (AssistantRegistrationFailure & { refusal?: LaunchRefusal });

/** The skills step: Codex copies, Claude Desktop gets the ZIP to upload. */
export type AssistantSkillsStep =
  | { status: 'installed'; path: string }
  | { status: 'up_to_date'; path: string }
  | { status: 'one_step_left'; path: string }
  | { status: 'skipped' }
  | AssistantRegistrationFailure;

/** `kg:settings:registerAssistant` data (snake_case: untransformed client). */
export interface AssistantRegistrationResult {
  host_id: 'claude-desktop' | 'codex-cli';
  server: AssistantServerStep;
  skills: AssistantSkillsStep;
  restart_required: boolean;
}

/**
 * `kg:settings:connectAssistant` data (Story 92.5), snake_case: grant →
 * switch → writer. `registration` is `null` when the grant or the switch
 * failed (the writer did not run). Codes only; the renderer words them.
 */
export interface AssistantConnectResult {
  consent: {
    status: 'granted' | 'failed';
    outcome?: 'created' | 'kept' | 'renewed';
  };
  access: { status: 'already_on' | 'turned_on' | 'failed' | 'skipped' };
  registration: AssistantRegistrationResult | null;
}

/**
 * `kg:settings:approveAssistant` data (Story 92.7), snake_case: grant →
 * switch, no writer (the user placed the entry by hand). Codes only.
 */
export type AssistantApproveResult = Omit<
  AssistantConnectResult,
  'registration'
>;

/**
 * Hosts `kg:settings:approveAssistant` accepts: never `legacy-unnamed` or the
 * label-only `chatgpt-desktop` (its grant lives on `codex-cli`).
 */
export type ApprovableHostId = Exclude<
  AssistantHostId,
  'legacy-unnamed' | 'chatgpt-desktop'
>;

/** Why a removal step is left for the user (Story 92.8). */
export type AssistantRemovalManualReason =
  'other_key' | 'not_ours' | 'unsupported_layout' | 'no_row';

/** The config-file step of revoking an assistant (Story 92.8). */
export type AssistantRemovalServerStep =
  | {
      status: 'removed';
      path: string;
      backup_path: string | null;
      /** Another key also launches PersonalFLOW: remove it by hand. */
      other_key?: string;
    }
  | { status: 'absent'; path: string }
  | {
      status: 'manual';
      reason: AssistantRemovalManualReason;
      path: string | null;
      existing_key?: string;
    }
  | AssistantRegistrationFailure;

/** The skills step: Codex files deleted, Claude Desktop by hand. */
export type AssistantRemovalSkillsStep =
  | { status: 'removed'; path: string }
  | { status: 'absent'; path: string }
  | { status: 'manual'; path: null }
  | { status: 'skipped' }
  | AssistantRegistrationFailure;

export interface AssistantRemovalResult {
  host_id: AssistantHostId;
  server: AssistantRemovalServerStep;
  skills: AssistantRemovalSkillsStep;
}

/**
 * `kg:settings:revokeAssistant` data (Story 92.8), snake_case: revoke →
 * removal. `removal` is `null` when the revoke (or a retry's state check)
 * failed: no file was touched. Codes only; the renderer words them.
 */
export interface AssistantRevokeResult {
  consent: { status: 'revoked' | 'failed'; outcome?: 'revoked' | 'already' };
  removal: AssistantRemovalResult | null;
}

/**
 * `kg:settings:getAssistantRepairs` data (Story 92.9), snake_case: main's
 * latest launch-repair outcome per host, then one `skill_outdated` entry per
 * host whose uploaded skill may be older than the current one (a host can
 * have both). Codes and paths only.
 */
export type AssistantRepairOutcome =
  | { host_id: AssistantHostId; status: 'repaired' }
  | {
      host_id: AssistantHostId;
      status: 'repair_failed';
      code: AssistantRegistrationFailureCode;
      path: string | null;
    }
  | {
      host_id: AssistantHostId;
      status: 'removal_failed';
      removal: AssistantRemovalResult;
    }
  | { host_id: AssistantHostId; status: 'skill_outdated' };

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
  /** Get a single setting by key. Channel: kg:settings:get.
   * `data` is the raw stored value itself (or `null` if the key was never
   * set) -- never `{ value: unknown }`. */
  get: (params: {
    key: string;
    user_id?: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Update a setting (single key-value or bulk object). Channel: kg:settings:update.
   * Plain keys return the service's own data (the stored setting, or the bulk
   * map). `mcp_*` keys add the consent audit outcome (Story 69.9) — snake_case,
   * since this client is deliberately untransformed. */
  update: (
    params: { key: string; value: unknown } | Record<string, unknown>
  ) => Promise<ServiceResult<SettingUpdateData>>;

  /** Delete a setting. Channel: kg:settings:delete */
  delete: (params: { key: string }) => Promise<ServiceResult<void>>;

  /** Get all settings. Channel: kg:settings:getAll */
  getAll: () => Promise<ServiceResult<Record<string, unknown>>>;

  /** Get database info. Channel: kg:settings:getDatabaseInfo */
  getDatabaseInfo: () => Promise<ServiceResult<DatabaseInfo>>;

  /** The rendered agent skill text (Story 92.2). Channel: kg:settings:getAgentSkill */
  getAgentSkill: () => Promise<ServiceResult<AgentSkill>>;

  /** The assistant picker's rows for this platform (read-only). Channel: kg:settings:listAssistants */
  listAssistants: () => Promise<ServiceResult<AssistantPickerRow[]>>;

  /** AD-31's hidden-sources list (plugin names, read-only). Channel: kg:settings:getHiddenSources */
  getHiddenSources: () => Promise<ServiceResult<string[]>>;

  /** Show database folder in OS file manager. Channel: kg:settings:showDatabaseFolder */
  showDatabaseFolder: () => Promise<ServiceResult<void>>;

  /** Get encryption status. Channel: kg:settings:getEncryptionStatus */
  getEncryptionStatus: () => Promise<ServiceResult<EncryptionStatus>>;

  /** Copy the database file to a user-picked path (Story 6-3 AC4).
   *  Channel: kg:settings:exportDatabase */
  exportDatabase: () => Promise<ServiceResult<{ path: string }>>;

  /** Get notes storage path. Channel: kg:settings:getNotesPath */
  getNotesPath: () => Promise<ServiceResult<{ notes_path: string }>>;

  /** Change notes storage path (opens folder picker). Channel: kg:settings:changeNotesPath */
  changeNotesPath: () => Promise<ServiceResult<{ notes_path: string }>>;

  /** Show notes folder in OS file manager. Channel: kg:settings:showNotesFolder */
  showNotesFolder: () => Promise<ServiceResult<void>>;

  /** Place PersonalFLOW's entry and skills in a named assistant's config
   * (Story 92.3). Each step reports its own code. Grants nothing.
   * Channel: kg:settings:registerAssistant */
  registerAssistant: (params: {
    host_id: 'claude-desktop' | 'codex-cli';
  }) => Promise<ServiceResult<AssistantRegistrationResult>>;

  /** Connect a named assistant in one confirmation (Story 92.5): its grant,
   * the global switch when off, then the writer. Channel:
   * kg:settings:connectAssistant */
  connectAssistant: (params: {
    host_id: 'claude-desktop' | 'codex-cli';
  }) => Promise<ServiceResult<AssistantConnectResult>>;

  /** Approve a waiting (pending) assistant (Story 92.7): its grant, then
   * the global switch when off. Never writes a config file. Channel:
   * kg:settings:approveAssistant */
  approveAssistant: (params: {
    host_id: ApprovableHostId;
  }) => Promise<ServiceResult<AssistantApproveResult>>;

  /** Revoke one assistant, then remove its config entry and copied skills
   * (Story 92.8). `retry_removal: true` repeats only the removal, which main
   * runs only while the host is revoked. Channel:
   * kg:settings:revokeAssistant */
  revokeAssistant: (params: {
    host_id: AssistantHostId;
    retry_removal?: boolean;
  }) => Promise<ServiceResult<AssistantRevokeResult>>;

  /** Main's latest launch-repair outcome per host (Story 92.9): a repaired
   * entry, one that could not be repaired, or a revoked host's leftover.
   * Channel: kg:settings:getAssistantRepairs */
  getAssistantRepairs: () => Promise<ServiceResult<AssistantRepairOutcome[]>>;

  /** Save the current Skill Pack ZIP for Claude Desktop to Downloads (the
   * skill is then recorded as handed over), and show it in the system file
   * manager; a writer code when it cannot be saved. Channel:
   * kg:settings:revealSkillPack */
  revealSkillPack: () => Promise<ServiceResult<boolean>>;

  /** The "Open at login" item the OS holds (Settings → General).
   * Channel: kg:settings:getOpenAtLogin */
  getOpenAtLogin: () => Promise<ServiceResult<OpenAtLoginState>>;

  /** Add or remove the login item; answers with what the OS now holds, or
   * `NOT_SUPPORTED` on Linux and unpackaged builds.
   * Channel: kg:settings:setOpenAtLogin */
  setOpenAtLogin: (params: {
    enabled: boolean;
  }) => Promise<ServiceResult<OpenAtLoginState>>;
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
