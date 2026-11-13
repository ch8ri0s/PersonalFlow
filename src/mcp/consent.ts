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
 *
 * Above the categories sits the master switch `mcp_enabled`: checked once at
 * boot (server.ts) and again on EVERY tool call via `installMcpEnabledGate`,
 * which refuses with a typed `MCP_DISABLED` error (Story 69.9, D2). It wraps
 * `registerTool` outside the catalog's category gate, so a call with agent
 * access off is refused before any category is consulted.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SettingsService } from '../services/kg/SettingsService';
import { coerceMcpConsentValue } from '../services/kg/settings/appSettings/mcpConsentDefaults';
import { holdsWriterLock } from '../database/dbWriterLock';
import {
  agentErrorResult,
  type AgentErrorResult,
} from '../shared/agentSurface/agentSurfaceTypes';
import { typedErrorResponse } from './utils';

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
  allows(category: ToolCategory): boolean;
  /** Call-time check against the live settings store. */
  check(category: ToolCategory): Promise<boolean>;
}

/**
 * Interpret a stored setting value tolerantly: raw boolean or a
 * `{ value: boolean }` record; anything else falls back to the default.
 * One implementation shared with the settings handlers' consent audit.
 */
const coerceConsentValue = coerceMcpConsentValue;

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
  const snapshot: Record<ToolCategory, boolean> = {
    read: await readConsent(settingsService, 'read'),
    write: await readConsent(settingsService, 'write'),
    delete: await readConsent(settingsService, 'delete'),
  };

  const canMutateAtStartup =
    writerLockDbPath == null || holdsWriterLock(writerLockDbPath, 'mcp');

  return {
    allows(category: ToolCategory): boolean {
      if (category === 'write' && !canMutateAtStartup) {
        return false;
      }
      // eslint-disable-next-line security/detect-object-injection
      return snapshot[category];
    },
    async check(category: ToolCategory): Promise<boolean> {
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
  category: ToolCategory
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

/** Message an assistant receives when the master switch is off. */
export const MCP_DISABLED_MESSAGE =
  'Agent access is turned off in PersonalFLOW (Settings → Integrations → AI Agent Access). Tell the user; do not retry until they turn it back on.';

/** Message when the master switch cannot be read — the call is refused. */
export const MCP_ENABLED_UNREADABLE_MESSAGE =
  'PersonalFLOW could not confirm that agent access is on, so this call was refused. Ask the user to check Settings → Integrations → AI Agent Access.';

/**
 * Per-call master-switch check (Story 69.9, D2). Returns an `MCP_DISABLED`
 * error response when `mcp_enabled` is off — or unreadable, since this gate
 * fails closed exactly like the boot gate — and null when the call may run.
 */
export async function checkMcpEnabled(
  settingsService: SettingsService
): Promise<ReturnType<typeof typedErrorResponse> | null> {
  try {
    if (await readMcpEnabled(settingsService)) return null;
    return typedErrorResponse('MCP_DISABLED', MCP_DISABLED_MESSAGE);
  } catch {
    return typedErrorResponse('MCP_DISABLED', MCP_ENABLED_UNREADABLE_MESSAGE);
  }
}

type ToolHandler = (...handlerArgs: any[]) => Promise<unknown>;

/**
 * Wrap `server.registerTool` so EVERY tool re-checks `mcp_enabled` before it
 * runs. Turning agent access off in the running app therefore takes effect on
 * the assistant's next call, without restarting the server.
 *
 * Must be called BEFORE the catalog registers — the same hook
 * `installAuditLogging` uses. Installed after the audit wrapper, the refused call is still audited.
 */
export function installMcpEnabledGate(
  server: McpServer,
  settingsService: SettingsService
): void {
  const originalRegisterTool = server.registerTool.bind(server);

  (server as any).registerTool = (
    name: string,
    config: unknown,
    handler: ToolHandler
  ) => {
    const gatedHandler = async (...handlerArgs: any[]) => {
      const disabled = await checkMcpEnabled(settingsService);
      if (disabled) return disabled;
      return handler(...handlerArgs);
    };
    return originalRegisterTool(name, config as any, gatedHandler as any);
  };
}
