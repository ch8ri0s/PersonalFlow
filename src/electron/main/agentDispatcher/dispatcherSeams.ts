// SPDX-License-Identifier: EUPL-1.2
/**
 * The four injected seams of the agent dispatcher (Story 70.2) and their
 * interim defaults. Later stories replace a default without touching the
 * pipeline:
 *
 * - rate limit → 71.8 (default: allow every call);
 * - gate → 71.3 (default: `mcp_enabled`, then the 69.3 class gate);
 * - response filter → 72.4 / 72.5 (default: pass through);
 *
 * The auditor has no interim default: 71.2's `createAgentCallAuditor`
 * (`agentCallAuditor.ts`) writes the AD-25 record and is always injected.
 */
import {
  agentErrorResult,
  type AgentErrorResult,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import {
  loadToolGate,
  readMcpEnabled,
  MCP_DISABLED_MESSAGE,
  MCP_ENABLED_UNREADABLE_MESSAGE,
  type ToolGate,
} from '../../../mcp/consent';
import type { AgentCatalogEntry } from '../../../mcp/catalog';
import { runInterimClassGate } from '../../../mcp/catalog/registerCatalog';
import type { AgentToolResult } from '../../../mcp/catalog/handlerTypes';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { AgentCallReason } from '../../../shared/agentSurface/agentCallAudit';
import type { AgentLedgerCallContext } from '../agentLedger/ledgerCallHandler';

/** The ledger session plus the time the call was received. */
export interface AgentDispatchContext extends AgentLedgerCallContext {
  /** ISO time the call was received. */
  at: string;
}

/**
 * How one call ended, for the auditor. Raw values (`params`, `name`, `args`)
 * reach the auditor only to be hashed into `params_hash`; it never stores
 * them.
 */
export type AgentCallOutcome =
  /** The envelope was not `{ name: string, arguments?: object }`. */
  | { kind: 'invalid_envelope'; params: unknown }
  /** The name is not in the served set: it is stored as `tool: null`. */
  | { kind: 'unavailable'; name: string; args: unknown }
  /** A served tool: refused, invalid, run, or thrown. */
  | {
      kind: 'tool';
      entry: AgentCatalogEntry;
      args: unknown;
      result: AgentToolResult;
      /**
       * `threw`: the tool, the filter or a pre-tool seam threw. Otherwise
       * the auditor reads the outcome from `result`.
       */
      status: 'succeeded' | 'failed' | 'invalid' | 'threw';
      /**
       * Overrides the reason read from a typed refusal code (71.8's
       * `session_ceiling`, 70.4's `queue_full`).
       */
      reason?: AgentCallReason;
    };

export interface AgentRateLimiter {
  check(
    ctx: AgentDispatchContext,
    entry: AgentCatalogEntry
  ): Promise<AgentErrorResult | null>;
}

export interface AgentCallGate {
  check(
    ctx: AgentDispatchContext,
    entry: AgentCatalogEntry
  ): Promise<AgentErrorResult | null>;
}

export interface AgentResponseFilter {
  apply(
    ctx: AgentDispatchContext,
    entry: AgentCatalogEntry,
    result: AgentToolResult
  ): Promise<AgentToolResult>;
}

export interface AgentCallAuditor {
  record(ctx: AgentDispatchContext, outcome: AgentCallOutcome): Promise<void>;
  /**
   * True when a call can be recorded (sink present, key loaded). The
   * dispatcher refuses a call before its tool runs while this is false
   * (fail closed).
   */
  ready(): Promise<boolean>;
  /** Writes every pending coalesced summary now (ledger stop). */
  flush?(): void;
}

/** Interim rate limiter (until 71.8): every call is allowed. */
export const allowAllRateLimiter: AgentRateLimiter = {
  check: () => Promise.resolve(null),
};

/** Interim response filter (until 72.4 / 72.5): results pass unchanged. */
export const passThroughResponseFilter: AgentResponseFilter = {
  apply: (_ctx, _entry, result) => Promise.resolve(result),
};

/**
 * Interim gate (until 71.3). Re-reads `mcp_enabled` on every call and fails
 * closed: off, unreadable or no settings service gives `MCP_DISABLED`. Then
 * the 69.3 class gate (`runInterimClassGate`), whose refusal is `TOOL_OFF`.
 *
 * The consent `ToolGate` is built once: its `check` re-reads the live
 * setting per call. The writer-lock path is null in main, so no write
 * refusal comes from the lock.
 */
export function createInterimCallGate(
  getSettingsService: () => SettingsService | null
): AgentCallGate {
  let toolGate: ToolGate | null = null;
  let toolGateFor: SettingsService | null = null;

  return {
    async check(_ctx, entry) {
      const settings = getSettingsService();
      if (!settings) {
        return agentErrorResult('MCP_DISABLED', MCP_ENABLED_UNREADABLE_MESSAGE);
      }
      try {
        if (!(await readMcpEnabled(settings))) {
          return agentErrorResult('MCP_DISABLED', MCP_DISABLED_MESSAGE);
        }
      } catch {
        return agentErrorResult('MCP_DISABLED', MCP_ENABLED_UNREADABLE_MESSAGE);
      }
      if (!toolGate || toolGateFor !== settings) {
        toolGate = await loadToolGate(settings);
        toolGateFor = settings;
      }
      return runInterimClassGate(entry, toolGate);
    },
  };
}
