// SPDX-License-Identifier: EUPL-1.2
/**
 * The four injected seams of the agent dispatcher (Story 70.2) and their
 * interim defaults. Later stories replace a default without touching the
 * pipeline:
 *
 * - rate limit → 71.8 (default: allow every call);
 * - response filter → 72.4: {@link createGrantResponseFilter}, injected by
 *   `installAgentDispatcher` (the pass-through default only serves tests
 *   that exercise the pipeline itself).
 *
 * The gate and the auditor have no interim default: 71.3's
 * `createHostGrantGate` (`hostGrantGate.ts`) and 71.2's
 * `createAgentCallAuditor` (`agentCallAuditor.ts`) are always injected.
 */
import type { AgentErrorResult } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AgentToolMode } from '../../../shared/agentSurface/agentHostGrant';
import type { AgentCatalogEntry } from '../../../mcp/catalog';
import type { AgentToolResult } from '../../../mcp/catalog/handlerTypes';
import type { AgentCallReason } from '../../../shared/agentSurface/agentCallAudit';
import type { AgentLedgerCallContext } from '../agentLedger/ledgerCallHandler';
import {
  applyResponseFilter,
  createGrantSettingsResolver,
} from '../../../mcp/catalog/responseFilter';
import type { HostGrantSnapshots } from './hostGrantSnapshots';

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
  /**
   * Story 70.4: refused because the ledger's call queue was full, before
   * any seam ran. `entry` is null when the envelope names no served tool;
   * `name` is the envelope's tool name (null without a string name).
   * `params_hash` is computed as the non-busy path would: `(name,
   * arguments ?? {})` with a string name, `(null, params)` without one.
   */
  | {
      kind: 'busy';
      entry: AgentCatalogEntry | null;
      name: string | null;
      args: unknown;
    }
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
       * `session_ceiling`, 70.4's `queue_full`), or marks a tool that ran
       * but refused its item (77.1's `pending_cap`) as `refused`.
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
  /**
   * Story 77.4: the entry's mode on the grant this gate admitted `ctx`
   * with, or undefined (no admission remembered, or a gate without grants).
   * Read after `check` admitted the call; it never re-reads the grant store.
   */
  admittedMode?(
    ctx: AgentDispatchContext,
    entry: AgentCatalogEntry
  ): AgentToolMode | undefined;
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
  /**
   * Writes every pending coalesced summary now (ledger stop); resolves once
   * those writes have finished (Story 70.6).
   */
  flush?(): void | Promise<void>;
}

/** Interim rate limiter (until 71.8): every call is allowed. */
export const allowAllRateLimiter: AgentRateLimiter = {
  check: () => Promise.resolve(null),
};

/**
 * Pass-through response filter: results pass unchanged. Production injects
 * {@link createGrantResponseFilter}; this default serves pipeline tests.
 */
export const passThroughResponseFilter: AgentResponseFilter = {
  apply: (_ctx, _entry, result) => Promise.resolve(result),
};

export interface GrantResponseFilterOptions {
  /** Shared with the gate: holds the snapshot each call was admitted with. */
  snapshots: Pick<HostGrantSnapshots, 'forCall'>;
  /** Where a malformed stored setting is reported (once per host and value). */
  report: (message: string) => void;
}

/**
 * Story 72.4: the ledger's response filter. Applies the calling host's
 * redaction settings from the grant snapshot the gate admitted this same
 * call with (`hostGrantSnapshots.ts`); with no snapshot it applies the
 * strictest settings (fail closed). Never throws: a filter failure becomes
 * the generic failure.
 */
export function createGrantResponseFilter(
  options: GrantResponseFilterOptions
): AgentResponseFilter {
  const resolve = createGrantSettingsResolver(options.report);
  return {
    apply: (ctx, entry, result) => {
      const snapshot = options.snapshots.forCall(ctx);
      const settings = resolve(snapshot?.row ?? null);
      return Promise.resolve(applyResponseFilter(entry, result, settings));
    },
  };
}
