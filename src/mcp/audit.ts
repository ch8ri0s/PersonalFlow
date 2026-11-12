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
 * `installAuditLogging` wraps `server.registerTool` once, before any plugin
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
import type { ToolCategory } from './consent';

/** Minimal shape this module needs from AuditLogService. */
export interface AuditLogSink {
  logEvent(
    eventType: 'data_access',
    description: string,
    metadata?: {
      integration?: string;
      processed_locally?: boolean;
      metadata_json?: string;
    }
  ): Promise<{ success: boolean; error?: string }>;
}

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
 * Which consent category each tool belongs to.
 *
 * Kept explicit rather than inferred from the tool name: a rename or a new
 * verb prefix would silently mislabel an entry. `tests/unit/mcp/audit.test.ts`
 * asserts every tool the plugins register has an entry here, so adding a tool
 * without classifying it fails CI rather than logging `unknown`.
 */
export const MCP_TOOL_CATEGORIES: ReadonlyMap<string, ToolCategory> = new Map<
  string,
  ToolCategory
>(
  Object.entries({
    // contacts.plugin.ts
    'find-contacts': 'read',
    'get-contact': 'read',
    'add-contact': 'write',
    'update-contact': 'write',
    'add-note': 'write',
    'record-interaction': 'write',
    'propose-contact': 'write',
    'delete-contact': 'delete',
    // graph.plugin.ts — the whole plugin is behind gate.allows('read')
    'search-graph': 'read',
    'query-entities': 'read',
    'get-relations': 'read',
    'find-path': 'read',
    'common-connections': 'read',
    // maintenance.plugin.ts
    'find-duplicates': 'read',
    'crm-summary': 'read',
    'gap-analysis': 'read',
    // relationships.plugin.ts
    'get-network': 'read',
    'link-contacts': 'write',
    'remove-relation': 'delete',
  } as const) as Array<[string, ToolCategory]>
);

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
 * Must be called BEFORE plugins register their tools.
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
    const auditedHandler = async (...handlerArgs: any[]) => {
      const category = MCP_TOOL_CATEGORIES.get(name) ?? 'read';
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
        await recordInvocation(auditLog, {
          name,
          category,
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

async function recordInvocation(
  auditLog: AuditLogSink,
  invocation: {
    name: string;
    category: ToolCategory;
    args: unknown;
    result: unknown;
    failed: boolean;
  }
): Promise<void> {
  const { name, category, args, result } = invocation;
  // A refusal (`isError: true`, e.g. MCP_DISABLED or a consent denial) returned
  // nothing to the agent, so it is recorded like a throw.
  const failed = invocation.failed || isErrorResult(result);

  try {
    const outcome = failed ? 'failed' : 'succeeded';
    const write = await auditLog.logEvent(
      'data_access',
      `AI agent invoked MCP tool "${name}" (${category}) — ${outcome}`,
      {
        integration: 'mcp',
        processed_locally: true,
        metadata_json: JSON.stringify({
          tool: name,
          category,
          outcome,
          // Key names and coarse types only — never values. See module docblock.
          arg_shape: summarizeArgs(args),
          result_bytes: failed ? 0 : summarizeResultSize(result),
        }),
      }
    );

    if (!write.success) {
      console.error(
        `PersonalFLOW MCP: failed to record audit entry for "${name}": ${write.error ?? 'unknown error'}`
      );
    }
  } catch (error) {
    console.error(
      `PersonalFLOW MCP: failed to record audit entry for "${name}":`,
      error instanceof Error ? error.message : error
    );
  }
}
