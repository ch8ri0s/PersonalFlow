// SPDX-License-Identifier: EUPL-1.2
/**
 * The four injected seams of the agent dispatcher (Story 70.2) and their
 * interim defaults. Later stories replace a default without touching the
 * pipeline:
 *
 * - rate limit → 71.8 (default: allow every call);
 * - gate → 71.3 (default: `mcp_enabled`, then the 69.3 class gate);
 * - response filter → 72.4 / 72.5 (default: pass through);
 * - audit → 71.2 (default: the 69.3 `data_access` shape plus host, session,
 *   profile and time; never a raw value).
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
import {
  recordAgentCall,
  recordInvalidAgentCall,
  recordUnavailableToolCall,
  type AgentCallAuditContext,
} from '../../../mcp/audit';
import type { AuditLogSink } from '../../../mcp/auditSink';
import type { AgentCatalogEntry } from '../../../mcp/catalog';
import { runInterimClassGate } from '../../../mcp/catalog/registerCatalog';
import type { AgentToolResult } from '../../../mcp/catalog/handlerTypes';
import type { SettingsService } from '../../../services/kg/SettingsService';
import { logger } from '../../../utils/logger';
import type { AgentLedgerCallContext } from '../agentLedger/ledgerCallHandler';

/** The ledger session plus the time the call was received. */
export interface AgentDispatchContext extends AgentLedgerCallContext {
  /** ISO time the call was received. */
  at: string;
}

/** How one call ended, for the auditor. */
export type AgentCallOutcome =
  /** The envelope was not `{ name: string, arguments?: object }`. */
  | { kind: 'invalid_envelope'; params: unknown }
  /** The name is not in the served set: only its shape may be stored. */
  | { kind: 'unavailable'; name: unknown; args: unknown }
  /** A served tool: refused, invalid, run, or thrown. */
  | {
      kind: 'tool';
      entry: AgentCatalogEntry;
      args: unknown;
      result: AgentToolResult;
      status: 'succeeded' | 'failed' | 'invalid';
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

function auditContext(ctx: AgentDispatchContext): AgentCallAuditContext {
  return {
    host_id: ctx.host_id,
    session_id: ctx.session_id,
    profile: ctx.profile,
    at: ctx.at,
  };
}

/**
 * Interim auditor (until 71.2): the 69.3 `data_access` entry shape, plus
 * `host_id`, `session_id`, `profile` and `at`. Argument values never leave
 * the call — only key names and coarse types (`summarizeArgs`). Without an
 * audit sink nothing is written, which is logged.
 */
export function createInterimCallAuditor(
  getAuditLog: () => AuditLogSink | null
): AgentCallAuditor {
  return {
    async record(ctx, outcome) {
      const auditLog = getAuditLog();
      if (!auditLog) {
        logger.warn('Agent dispatcher: no audit sink, call not recorded');
        return;
      }
      const context = auditContext(ctx);
      switch (outcome.kind) {
        case 'invalid_envelope':
          await recordInvalidAgentCall(auditLog, {
            params: outcome.params,
            context,
          });
          return;
        case 'unavailable':
          await recordUnavailableToolCall(auditLog, {
            name: outcome.name,
            args: outcome.args,
            context,
          });
          return;
        case 'tool':
          await recordAgentCall(auditLog, {
            name: outcome.entry.name,
            toolClass: outcome.entry.class,
            args: outcome.args,
            result: outcome.result,
            failed: outcome.status !== 'succeeded',
            ...(outcome.status === 'invalid'
              ? { outcome: 'invalid' as const }
              : {}),
            context,
          });
          return;
      }
    },
  };
}
