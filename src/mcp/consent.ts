// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP Tool Consent Gate — per-category authorization for MCP tools.
 *
 * Each catalog class maps to a category (`toolCategoryForClass`: read → `read`,
 * everything else → `write`), each backed by a user-configurable setting.
 * Registration does not consult the gate: every profile tool is listed
 * (Story 69.3, AD-25). Every call goes through `checkGate` in
 * `registerCatalog.ts`, so granting or revoking a category in PersonalFLOW
 * Settings applies on the next call, without a server restart.
 *
 * `delete` remains only until per-host grants replace this model (DW-286):
 * no catalog class maps to it, so `mcp_allow_delete` gates nothing.
 */

import type { SettingsService } from '../services/kg/SettingsService';
import { holdsWriterLock } from '../database/dbWriterLock';
import { errorResponse } from './utils';

export type ToolCategory = 'read' | 'write' | 'delete';

/** Setting key for the master MCP switch (Settings → AI Agent Access). */
export const MCP_ENABLED_SETTING_KEY = 'mcp_enabled';

/**
 * Default for `mcp_enabled` when the setting row is missing: DISABLED.
 * Must match the seeded default in
 * `src/services/kg/settings/appSettings/mcpConsentDefaults.ts`.
 */
export const MCP_ENABLED_DEFAULT = false;

/** Setting key backing each tool category. */
export const CONSENT_SETTING_KEYS: Record<ToolCategory, string> = {
  read: 'mcp_allow_read',
  write: 'mcp_allow_write',
  delete: 'mcp_allow_delete',
};

/** Defaults applied when a setting is missing or unreadable. */
export const CONSENT_DEFAULTS: Record<ToolCategory, boolean> = {
  read: true,
  write: true,
  delete: false,
};

/**
 * DB path for AD-2 writer-lock checks during non-read tool calls.
 * Set once from server boot after headlessInit; cleared in tests.
 */
let writerLockDbPath: string | null = null;

export function setMcpWriterLockDbPath(dbPath: string | null): void {
  writerLockDbPath = dbPath;
}

export function getMcpWriterLockDbPath(): string | null {
  return writerLockDbPath;
}

export const WRITER_LOCK_DENIED_MESSAGE =
  'PersonalFLOW is open (or another writer holds the database). Close the app to allow agent writes, or use read-only tools.';

export interface ToolGate {
  /**
   * Snapshot taken at server startup. Registration no longer consults it;
   * it only feeds the startup log line. Calls use `check` via `checkGate`.
   */
  allows(category: ToolCategory): boolean;
  /** Runtime re-check against the live settings store. */
  check(category: ToolCategory): Promise<boolean>;
}

/**
 * Interpret a stored setting value tolerantly: raw boolean or a
 * `{ value: boolean }` record; anything else falls back to the default.
 */
function coerceConsentValue(raw: unknown, fallback: boolean): boolean {
  if (raw === true || raw === false) return raw;
  if (raw && typeof raw === 'object' && 'value' in raw) {
    const inner = (raw as { value: unknown }).value;
    if (inner === true || inner === false) return inner;
  }
  return fallback;
}

/**
 * Read the master `mcp_enabled` switch. Unlike the per-category consent reads
 * below, this gate FAILS CLOSED:
 *
 * - stored `true` (raw boolean or `{ value: true }`) → enabled
 * - stored `false` or row missing (`data: null`)     → disabled (the seeded
 *   default is disabled — see `MCP_ENABLED_DEFAULT`)
 * - unreadable (unsuccessful ServiceResult or thrown error) → THROWS. The
 *   caller must refuse to serve rather than guess: MCP exposes the whole
 *   contact graph, so "settings unavailable" is never "enabled".
 */
export async function readMcpEnabled(
  settingsService: SettingsService
): Promise<boolean> {
  const result = await settingsService.getSetting(MCP_ENABLED_SETTING_KEY);
  if (!result?.success) {
    throw new Error(
      `Unable to read the '${MCP_ENABLED_SETTING_KEY}' setting — refusing to serve (fail closed)`
    );
  }
  return coerceConsentValue(result.data, MCP_ENABLED_DEFAULT);
}

async function readConsent(
  settingsService: SettingsService,
  category: ToolCategory
): Promise<boolean> {
  // eslint-disable-next-line security/detect-object-injection -- ToolCategory is a closed union
  const fallback = CONSENT_DEFAULTS[category];
  try {
    const result = await settingsService.getSetting(
      // eslint-disable-next-line security/detect-object-injection -- ToolCategory is a closed union
      CONSENT_SETTING_KEYS[category]
    );
    if (!result?.success) return fallback;
    return coerceConsentValue(result.data, fallback);
  } catch {
    // Settings unreadable (e.g. first run) — mirror server.ts tolerance
    return fallback;
  }
}

/**
 * Build the tool gate from current settings. `allows()` uses the startup
 * snapshot (startup log only); `check()` re-reads the single setting from
 * SQLite per call so grants and revocations apply immediately.
 *
 * When `writerLockDbPath` is set, write/delete also require this MCP process
 * to hold `{dbPath}.writer.lock` (AD-2). `allows()` uses the lock state at
 * startup; `check()` / `checkGate()` re-read the file so Electron
 * stealing the lock mid-session denies writes without a server restart.
 */
export async function loadToolGate(
  settingsService: SettingsService
): Promise<ToolGate> {
  const snapshot: Record<ToolCategory, boolean> = {
    read: await readConsent(settingsService, 'read'),
    write: await readConsent(settingsService, 'write'),
    delete: await readConsent(settingsService, 'delete'),
  };

  const canMutateAtStartup =
    writerLockDbPath == null || holdsWriterLock(writerLockDbPath, 'mcp');

  return {
    allows(category: ToolCategory): boolean {
      if (
        (category === 'write' || category === 'delete') &&
        !canMutateAtStartup
      ) {
        return false;
      }
      // eslint-disable-next-line security/detect-object-injection
      return snapshot[category];
    },
    async check(category: ToolCategory): Promise<boolean> {
      if (
        (category === 'write' || category === 'delete') &&
        writerLockDbPath != null &&
        !holdsWriterLock(writerLockDbPath, 'mcp')
      ) {
        return false;
      }
      return readConsent(settingsService, category);
    },
  };
}

/**
 * Runtime consent check for tool handlers. Returns an MCP error response when
 * the category has been revoked or the writer lock is not held, or null when
 * the call may proceed.
 */
export async function checkGate(
  gate: ToolGate,
  category: ToolCategory
): Promise<ReturnType<typeof errorResponse> | null> {
  if (
    (category === 'write' || category === 'delete') &&
    writerLockDbPath != null &&
    !holdsWriterLock(writerLockDbPath, 'mcp')
  ) {
    return errorResponse(WRITER_LOCK_DENIED_MESSAGE);
  }
  if (await gate.check(category)) return null;
  return errorResponse(
    `This action (${category}) was disabled in PersonalFLOW Settings → AI Agent Access.`
  );
}
