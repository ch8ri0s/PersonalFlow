/* eslint-disable no-console -- stdio MCP process: stderr is the only
   channel available for diagnostics, matching src/mcp/server.ts. */
// SPDX-License-Identifier: EUPL-1.2
/**
 * Audit logging for MCP tool invocations (issue #744).
 *
 * The MCP surface is the app's largest outbound data path — an agent can read
 * the whole contact graph — and until this landed, not one invocation was
 * recorded. `grep -ri audit src/mcp` returned nothing, while the product's own
 * discovery doc names the red line explicitly: "Don't ship without a real
 * audit log" (`docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md:218`).
 * "What did the agent see about my contacts?" was unanswerable.
 *
 * ## Instrumented at the dispatch layer, not per tool
 *
 * `installAuditLogging` wraps `server.registerTool` once, before the catalog
 * registers. Every current tool and every future one is covered without the
 * author doing anything — per-tool logging would drift the moment someone
 * adds tool number eighteen.
 *
 * ## Entries record scope, never content
 *
 * Audit entries describe *what was asked for and how much came back*, never
 * the contact data itself. Writing PII into the audit trail would turn a
 * privacy feature into a second copy of the thing being protected — and this
 * repo has been bitten by substring-matching PII redaction before. The
 * approach here avoids the problem structurally: argument **values never
 * leave the tool**, only their key names and coarse types.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getCatalogEntry } from './catalog';
import type { AgentToolClass } from './catalog';
import type { AuditLogSink } from './auditSink';
import { readAgentErrorCode } from '../shared/agentSurface/agentSurfaceTypes';

export type { AuditLogSink } from './auditSink';

/** Audit reason for a call to a name no host can reach (Story 69.3). */
export const NOT_AVAILABLE_TO_HOSTS_REASON = 'not available to hosts';

/**
 * Sink for a read-only MCP process (AD-2): another process holds the writer
 * lock, so the audit entity cannot be written. Each skipped entry would be the
 * same message, so stderr gets one notice for the process, not one per call.
 */
export function createReadOnlyAuditSink(): AuditLogSink {
  let noticed = false;
  return {
    logEvent() {
      if (!noticed) {
        noticed = true;
        console.error(
          'PersonalFLOW MCP: read-only (another process holds the database writer lock) — audit entries are not recorded until PersonalFLOW is closed.'
        );
      }
      return Promise.resolve({ success: true });
    },
  };
}

/**
 * Describe an argument object without disclosing any value.
 *
 * `{ query: 'Ada Lovelace', limit: 5 }` becomes
 * `{ query: 'string(12)', limit: 'number' }` — enough to answer "what did the
 * agent search for the shape of?" without storing what it searched for.
 */
export function summarizeArgs(args: unknown): Record<string, string> {
  if (typeof args !== 'object' || args === null) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(args as Record<string, unknown>).map(([key, value]) => {
      if (value === null || value === undefined) return [key, 'empty'];
      if (typeof value === 'string') return [key, `string(${value.length})`];
      if (Array.isArray(value)) return [key, `array(${value.length})`];
      return [key, typeof value];
    })
  );
}

/** Coarse size of a tool result, for "how much did the agent get?". */
export function summarizeResultSize(result: unknown): number {
  try {
    return JSON.stringify(result ?? null).length;
  } catch {
    return -1;
  }
}

type ToolHandler = (...handlerArgs: any[]) => Promise<unknown>;

/**
 * Wrap `server.registerTool` so every tool invocation is audited.
 *
 * Must be called BEFORE the catalog registers its tools. The class recorded
 * comes from the agent catalog; registering a name that is not catalogued
 * throws, so no tool can reach a host unclassified.
 *
 * An audit write failure does not fail the tool call: the invocation has
 * already happened by then, so refusing to return its result would hide data
 * from the user without un-disclosing anything to the agent. The failure is
 * reported loudly on stderr instead. The decision that *is* fail-closed —
 * whether the agent may connect at all — lives in the `mcp_enabled` gate in
 * `server.ts`.
 */
export function installAuditLogging(
  server: McpServer,
  auditLog: AuditLogSink
): void {
  const originalRegisterTool = server.registerTool.bind(server);

  (server as any).registerTool = (
    name: string,
    config: unknown,
    handler: ToolHandler
  ) => {
    const toolClass = getCatalogEntry(name).class;
    const auditedHandler = async (...handlerArgs: any[]) => {
      const args = handlerArgs[0];

      let result: unknown;
      let failed = false;
      try {
        result = await handler(...handlerArgs);
        return result;
      } catch (error) {
        failed = true;
        throw error;
      } finally {
        await recordAgentCall(auditLog, {
          name,
          toolClass,
          args,
          result,
          failed,
        });
      }
    };

    return originalRegisterTool(name, config as any, auditedHandler as any);
  };
}

function isErrorResult(result: unknown): boolean {
  return (
    typeof result === 'object' &&
    result !== null &&
    (result as { isError?: unknown }).isError === true
  );
}

/**
 * Who made an agent call, for the ledger's dispatcher (Story 70.2). The
 * headless server has no session, so its entries carry none of these.
 * Identifiers and a timestamp only, never a value the agent sent.
 */
export interface AgentCallAuditContext {
  host_id: string;
  session_id: string;
  profile: string;
  /** ISO time the call was received. */
  at: string;
}

/** How a call ended, as the audit entry records it. */
export type AgentCallAuditOutcome = 'succeeded' | 'failed' | 'invalid';

function contextFields(
  context: AgentCallAuditContext | undefined
): Record<string, string> {
  if (!context) return {};
  const { host_id, session_id, profile, at } = context;
  return { host_id, session_id, profile, at };
}

/**
 * Record one invocation of a catalogued tool. Shared by the headless audit
 * wrapper and the ledger dispatcher's default auditor (Story 70.2), so both
 * write the same `data_access` shape; the dispatcher adds `context`.
 *
 * `outcome: 'invalid'` marks arguments that failed the tool's schema: the
 * handler never ran.
 */
export async function recordAgentCall(
  auditLog: AuditLogSink,
  invocation: {
    name: string;
    toolClass: AgentToolClass;
    args: unknown;
    result: unknown;
    failed: boolean;
    outcome?: 'invalid';
    context?: AgentCallAuditContext;
  }
): Promise<void> {
  const { name, toolClass, args, result } = invocation;
  // A refusal (`isError: true`, e.g. TOOL_OFF, MCP_DISABLED or a consent
  // denial) returned nothing to the agent, so it is recorded like a throw.
  const failed =
    invocation.failed ||
    invocation.outcome === 'invalid' ||
    isErrorResult(result);
  const outcome: AgentCallAuditOutcome =
    invocation.outcome ?? (failed ? 'failed' : 'succeeded');
  // A typed refusal is a result, not a throw: record its code so the entry
  // says why the call was refused. A throw leaves no result, so no code.
  const error_code = readAgentErrorCode(result);
  const errorSuffix = error_code ? ' (' + error_code + ')' : '';

  await writeEntry(auditLog, name, {
    description: `AI agent invoked MCP tool "${name}" (${toolClass}) — ${outcome}${errorSuffix}`,
    metadata: {
      tool: name,
      class: toolClass,
      outcome,
      ...(error_code ? { error_code } : {}),
      // Key names and coarse types only — never values. See module docblock.
      arg_shape: summarizeArgs(args),
      result_bytes: failed ? 0 : summarizeResultSize(result),
      ...contextFields(invocation.context),
    },
  });
}

/**
 * Record a call whose envelope was not `{ name: string, arguments?: object }`
 * (Story 70.2): no tool was resolved, so only the coarse type of the params
 * is stored.
 */
export async function recordInvalidAgentCall(
  auditLog: AuditLogSink,
  call: { params: unknown; context?: AgentCallAuditContext }
): Promise<void> {
  const params_shape = summarizeArgs({ params: call.params }).params ?? 'empty';
  await writeEntry(auditLog, 'invalid call', {
    description: 'AI agent sent a malformed tool call — refused',
    metadata: {
      params_shape,
      outcome: 'invalid',
      reason: 'invalid call envelope',
      error_code: 'INVALID_INPUT',
      ...contextFields(call.context),
    },
  });
}

/**
 * Record a refused call to a name that is not available to hosts — a retired
 * tool (`delete-contact`, `merge-contacts`) or anything else not in the
 * catalog (Story 69.3).
 *
 * The name is caller-supplied text, so like any argument only its shape is
 * stored, never its value.
 */
export async function recordUnavailableToolCall(
  auditLog: AuditLogSink,
  call: { name: unknown; args: unknown; context?: AgentCallAuditContext }
): Promise<void> {
  const name_shape = summarizeArgs({ name: call.name }).name ?? 'empty';
  await writeEntry(auditLog, 'unavailable tool', {
    description: `AI agent called an MCP tool that is ${NOT_AVAILABLE_TO_HOSTS_REASON} — refused`,
    metadata: {
      tool_name_shape: name_shape,
      outcome: 'refused',
      reason: NOT_AVAILABLE_TO_HOSTS_REASON,
      error_code: 'NOT_AVAILABLE_TO_HOSTS',
      arg_shape: summarizeArgs(call.args),
      ...contextFields(call.context),
    },
  });
}

async function writeEntry(
  auditLog: AuditLogSink,
  label: string,
  entry: { description: string; metadata: Record<string, unknown> }
): Promise<void> {
  try {
    const write = await auditLog.logEvent('data_access', entry.description, {
      integration: 'mcp',
      processed_locally: true,
      metadata_json: JSON.stringify(entry.metadata),
    });

    if (!write.success) {
      console.error(
        `PersonalFLOW MCP: failed to record audit entry for "${label}": ${write.error ?? 'unknown error'}`
      );
    }
  } catch (error) {
    console.error(
      `PersonalFLOW MCP: failed to record audit entry for "${label}":`,
      error instanceof Error ? error.message : error
    );
  }
}
