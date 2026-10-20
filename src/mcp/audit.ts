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
 * ## Class comes from the agent catalog, and only from there
 *
 * Each entry records the tool's class (`src/mcp/catalog`). Registering a name
 * the catalog does not know throws: an unclassified tool never reaches a host,
 * and it is never silently labelled `read`. A call to a name that is not
 * registered never reaches a handler; `registerCatalog` refuses it and records
 * it here through {@link recordRefusal}.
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
import {
  catalogEntry,
  isCatalogName,
  toolCategoryForClass,
  type ToolClass,
} from './catalog';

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
 * Must be called BEFORE the catalog registers its tools. Throws at
 * registration for a name with no catalog entry.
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
    // Throws for an unknown name — before the tool can ever be listed.
    const toolClass = catalogEntry(name).class;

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
        await recordInvocation(auditLog, {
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

/** Reason recorded for a call to a name no host may call. */
export const NOT_AVAILABLE_TO_HOSTS_REASON = 'not available to hosts';

/**
 * Names retired from the agent surface (AD-23). A call to one is worth
 * recording by name: it says an agent still expects a delete or merge tool.
 */
export const RETIRED_TOOL_NAMES: ReadonlySet<string> = new Set([
  'delete-contact',
  'merge-contacts',
]);

/** Recorded instead of a tool name that is neither a catalog nor a retired name. */
export const UNRECOGNIZED_TOOL_NAME = 'unrecognized';

/** Bounds on the argument shape of a refused call (keys are agent-chosen). */
const MAX_REFUSED_ARG_KEYS = 20;
const MAX_REFUSED_ARG_KEY_LENGTH = 40;

/**
 * The tool name to record for a refused call. Agent-chosen text is never
 * written verbatim: only a catalog name or a known retired name is recorded
 * in clear, anything else as {@link UNRECOGNIZED_TOOL_NAME}.
 */
function auditableToolName(name: string): string {
  return isCatalogName(name) || RETIRED_TOOL_NAMES.has(name)
    ? name
    : UNRECOGNIZED_TOOL_NAME;
}

/** {@link summarizeArgs}, capped: at most 20 keys, each cut to 40 chars. */
function boundedArgShape(args: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(summarizeArgs(args))
      .slice(0, MAX_REFUSED_ARG_KEYS)
      .map(([key, shape]) => [key.slice(0, MAX_REFUSED_ARG_KEY_LENGTH), shape])
  );
}

/**
 * Record a call refused before any handler ran — a retired or unknown name,
 * or a catalog tool outside the session's profile. The class is the
 * catalog's when the name has one, and `null` otherwise: never `read`.
 */
export async function recordRefusal(
  auditLog: AuditLogSink,
  refusal: { name: string; args: unknown; reason: string }
): Promise<void> {
  const name = auditableToolName(String(refusal.name));
  const toolClass = isCatalogName(name) ? catalogEntry(name).class : null;
  await writeEntry(auditLog, name, {
    description: `AI agent called MCP tool "${name}" — refused: ${refusal.reason}`,
    metadata: {
      tool: name,
      class: toolClass,
      category: toolClass ? toolCategoryForClass(toolClass) : null,
      outcome: 'refused',
      reason: refusal.reason,
      arg_shape: boundedArgShape(refusal.args),
      result_bytes: 0,
    },
  });
}

async function recordInvocation(
  auditLog: AuditLogSink,
  invocation: {
    name: string;
    toolClass: ToolClass;
    args: unknown;
    result: unknown;
    failed: boolean;
  }
): Promise<void> {
  const { name, toolClass, args, result, failed } = invocation;
  const outcome = failed ? 'failed' : 'succeeded';
  const category: ToolCategory = toolCategoryForClass(toolClass);
  await writeEntry(auditLog, name, {
    description: `AI agent invoked MCP tool "${name}" (${toolClass}) — ${outcome}`,
    metadata: {
      tool: name,
      class: toolClass,
      category,
      outcome,
      // A refusal from the consent gate or the writer lock returns an error
      // result rather than throwing; this tells it apart from real data.
      is_error: !failed && isErrorResult(result),
      // Key names and coarse types only — never values. See module docblock.
      arg_shape: summarizeArgs(args),
      result_bytes: failed ? 0 : summarizeResultSize(result),
    },
  });
}

function isErrorResult(result: unknown): boolean {
  return (
    typeof result === 'object' &&
    result !== null &&
    (result as { isError?: unknown }).isError === true
  );
}

async function writeEntry(
  auditLog: AuditLogSink,
  name: string,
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
