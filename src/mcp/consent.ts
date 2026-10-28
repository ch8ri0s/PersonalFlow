// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP Tool Consent Gate — interim per-category authorization for agent tools.
 *
 * Story 69.3: registration no longer reads this gate. Every tool of the
 * declared profile is listed; the single call-time wrapper in
 * `src/mcp/catalog/registerCatalog.ts` maps the tool's catalog class to a
 * category (`read` → read, `write` / `propose-only` → write) and asks
 * `checkGate`, which re-reads the live setting so a change in PersonalFLOW
 * Settings takes effect on the next call, without a restart. A refused call
 * returns a typed `TOOL_OFF` result.
 *
 * `delete` (`mcp_allow_delete`, off by default) is checked for one tool only:
 * `remove-relation`, through the interim override `INTERIM_EXTRA_GATES` in
 * `registerCatalog.ts` (PO decision 2026-10-28). No delete tool is reachable
 * from a host; the category is the off-by-default control over ending
 * relationships until Epic 71's per-host, per-tool grants replace it.
 */

import type { SettingsService } from '../services/kg/SettingsService';
import { holdsWriterLock } from '../database/dbWriterLock';
import {
  agentErrorResult,
  type AgentErrorResult,
} from '../shared/agentSurface/agentSurfaceTypes';

export type ToolCategory = 'read' | 'write' | 'delete';

/** The categories the call-time gate can be asked about. */
export type GatedToolCategory = ToolCategory;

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
 * DB path for AD-2 writer-lock checks during write tool calls.
 * Set once from server boot after headlessInit; cleared in tests.
 */
let writerLockDbPath: string | null = null;

export function setMcpWriterLockDbPath(dbPath: string | null): void {
  writerLockDbPath = dbPath;
}

export function getMcpWriterLockDbPath(): string | null {
  return writerLockDbPath;
}

/** `TOOL_OFF` message when `mcp_allow_delete` refuses `remove-relation`. */
export const END_RELATION_OFF_MESSAGE =
  'Ending relationships is switched off in PersonalFLOW (it is off by default). End the relationship in the PersonalFLOW app instead.';

export const WRITER_LOCK_DENIED_MESSAGE =
  'PersonalFLOW is open (or another writer holds the database). Close the app to allow agent writes, or use read-only tools.';

export interface ToolGate {
  /**
   * Snapshot taken at server startup. Used only for the boot log line —
   * registration must never read the gate (Story 69.3).
   */
  allows(category: GatedToolCategory): boolean;
  /** Call-time check against the live settings store. */
  check(category: GatedToolCategory): Promise<boolean>;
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
  category: GatedToolCategory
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
 * snapshot; `check()` re-reads the single setting from SQLite per call so
 * revocation from the running Electron app is honored immediately.
 *
 * When `writerLockDbPath` is set, write also requires this MCP process to
 * hold `{dbPath}.writer.lock` (AD-2). `allows()` uses the lock state at
 * startup; `check()` / `checkGate()` re-read the file so Electron stealing the
 * lock mid-session denies writes without a server restart.
 */
export async function loadToolGate(
  settingsService: SettingsService
): Promise<ToolGate> {
  const snapshot: Record<GatedToolCategory, boolean> = {
    read: await readConsent(settingsService, 'read'),
    write: await readConsent(settingsService, 'write'),
    delete: await readConsent(settingsService, 'delete'),
  };

  const canMutateAtStartup =
    writerLockDbPath == null || holdsWriterLock(writerLockDbPath, 'mcp');

  return {
    allows(category: GatedToolCategory): boolean {
      if (category === 'write' && !canMutateAtStartup) {
        return false;
      }
      // eslint-disable-next-line security/detect-object-injection
      return snapshot[category];
    },
    async check(category: GatedToolCategory): Promise<boolean> {
      if (
        category === 'write' &&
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
 * Call-time consent check. Returns a typed `TOOL_OFF` result when the
 * category is switched off or, for writes, when this process does not hold
 * the writer lock (the tool is off for this session); null when the call may
 * proceed.
 */
export async function checkGate(
  gate: ToolGate,
  category: GatedToolCategory
): Promise<AgentErrorResult | null> {
  if (
    category === 'write' &&
    writerLockDbPath != null &&
    !holdsWriterLock(writerLockDbPath, 'mcp')
  ) {
    return agentErrorResult('TOOL_OFF', WRITER_LOCK_DENIED_MESSAGE);
  }
  if (await gate.check(category)) return null;
  if (category === 'delete') {
    return agentErrorResult('TOOL_OFF', END_RELATION_OFF_MESSAGE);
  }
  return agentErrorResult(
    'TOOL_OFF',
    `This action (${category}) was disabled in PersonalFLOW Settings → AI Agent Access.`
  );
}
