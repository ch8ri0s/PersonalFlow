// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP consent primitives shared by both agent paths.
 *
 * - `mcp_enabled`, the master switch: checked once at boot (server.ts) and
 *   again on EVERY headless tool call via `installMcpEnabledGate`, which
 *   refuses with a typed `MCP_DISABLED` error (Story 69.9, D2). The ledger
 *   gate (`src/electron/main/agentDispatcher/hostGrantGate.ts`) reads it per
 *   call with `readMcpEnabled` too.
 * - The AD-2 writer lock: a headless write tool runs only while this process
 *   holds `{db}.writer.lock` (`checkWriterLock`).
 * - {@link ToolGate}: the call-time gate the catalog wrapper asks. Since
 *   Story 71.3 it is the per-host grant gate (`src/mcp/hostGrantGate.ts`,
 *   host `legacy-unnamed`): host grant → tool mode → writer lock. The
 *   retired per-category settings are read by no gate.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SettingsService } from '../services/kg/SettingsService';
import { coerceMcpConsentValue } from '../services/kg/settings/appSettings/mcpConsentDefaults';
import { holdsWriterLock } from '../database/dbWriterLock';
import {
  agentErrorResult,
  type AgentErrorResult,
} from '../shared/agentSurface/agentSurfaceTypes';
import type {
  AgentToolClassName,
  AgentToolMode,
} from '../shared/agentSurface/agentHostGrant';
import { typedErrorResponse } from './utils';
import { withAgentMarker } from './catalog/responseFilter/envelope';

/** Setting key for the master MCP switch (Settings → AI Agent Access). */
export const MCP_ENABLED_SETTING_KEY = 'mcp_enabled';

/**
 * Default for `mcp_enabled` when the setting row is missing: DISABLED.
 * Must match the seeded default in
 * `src/services/kg/settings/appSettings/mcpConsentDefaults.ts`.
 */
export const MCP_ENABLED_DEFAULT = false;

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

export const WRITER_LOCK_DENIED_MESSAGE =
  'PersonalFLOW is open (or another writer holds the database). Close the app to allow agent writes, or use read-only tools.';

/** The tool a gate is asked about: its catalog name and class. */
export interface GatedTool {
  name: string;
  class: AgentToolClassName;
}

/**
 * The call-time gate of the headless catalog wrapper: a typed refusal, or
 * null when the call may run. Registration never reads it (Story 69.3).
 */
export interface ToolGate {
  check(tool: GatedTool): Promise<AgentErrorResult | null>;
  /**
   * Story 72.4: the same verdict, plus the redaction columns of the grant
   * the check read, so the response filter applies that very grant. A gate
   * without it makes the catalog wrapper apply the strictest settings.
   */
  admit?(tool: GatedTool): Promise<GateAdmission>;
}

/** The redaction columns of the grant a gate admitted a call with. */
export interface AdmittedGrant {
  host_id: string;
  redacted_fields: unknown;
  summaries_only: unknown;
}

/**
 * A gate's verdict with the grant it read (Story 72.4) and, Story 77.4, the
 * tool's mode on that grant (absent from a gate without grants).
 */
export type GateAdmission =
  | { refusal: AgentErrorResult; grant: null }
  | { refusal: null; grant: AdmittedGrant | null; mode?: AgentToolMode };

/**
 * AD-2: a write while this process does not hold the writer lock is refused
 * `TOOL_OFF` (the tool is off for this session). Re-reads the lock file on
 * every call, so Electron taking the lock mid-session denies the next write
 * without a restart. Null when the lock is held or no lock path is set.
 */
export function checkWriterLock(): AgentErrorResult | null {
  if (writerLockDbPath != null && !holdsWriterLock(writerLockDbPath, 'mcp')) {
    return agentErrorResult('TOOL_OFF', WRITER_LOCK_DENIED_MESSAGE);
  }
  return null;
}

/**
 * Read the master `mcp_enabled` switch. FAILS CLOSED:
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
  return coerceMcpConsentValue(result.data, MCP_ENABLED_DEFAULT);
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
      // Story 72.4: a refusal carries the "via PersonalFLOW" marker too.
      if (disabled) return withAgentMarker(disabled);
      return handler(...handlerArgs);
    };
    return originalRegisterTool(name, config as any, gatedHandler as any);
  };
}
